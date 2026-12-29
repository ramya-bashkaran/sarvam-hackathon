\set ON_ERROR_STOP on
-- Community: group roles, group shelf books, chat, polls, blocks, guests, the reward ledger and the AI limits.
-- Runs after privacy.sql, so it uses its own readers.
\set cara '''00000000-0000-0000-0000-0000000000c1'''
\set dev '''00000000-0000-0000-0000-0000000000c2'''
\set esha '''00000000-0000-0000-0000-0000000000c3'''
\set guest '''00000000-0000-0000-0000-0000000000c4'''
reset role;
insert into auth.users values (:cara), (:dev), (:esha), (:guest);
insert into public.profiles (id, display_name) values (:cara, 'Cara'), (:dev, 'Dev'), (:esha, 'Esha'), (:guest, 'Guest');
select set_config('request.jwt.claims', '', false);

create function pg_temp.expect(label text, ok boolean) returns void language plpgsql as
  $$ begin if ok is not true then raise exception 'FAILED: %', label; end if; raise notice 'ok: %', label; end $$;
create function pg_temp.blocked(label text, statement text) returns void language plpgsql as $$
begin
  begin execute statement;
  exception when others then raise notice 'ok: % (%)', label, sqlerrm; return; end;
  raise exception 'FAILED, was allowed: %', label;
end $$;

create function pg_temp.blocked_as(label text, reason text, statement text) returns void language plpgsql as $$
begin
  begin execute statement;
  exception when others then
    if sqlerrm <> reason then raise exception 'FAILED: % (stopped by "%", not "%")', label, sqlerrm, reason; end if;
    raise notice 'ok: % (%)', label, sqlerrm; return; end;
  raise exception 'FAILED, was allowed: %', label;
end $$;

-- Cara saves two books and starts a public group on the first.
set role authenticated;
select set_config('request.jwt.claim.sub', :cara, false);
select public.create_book('{"title":"Cara shelf book","language":"en","format":"txt","wordCount":4}', '[{"title":"One","paragraphs":["Alpha"]},{"title":"Two","paragraphs":["Beta"]}]') as id \gset shelf_
select public.create_book('{"title":"Cara other book","language":"en","format":"txt","wordCount":2}', '[{"title":"One","paragraphs":["Gamma"]}]') as id \gset other_
select public.create_group('Shelf club', 'about', true, :'shelf_id', current_date + 30) as id \gset club_
select pg_temp.expect('the creator is the group admin', (select role = 'admin' from public.group_members where group_id = :'club_id' and user_id = :cara));
select pg_temp.expect('the group page says she is an admin', (public.group_home(:'club_id') ->> 'isAdmin')::boolean);

-- Dev joins from the public list and is a plain member.
select set_config('request.jwt.claim.sub', :dev, false);
select public.join_group(:'club_id');
select pg_temp.expect('joining makes a plain member', (select role = 'member' from public.group_members where group_id = :'club_id' and user_id = :dev));
select pg_temp.expect('a plain member is not an admin', not (public.group_home(:'club_id') ->> 'isAdmin')::boolean);
-- A bio shows to the people in the group, and stays short.
select set_config('request.jwt.claim.sub', :cara, false);
update public.profiles set bio = 'I read mysteries on trains.' where id = :cara;
select set_config('request.jwt.claim.sub', :dev, false);
select pg_temp.expect('a member sees another member''s bio', (select x ->> 'bio' = 'I read mysteries on trains.' from jsonb_array_elements(public.group_home(:'club_id') -> 'people') x where x ->> 'id' = trim(both '''' from :cara)));
select pg_temp.blocked('a bio that is too long', format('update public.profiles set bio = repeat(''x'', 161) where id = %L', trim(both '''' from :dev)));

select pg_temp.expect('before sharing, Dev cannot read the book', (select count(*) = 0 from public.books where id = :'shelf_id'));
select pg_temp.blocked('a plain member adds a shelf book', format('select public.add_group_book(%L, %L, true)', :'club_id', :'shelf_id'));
select pg_temp.blocked('a plain member promotes themselves', format('select public.set_member_role(%L, %L, ''admin'')', :'club_id', :dev));

-- Cara shares her book, after confirming the right to.
select set_config('request.jwt.claim.sub', :cara, false);
select pg_temp.blocked('sharing without confirming the right', format('select public.add_group_book(%L, %L, false)', :'club_id', :'shelf_id'));
select pg_temp.expect('the admin shares a book', public.add_group_book(:'club_id', :'shelf_id', true));
select pg_temp.blocked('a book that is not hers', format('select public.add_group_book(%L, gen_random_uuid(), true)', :'club_id'));

select set_config('request.jwt.claim.sub', :dev, false);
select pg_temp.expect('a member reads the shelf book', (select count(*) = 1 from public.books where id = :'shelf_id'));
select pg_temp.expect('a member reads its chapters', (select count(*) = 2 from public.chapters where book_id = :'shelf_id'));
select pg_temp.expect('the shelf book is in the member''s library', (select count(*) = 1 from public.library_entries where book_id = :'shelf_id'));
select pg_temp.expect('the admin''s other book stays private', (select count(*) = 0 from public.books where id = :'other_id'));
select pg_temp.expect('the shelf lists the book to members', (select jsonb_array_length(public.group_shelf(:'club_id')) = 1));
select pg_temp.blocked('a member removes a shelf book', format('select public.remove_group_book(%L, %L)', :'club_id', :'shelf_id'));

-- Esha is an outsider, then joins later and gets the shelf too.
select set_config('request.jwt.claim.sub', :esha, false);
select pg_temp.expect('an outsider cannot read the shelf book', (select count(*) = 0 from public.books where id = :'shelf_id'));
select pg_temp.expect('an outsider cannot read its chapters', (select count(*) = 0 from public.chapters where book_id = :'shelf_id'));
select pg_temp.expect('an outsider sees no shelf', (select jsonb_array_length(public.group_shelf(:'club_id')) = 0));
select public.join_group(:'club_id');
select pg_temp.expect('a later member gets the shelf book', (select count(*) = 1 from public.library_entries where book_id = :'shelf_id') and (select count(*) = 1 from public.chapters where book_id = :'shelf_id' and position = 0));

-- Admin roles.
select set_config('request.jwt.claim.sub', :cara, false);
select pg_temp.expect('an admin promotes a member', public.set_member_role(:'club_id', :dev, 'admin'));
select pg_temp.expect('the new admin shows as one', (select (x ->> 'isAdmin')::boolean from jsonb_array_elements(public.group_home(:'club_id') -> 'people') x where x ->> 'id' = trim(both '''' from :dev)));
select pg_temp.expect('the change is logged', (select count(*) = 1 from public.group_role_log where group_id = :'club_id' and target_user = :dev and new_role = 'admin'));
select set_config('request.jwt.claim.sub', :dev, false);
select pg_temp.blocked('an admin demotes the creator', format('select public.set_member_role(%L, %L, ''member'')', :'club_id', :cara));
select pg_temp.blocked('an admin removes the creator', format('select public.remove_member(%L, %L)', :'club_id', :cara));
select pg_temp.blocked('a made-up role', format('select public.set_member_role(%L, %L, ''owner'')', :'club_id', :esha));
select pg_temp.expect('a made admin promotes another member', public.set_member_role(:'club_id', :esha, 'admin'));

-- Posts: a plain member cannot remove another's post, an admin can.
select set_config('request.jwt.claim.sub', :cara, false);
select pg_temp.expect('the creator demotes an admin', public.set_member_role(:'club_id', :esha, 'member'));
select public.add_post(:'club_id', 0, 'First thought') as id \gset post_
select set_config('request.jwt.claim.sub', :esha, false);
select pg_temp.blocked('a plain member removes another''s post', format('select public.remove_post(%L)', :'post_id'));
select set_config('request.jwt.claim.sub', :dev, false);
select pg_temp.expect('an admin removes a member''s post', (select public.remove_post(:'post_id') is null));
select pg_temp.expect('the post is gone', (select count(*) = 0 from public.group_posts where id = :'post_id'));

-- Edits and reactions on posts.
select set_config('request.jwt.claim.sub', :cara, false);
select public.add_post(:'club_id', 0, 'Second thought') as id \gset post_
select pg_temp.expect('the writer edits a post', public.edit_post(:'post_id', 'Edited thought'));
select pg_temp.expect('the edit shows', (select body = 'Edited thought' and edited_at is not null from public.group_posts where id = :'post_id'));
select set_config('request.jwt.claim.sub', :dev, false);
select pg_temp.blocked('someone else edits it', format('select public.edit_post(%L, ''x'')', :'post_id'));
select pg_temp.blocked('reacting needs a post the reader can see', format('select public.react_post(%L, ''x'')', 999999));
select public.link_copy(:'club_id', :'shelf_id');
select pg_temp.expect('a member reacts to a post', public.react_post(:'post_id', '👍'));
select pg_temp.expect('the thread shows the edit and the reaction',
  (select x ->> 'editedAt' is not null and x -> 'reactions' = '[{"emoji": "👍", "count": 1, "mine": true}]'::jsonb from jsonb_array_elements(public.group_talk(:'club_id', 0)) x where (x ->> 'id')::bigint = :'post_id'));
select pg_temp.expect('a reaction can be taken back', public.unreact_post(:'post_id', '👍'));
select pg_temp.expect('and the thread shows it gone', (select x -> 'reactions' = '[]'::jsonb from jsonb_array_elements(public.group_talk(:'club_id', 0)) x where (x ->> 'id')::bigint = :'post_id'));

-- Club chat.
select set_config('request.jwt.claim.sub', :cara, false);
select public.get_or_create_group_channel(:'club_id') as id \gset room_
select public.send_chat_message(:'room_id', 'Hello club') as id \gset msg_
select pg_temp.blocked('replying to a message in another channel', format('select public.send_chat_message(%L, ''x'', %s)', :'room_id', '999999'));
select pg_temp.blocked('an empty message', format('select public.send_chat_message(%L, ''   '')', :'room_id'));
select pg_temp.expect('a member reads the club chat', (select count(*) = 1 from public.chat_messages where channel_id = :'room_id'));
select pg_temp.expect('the page function returns it', (select jsonb_array_length(public.chat_messages_page(:'room_id')) = 1));
select set_config('request.jwt.claim.sub', :dev, false);
select pg_temp.expect('another member reads it', (select count(*) = 1 from public.chat_messages where channel_id = :'room_id'));
select pg_temp.expect('a member reacts', public.react_chat_message(:'msg_id', '👍'));
select set_config('request.jwt.claim.sub', :esha, false);
select pg_temp.blocked('a plain member edits someone else''s message', format('select public.edit_chat_message(%L, ''x'')', :'msg_id'));
select pg_temp.blocked('a plain member deletes someone else''s message', format('select public.delete_chat_message(%L)', :'msg_id'));
select pg_temp.blocked('a plain member makes a club poll', format('select public.create_poll(%L, null, ''Which?'', array[''a'',''b''])', :'room_id'));
select set_config('request.jwt.claim.sub', :dev, false);
select public.create_poll(:'room_id', null, 'Which chapter next?', array['One', 'Two']) as id \gset poll_
select id as opt0 from public.poll_options where poll_id = :'poll_id' and position = 0 \gset
select pg_temp.blocked('a poll with one option', format('select public.create_poll(%L, null, ''x'', array[''a''])', :'room_id'));
select pg_temp.expect('a member votes', (select public.vote_poll(:'poll_id', id) from public.poll_options where poll_id = :'poll_id' and position = 0));
select pg_temp.expect('voting again changes the vote and never adds one',
  (select public.vote_poll(:'poll_id', id) from public.poll_options where poll_id = :'poll_id' and position = 1)
  and (select count(*) = 1 from public.poll_votes where poll_id = :'poll_id')
  and (public.poll_get(:'poll_id') ->> 'totalVotes')::int = 1);

select pg_temp.expect('a chat lists its polls', jsonb_array_length(public.channel_polls(:'room_id')) = 1);

-- A message BookieBee found toxic stays with its writer and the admins.
select set_config('request.jwt.claim.sub', :cara, false);
select public.send_chat_message(:'room_id', 'A rude message') as id \gset rude_
reset role;
update public.chat_messages set is_toxic = true where id = :'rude_id';
set role authenticated;
select pg_temp.expect('the writer still sees it', (select count(*) = 1 from public.chat_messages where id = :'rude_id'));
select set_config('request.jwt.claim.sub', :dev, false);
select pg_temp.expect('an admin still sees it', (select count(*) = 1 from public.chat_messages where id = :'rude_id'));
select set_config('request.jwt.claim.sub', :esha, false);
select pg_temp.expect('a plain member does not', (select count(*) = 0 from public.chat_messages where id = :'rude_id') and jsonb_array_length(public.chat_messages_page(:'room_id')) = 1);
select set_config('request.jwt.claim.sub', :dev, false);

-- Outsiders and removed members.
select set_config('request.jwt.claim.sub', :guest, false);
select set_config('request.jwt.claims', '{"is_anonymous": true}', false);
select pg_temp.expect('a guest reads no club chat', (select count(*) = 0 from public.chat_messages));
select pg_temp.expect('a guest sees no polls', (select count(*) = 0 from public.polls) and public.poll_get(:'poll_id') is null);
select pg_temp.blocked('a guest posts in a club chat', format('select public.send_chat_message(%L, ''hi'')', :'room_id'));
select pg_temp.blocked('a guest opens a book room', 'select public.get_or_create_book_channel(''10000000-0000-0000-0000-000000000000'')');
select pg_temp.blocked('a guest opens a DM', format('select public.open_dm_channel(%L)', :cara));
select pg_temp.blocked('a guest blocks someone', format('select public.block_user(%L)', :cara));
select pg_temp.blocked('a guest reports', 'select public.report_content(''post'', ''1'', ''x'')');
select pg_temp.blocked('a guest reads a community profile', 'select public.community_profile_get()');
select pg_temp.blocked('a guest spends community AI', 'select public.claim_community_ai(''community_ai_helper'')');
select pg_temp.blocked('a guest makes a vote', format('select public.vote_poll(%L, gen_random_uuid())', :'poll_id'));
select set_config('request.jwt.claims', '', false);

-- Cara removes Esha, who then loses the shelf book, the chat and the poll.
select set_config('request.jwt.claim.sub', :esha, false);
select public.send_chat_message(:'room_id', 'Esha writes here') as id \gset esha_msg_
select set_config('request.jwt.claim.sub', :cara, false);
select pg_temp.expect('the creator sees Esha''s message', (select count(*) = 1 from public.chat_messages where id = :'esha_msg_id'));
select public.remove_member(:'club_id', :esha);
select pg_temp.expect('removing a member removes their chat messages', (select count(*) = 0 from public.chat_messages where id = :'esha_msg_id'));
select set_config('request.jwt.claim.sub', :esha, false);
select pg_temp.expect('a removed member loses the shelf book', (select count(*) = 0 from public.books where id = :'shelf_id'));
select pg_temp.expect('a removed member loses its chapters', (select count(*) = 0 from public.chapters where book_id = :'shelf_id'));
select pg_temp.expect('a removed member reads no chat', (select count(*) = 0 from public.chat_messages where channel_id = :'room_id'));
select pg_temp.expect('a removed member sees no poll', public.poll_get(:'poll_id') is null);
select pg_temp.blocked('a removed member votes', format('select public.vote_poll(%L, %L)', :'poll_id', :'opt0'));
select pg_temp.blocked('a removed member writes in the chat', format('select public.send_chat_message(%L, ''hi'')', :'room_id'));
select pg_temp.blocked('a removed member rejoins', format('select public.join_group(%L)', :'club_id'));

-- Direct messages, and blocking.
select set_config('request.jwt.claim.sub', :cara, false);
select public.open_dm_channel(:dev) as id \gset dm_
select pg_temp.expect('a DM opens once for a pair', public.open_dm_channel(:dev) = :'dm_id'::uuid);
select public.send_chat_message(:'dm_id', 'Hi Dev') as id \gset dm_msg_
select set_config('request.jwt.claim.sub', :dev, false);
select pg_temp.expect('the other person reads the DM', (select count(*) = 1 from public.chat_messages where channel_id = :'dm_id'));
select pg_temp.expect('the pair is the same from the other side', public.open_dm_channel(:cara) = :'dm_id'::uuid);
select set_config('request.jwt.claim.sub', :esha, false);
select pg_temp.expect('a third person cannot see the DM', (select count(*) = 0 from public.chat_channels where id = :'dm_id') and (select count(*) = 0 from public.chat_messages where channel_id = :'dm_id'));
select pg_temp.blocked('a third person writes in the DM', format('select public.send_chat_message(%L, ''hi'')', :'dm_id'));
select set_config('request.jwt.claim.sub', :dev, false);
select pg_temp.expect('blocking works', public.block_user(:cara));
select pg_temp.expect('the blocked reader''s DM is gone for both', (select count(*) = 0 from public.chat_messages where channel_id = :'dm_id'));
select pg_temp.blocked('writing to someone who blocked you', format('select public.send_chat_message(%L, ''hi'')', :'dm_id'));
select pg_temp.blocked('opening a DM with someone who blocked you', format('select public.open_dm_channel(%L)', :dev));
select set_config('request.jwt.claim.sub', :cara, false);
select pg_temp.blocked('writing after being blocked', format('select public.send_chat_message(%L, ''hi'')', :'dm_id'));
select set_config('request.jwt.claim.sub', :dev, false);
select pg_temp.expect('unblocking works', public.unblock_user(:cara));
select pg_temp.expect('the DM is back', (select count(*) = 1 from public.chat_messages where channel_id = :'dm_id'));
select pg_temp.expect('a report is saved', public.report_content('message', :'dm_msg_id', 'rude') > 0);
select pg_temp.expect('reports are private to the reporter', (select count(*) = 1 from public.community_reports));
select set_config('request.jwt.claim.sub', :cara, false);
select pg_temp.expect('another reader does not see the report', (select count(*) = 0 from public.community_reports));

-- Spoilers in public book rooms follow the reader's own progress.
reset role;
insert into public.chapters values ('10000000-0000-0000-0000-000000000000', 1, 'Two', array['Later.']);
update public.books set chapter_count = 2 where id = '10000000-0000-0000-0000-000000000000';
set role authenticated;
select set_config('request.jwt.claim.sub', :cara, false);
insert into public.library_entries (book_id, furthest_chapter) values ('10000000-0000-0000-0000-000000000000', 1);
select public.get_or_create_book_channel('10000000-0000-0000-0000-000000000000') as id \gset book_
select pg_temp.blocked('a book room for an uploaded book', format('select public.get_or_create_book_channel(%L)', :'shelf_id'));
select public.send_chat_message(:'book_id', 'The ending is a twist', null, 1) as id \gset spoil_
select public.send_chat_message(:'book_id', 'A chapter one thought', null, 0) as id \gset early_
select pg_temp.blocked('tagging a chapter you have not reached', format('select public.send_chat_message(%L, ''x'', null, 5)', :'book_id'));
select set_config('request.jwt.claim.sub', :dev, false);
insert into public.library_entries (book_id, furthest_chapter) values ('10000000-0000-0000-0000-000000000000', 0);
select pg_temp.expect('a reader at chapter 1 sees the early message and not the spoiler',
  (select array_agg(id) = array[:'early_id'::bigint] from public.chat_messages where channel_id = :'book_id'));
select pg_temp.expect('the page function hides it too', (select jsonb_array_length(public.chat_messages_page(:'book_id')) = 1));
update public.library_entries set furthest_chapter = 1 where book_id = '10000000-0000-0000-0000-000000000000';
select pg_temp.expect('reading on reveals the spoiler', (select count(*) = 2 from public.chat_messages where channel_id = :'book_id'));

-- Rewards: only the server grants them, once per source, with daily caps.
select pg_temp.blocked('a reader writes the ledger', format('insert into public.community_ledger (user_id, kind, source_key, xp) values (%L, ''quest'', ''x'', 99)', :dev));
select pg_temp.blocked('a reader grants themselves a reward', format('select private.community_grant(%L, ''quest'', ''k'', 10, 10)', :dev));
select pg_temp.blocked('a reader writes their own profile', format('update public.community_profiles set xp = 9999 where user_id = %L', :dev));
reset role;
select pg_temp.expect('a grant is saved', (private.community_grant(:dev, 'discussion', 'k1', 40, 10) ->> 'xp')::int = 40);
select pg_temp.expect('the same source cannot pay twice', (private.community_grant(:dev, 'discussion', 'k1', 40, 10) ->> 'duplicate')::boolean);
select pg_temp.expect('one grant is capped', (private.community_grant(:dev, 'discussion', 'k2', 500, 0) ->> 'xp')::int = 50);
select private.community_grant(:dev, 'discussion', 'k3', 50, 0), private.community_grant(:dev, 'discussion', 'k4', 50, 0);
select pg_temp.expect('the daily cap stops the rest', (private.community_grant(:dev, 'discussion', 'k5', 50, 0) ->> 'xp')::int = 10);
select pg_temp.expect('after the cap nothing more is paid', (private.community_grant(:dev, 'discussion', 'k6', 50, 0) ->> 'xp')::int = 0);
select pg_temp.expect('the profile adds up', (select xp = (select sum(xp) from public.community_ledger where user_id = :dev) from public.community_profiles where user_id = :dev));
select pg_temp.expect('the ledger adds up', (select sum(xp) = 200 from public.community_ledger where user_id = :dev and kind = 'discussion'));
set role service_role;
select pg_temp.blocked('the ledger is insert-only (update)', 'update public.community_ledger set xp = 0');
select pg_temp.blocked('the ledger is insert-only (delete)', 'delete from public.community_ledger');
reset role;

-- Community AI limits.
update private.daily_limits set per_reader = 2 where name = 'community_ai_helper';
set role authenticated;
select set_config('request.jwt.claim.sub', :dev, false);
select pg_temp.expect('the first two AI uses pass', public.claim_community_ai('community_ai_helper') and public.claim_community_ai('community_ai_helper'));
select pg_temp.expect('the third is refused', not public.claim_community_ai('community_ai_helper'));
select pg_temp.expect('another reader has their own allowance', (select public.claim_community_ai('community_ai_helper') from (select set_config('request.jwt.claim.sub', :cara, false)) s));
select pg_temp.blocked('an unknown limit', 'select public.claim_community_ai(''chat'')');

-- Visitors who are not signed in can call none of it.
set role anon;
select pg_temp.blocked('visitor calls ' || f, 'select public.' || f) from unnest(array[
  'set_member_role(gen_random_uuid(),gen_random_uuid(),''admin'')', 'add_group_book(gen_random_uuid(),gen_random_uuid(),true)', 'remove_group_book(gen_random_uuid(),gen_random_uuid())',
  'group_shelf(gen_random_uuid())', 'edit_post(1,''x'')', 'react_post(1,''x'')', 'unreact_post(1,''x'')', 'send_chat_message(gen_random_uuid(),''x'')', 'edit_chat_message(1,''x'')',
  'delete_chat_message(1)', 'react_chat_message(1,''x'')', 'unreact_chat_message(1,''x'')', 'open_dm_channel(gen_random_uuid())', 'get_or_create_group_channel(gen_random_uuid())',
  'get_or_create_book_channel(gen_random_uuid())', 'chat_messages_page(gen_random_uuid())', 'create_poll(gen_random_uuid(),null,''x'',array[''a'',''b''])', 'vote_poll(gen_random_uuid(),gen_random_uuid())',
  'poll_get(gen_random_uuid())', 'channel_polls(gen_random_uuid())', 'block_user(gen_random_uuid())', 'unblock_user(gen_random_uuid())', 'report_content(''post'',''1'',''x'')', 'equip_costume(null)', 'community_profile_get()',
  'claim_community_ai(''community_ai_helper'')']) f;
select pg_temp.blocked('visitor reads ' || t, 'select * from public.' || t) from unnest(array['chat_messages', 'chat_channels', 'group_books', 'polls', 'poll_votes', 'community_ledger', 'community_profiles', 'user_blocks', 'community_reports']) t;
reset role;

-- A shared book stays until it comes off the shelf, and an account can still be deleted.
set role authenticated;
select set_config('request.jwt.claim.sub', :cara, false);
select pg_temp.blocked('deleting a book that is on a shelf', format('delete from public.books where id = %L', :'shelf_id'));
select pg_temp.expect('the shelf book is still there', (select count(*) = 1 from public.books where id = :'shelf_id'));
select pg_temp.expect('the admin takes it off the shelf', public.remove_group_book(:'club_id', :'shelf_id'));
reset role;
select pg_temp.expect('the shelf row went with it', (select count(*) = 0 from public.group_books where book_id = :'shelf_id'));
delete from public.books where id = :'shelf_id';
select pg_temp.expect('after the shelf rows go, the book can be deleted', (select count(*) = 0 from public.books where id = :'shelf_id'));

-- Unread counts and read pointers.
set role authenticated;
select set_config('request.jwt.claim.sub', :dev, false);
select pg_temp.expect('a club member has unread messages in the club chat',
  (select (x ->> 'unread')::int = 2 from jsonb_array_elements(public.unread_chats()) x where x ->> 'channelId' = :'room_id'));
select pg_temp.expect('and in the direct chat',
  (select (x ->> 'unread')::int = 1 from jsonb_array_elements(public.unread_chats()) x where x ->> 'channelId' = :'dm_id'));
select pg_temp.expect('a book room they never opened is not listed', (select count(*) = 0 from jsonb_array_elements(public.unread_chats()) x where x ->> 'kind' = 'book'));
select pg_temp.expect('reading marks the chat read', public.mark_chat_read(:'room_id', (select max(id) from public.chat_messages where channel_id = :'room_id')));
select pg_temp.expect('a read chat is not listed', (select count(*) = 0 from jsonb_array_elements(public.unread_chats()) x where x ->> 'channelId' = :'room_id'));
select pg_temp.expect('the read pointer never moves back', public.mark_chat_read(:'room_id', 0) and (select last_read_message_id > 0 from public.chat_reads where channel_id = :'room_id'));
select set_config('request.jwt.claim.sub', :esha, false);
select pg_temp.blocked('a removed member marks the club chat read', format('select public.mark_chat_read(%L, 1)', :'room_id'));
select pg_temp.expect('a removed member has nothing unread there', (select count(*) = 0 from jsonb_array_elements(public.unread_chats()) x where x ->> 'channelId' = :'room_id'));
select set_config('request.jwt.claim.sub', :guest, false);
select set_config('request.jwt.claims', '{"is_anonymous": true}', false);
select pg_temp.expect('a guest has nothing unread', public.unread_chats() = '[]'::jsonb);
select pg_temp.blocked('a guest marks a chat read', format('select public.mark_chat_read(%L, 1)', :'room_id'));
select set_config('request.jwt.claims', '', false);
-- New members: only admins hear about a join, never about themselves, the owner or someone removed.
select set_config('request.jwt.claim.sub', :cara, false);
select pg_temp.expect('the owner hears about the member who joined', (select count(*) = 1 from jsonb_array_elements(public.new_members()) x where x ->> 'name' = 'Dev' and x ->> 'groupId' = :'club_id'));
select pg_temp.expect('but not about a removed member', (select count(*) = 0 from jsonb_array_elements(public.new_members()) x where x ->> 'name' = 'Esha'));
select set_config('request.jwt.claim.sub', :dev, false);
select pg_temp.expect('an admin does not hear about themselves or the owner creating the group', (select count(*) = 0 from jsonb_array_elements(public.new_members()) x where x ->> 'name' in ('Dev', 'Cara')));
select set_config('request.jwt.claim.sub', :esha, false);
select pg_temp.expect('a removed member hears nothing', public.new_members() = '[]'::jsonb);
select set_config('request.jwt.claim.sub', :guest, false);
select set_config('request.jwt.claims', '{"is_anonymous": true}', false);
select pg_temp.expect('a guest hears nothing', public.new_members() = '[]'::jsonb);
select set_config('request.jwt.claims', '', false);



-- Live channels: only people who can open a chat may join its channel.
select set_config('request.jwt.claim.sub', :dev, false);
select set_config('realtime.topic', 'community:chat:' || :'room_id', false);
insert into realtime.messages (topic, extension) values ('community:chat:' || :'room_id', 'broadcast');
select pg_temp.expect('a member can speak on the club chat''s channel', (select count(*) = 1 from realtime.messages));
select set_config('request.jwt.claim.sub', :esha, false);
select pg_temp.expect('a removed member cannot listen', (select count(*) = 0 from realtime.messages));
select pg_temp.blocked('a removed member cannot speak', format('insert into realtime.messages (topic, extension) values (%L, ''broadcast'')', 'community:chat:' || :'room_id'));
select set_config('realtime.topic', 'community:chat:not-a-uuid', false);
select set_config('request.jwt.claim.sub', :dev, false);
select pg_temp.blocked('a made-up topic', $$insert into realtime.messages (topic, extension) values ('community:chat:not-a-uuid', 'broadcast')$$);
select set_config('realtime.topic', 'community:room:' || :'room_id', false);
select pg_temp.blocked('other topics are closed', format('insert into realtime.messages (topic, extension) values (%L, ''broadcast'')', 'community:room:' || :'room_id'));
reset role;

-- Virtual Reading Rooms: creation, capacity checks, timer RPCs and attendance.
set role authenticated;
select set_config('request.jwt.claim.sub', :cara, false);
select pg_temp.blocked_as('a public room about a private book', 'private_book', format('select public.create_reading_room(''Open room'', '''', true, 2, %L)', :'other_id'));
select (public.create_reading_room('Cara Sprint Room', 'Quiet 25m sprint', true, 2, '10000000-0000-0000-0000-000000000000') ->> 'id')::uuid as id \gset rroom_
select pg_temp.expect('creator is host and member', (public.reading_room_home(:'rroom_id') -> 'room' ->> 'isHost')::boolean and (public.reading_room_home(:'rroom_id') -> 'room' ->> 'isMember')::boolean);
select pg_temp.expect('room channel is created', (public.reading_room_home(:'rroom_id') ->> 'channelId') is not null);

-- Dev joins the room
select set_config('request.jwt.claim.sub', :dev, false);
select pg_temp.expect('Dev joins reading room', (public.join_reading_room(:'rroom_id') ->> 'ok')::boolean);
select pg_temp.expect('Dev is member but not host', (public.reading_room_home(:'rroom_id') -> 'room' ->> 'isMember')::boolean and not (public.reading_room_home(:'rroom_id') -> 'room' ->> 'isHost')::boolean);

-- Room has capacity 2 (Cara + Dev), so Esha is blocked
select set_config('request.jwt.claim.sub', :esha, false);
select pg_temp.blocked_as('third reader blocked by capacity', 'room_full', format('select public.join_reading_room(%L)', :'rroom_id'));

select pg_temp.expect('reading time needs a place in the room', not (public.room_heartbeat(:'rroom_id') ->> 'ok')::boolean);
select pg_temp.expect('the list is cut to what was asked for', jsonb_array_length(public.reading_rooms_list(null, 1, 0)) = 1 and jsonb_array_length(public.reading_rooms_list(null, 20, 500)) = 0);

-- Someone who closed the tab stops taking a place, and comes back to it if there is room.
reset role;
update public.room_members set last_seen_at = now() - interval '10 minutes' where room_id = :'rroom_id' and user_id = :dev;
set role authenticated;
select pg_temp.expect('a reader who left the page is not counted', (select (x ->> 'memberCount')::int = 1 from jsonb_array_elements(public.reading_rooms_list()) x where x ->> 'id' = :'rroom_id'));
select pg_temp.expect('so someone else can take the place', (public.join_reading_room(:'rroom_id') ->> 'ok')::boolean);
select pg_temp.expect('the room shows who is here', jsonb_array_length(public.reading_room_home(:'rroom_id') -> 'members') = 2);
select public.leave_reading_room(:'rroom_id');
select set_config('request.jwt.claim.sub', :dev, false);
select pg_temp.expect('the first reader comes back', (public.join_reading_room(:'rroom_id') ->> 'ok')::boolean);

-- Timer control: host starts timer
select set_config('request.jwt.claim.sub', :cara, false);
select (public.room_timer_start(:'rroom_id') ->> 'sessionId')::uuid as id \gset sess_
select pg_temp.expect('session is running', (public.reading_room_home(:'rroom_id') -> 'session' ->> 'status') = 'running');

-- Non-host is blocked from controlling timer
select set_config('request.jwt.claim.sub', :dev, false);
select pg_temp.blocked('non-host cannot pause sprint', format('select public.room_timer_pause(%L, %L)', :'rroom_id', :'sess_id'));
select pg_temp.blocked('non-host cannot complete sprint', format('select public.room_timer_complete(%L, %L)', :'rroom_id', :'sess_id'));

-- Host pauses, resumes, and completes
select set_config('request.jwt.claim.sub', :cara, false);
select pg_temp.expect('host pauses sprint', (public.room_timer_pause(:'rroom_id', :'sess_id') ->> 'status') = 'paused');
select pg_temp.expect('host resumes sprint', (public.room_timer_resume(:'rroom_id', :'sess_id') ->> 'status') = 'running');

-- Heartbeat records attendance
select set_config('request.jwt.claim.sub', :dev, false);
select pg_temp.expect('heartbeat records attendance', (public.room_heartbeat(:'rroom_id', :'sess_id') ->> 'ok')::boolean);

-- Host completes sprint
select set_config('request.jwt.claim.sub', :cara, false);
select pg_temp.expect('host completes sprint', (public.room_timer_complete(:'rroom_id', :'sess_id') ->> 'status') = 'completed');

-- Dev leaves room
select set_config('request.jwt.claim.sub', :dev, false);
select pg_temp.expect('Dev leaves room', public.leave_reading_room(:'rroom_id'));
select pg_temp.blocked_as('a reader who is not the host closes it', 'not_allowed', format('select public.close_reading_room(%L)', :'rroom_id'));
select pg_temp.blocked_as('a room about someone else''s book', 'book_not_found', format('select public.create_reading_room(''Peek'', '''', false, 2, %L)', :'other_id'));

-- A private room opens with its code, and with nothing less.
select set_config('request.jwt.claim.sub', :cara, false);
select id as id, code as code from (select (r ->> 'id')::uuid as id, r ->> 'inviteCode' as code from (select public.create_reading_room('Private room', '', false, 5, :'other_id') as r) x) y \gset proom_
select set_config('request.jwt.claim.sub', :dev, false);
select pg_temp.expect('a private room is not found by looking', (select count(*) = 0 from public.reading_rooms where id = :'proom_id'));
select pg_temp.blocked_as('joining a private room without its code', 'invalid_invite_code', format('select public.join_reading_room(%L)', :'proom_id'));
select pg_temp.blocked_as('a wrong code', 'room_not_found', 'select public.join_room_by_code(''000000000000'')');
select pg_temp.expect('the right code opens it, in any case', public.join_room_by_code(' ' || upper(:'proom_code') || ' ') = :'proom_id');
select pg_temp.expect('and then it can be read', (public.reading_room_home(:'proom_id') -> 'room' ->> 'isMember')::boolean);

-- A club's room is for the club, and needs no code.
select set_config('request.jwt.claim.sub', :cara, false);
select (public.create_reading_room('Club room', '', true, 5, :'other_id', :'club_id') ->> 'id')::uuid as id \gset croom_
select set_config('request.jwt.claim.sub', :dev, false);
select pg_temp.expect('a club member joins the club''s room', (public.join_reading_room(:'croom_id') ->> 'ok')::boolean);
select set_config('request.jwt.claim.sub', :esha, false);
select pg_temp.expect('nobody else sees it', (select count(*) = 0 from jsonb_array_elements(public.reading_rooms_list()) x where x ->> 'id' = :'croom_id'));
select pg_temp.blocked_as('nor makes a room in a club that is not theirs', 'group_not_found', format('select public.create_reading_room(''Fake'', '''', true, 5, ''10000000-0000-0000-0000-000000000000'', %L)', :'club_id'));

-- Closing a room ends it for everyone.
select set_config('request.jwt.claim.sub', :cara, false);
select pg_temp.expect('the host closes the room', public.close_reading_room(:'proom_id'));
select set_config('request.jwt.claim.sub', :dev, false);
select pg_temp.expect('a reader inside is told', (public.room_heartbeat(:'proom_id') ->> 'closed')::boolean);
select pg_temp.blocked_as('and its code stops working', 'room_not_found', format('select public.join_room_by_code(%L)', :'proom_code'));
select pg_temp.expect('one club has one chat', public.get_or_create_group_channel(:'club_id') = :'room_id');
reset role;
select pg_temp.blocked('a second chat for the same club', format('insert into public.chat_channels (kind, group_id) values (''group'', %L)', :'club_id'));
select pg_temp.expect('a spoken lesson is limited', (select per_reader = 20 and everyone = 150 from private.daily_limits where name = 'tutor_voice'));
reset role;

-- Reading Quest: quests are made on first look, progress comes from real events, rewards are paid once.
\set fay '''00000000-0000-0000-0000-0000000000c5'''
insert into auth.users values (:fay);
insert into public.profiles (id, display_name) values (:fay, 'Fay');

set role authenticated;
select set_config('request.jwt.claim.sub', :cara, false);
select pg_temp.expect('a reader gets five personal quests', (select count(*) = 5 from jsonb_array_elements(public.quest_board() -> 'quests') x where x ->> 'audience' = 'individual'));
select pg_temp.expect('and one for their club', (select count(*) = 1 from jsonb_array_elements(public.quest_board() -> 'quests') x where x ->> 'audience' = 'team' and x ->> 'groupId' = :'club_id'));
select pg_temp.expect('asking again makes no more', (select count(*) = 6 from jsonb_array_elements(public.quest_board() -> 'quests')) and (select count(*) = 6 from public.quest_instances where user_id = :cara or group_id = :'club_id'));
select pg_temp.expect('weekly quests run Monday to Sunday', (select bool_and(extract(isodow from i.starts_on) = 1 and i.ends_on = i.starts_on + 6) from public.quest_instances i join public.quest_templates t on t.id = i.template_id where t.scope = 'weekly'));
select pg_temp.blocked('a reader moves quest progress', 'update public.quest_instances set progress = 99');
select pg_temp.blocked('a reader writes a quest event', format('insert into public.quest_events (user_id, event_type, source_key) values (%L, ''quiz_completed'', ''x'')', :cara));
select pg_temp.blocked('a reader writes quest progress', format('insert into public.quest_progress (instance_id, user_id, contribution) select id, %L, 9 from public.quest_instances limit 1', :cara));
select pg_temp.blocked('a reader calls the event function', format('select private.quest_event(%L, ''quiz_completed'', ''y'')', :cara));
select pg_temp.blocked('a reader finishes a quest by hand', format('select private.quest_complete(i.id) from public.quest_instances i where i.user_id = %L limit 1', :cara));

-- A quest pays once, however often the same thing is reported.
reset role;
select private.quest_event(:cara, 'quiz_completed', 'test:quiz-1');
select private.quest_event(:cara, 'quiz_completed', 'test:quiz-1');
select pg_temp.expect('a quest pays at its goal, once', (select count(*) = 1 from public.community_ledger where user_id = :cara and kind = 'quest'));
select pg_temp.expect('with the quest''s reward', (select xp = 20 and points = 10 from public.community_ledger where user_id = :cara and kind = 'quest'));
select pg_temp.expect('a first daily quest unlocks the wizard hat', exists (select 1 from public.user_costumes where user_id = :cara and costume_id = 'wizard'));
select pg_temp.expect('the quest records what was paid', exists (
  select 1 from public.quest_progress p join public.quest_instances i on i.id = p.instance_id
   where p.user_id = :cara and i.template_id = 'daily_quiz' and p.claimed_at is not null and p.xp_granted = 20 and p.points_granted = 10));
select private.quest_event(:cara, 'quiz_completed', 'test:quiz-2');
select private.quest_complete(i.id) from public.quest_instances i where i.user_id = :cara and i.template_id = 'daily_quiz';
select pg_temp.expect('a finished quest takes no more events and never pays twice',
  (select count(*) = 1 from public.community_ledger where user_id = :cara and kind = 'quest')
  and (select progress = 1 from public.quest_instances where user_id = :cara and template_id = 'daily_quiz'));

-- Helpful discussion counts three times a day at most.
select private.quest_event(:cara, 'helpful_discussion', 'test:h' || n) from generate_series(1, 5) n;
select pg_temp.expect('helpful discussion counts three a day at most', (select count(*) = 3 from public.quest_events where user_id = :cara and event_type = 'helpful_discussion'));
select pg_temp.expect('and finishes the weekly quest', exists (select 1 from public.quest_instances where user_id = :cara and template_id = 'weekly_helpful' and completed_at is not null));

-- A weekly quest pays its badge. A club quest limits what one member can add.
select private.quest_event(:cara, 'chapter_completed', 'test:c' || n) from generate_series(1, 7) n;
select pg_temp.expect('five chapters finish the weekly quest and give its badge',
  exists (select 1 from public.quest_instances where user_id = :cara and template_id = 'weekly_chapters' and completed_at is not null)
  and exists (select 1 from public.user_community_badges where user_id = :cara and badge_id = 'chapter_chaser'));
select pg_temp.expect('a member adds at most five to the club quest (with one chapter from Dev already, six in all)',
  (select progress = 6 from public.quest_instances where group_id = :'club_id' and template_id = 'team_chapters')
  and (select p.contribution = 5 from public.quest_progress p join public.quest_instances i on i.id = p.instance_id where p.user_id = :cara and i.group_id = :'club_id'));

-- The club finishes the quest together. Everyone who helped is paid once, and nobody else.
update public.quest_templates set goal = 10 where id = 'team_chapters';
select private.quest_event(:dev, 'chapter_completed', 'test:d' || n) from generate_series(1, 8) n;
select pg_temp.expect('the club quest finishes when the members add up',
  (select progress = 10 and completed_at is not null from public.quest_instances where group_id = :'club_id' and template_id = 'team_chapters'));
select pg_temp.expect('each contributor is paid once for it', (
  select count(*) = 2 from public.community_ledger l
   where l.kind = 'quest' and l.xp = 150 and l.source_key like 'quest:' || (select id::text from public.quest_instances where group_id = :'club_id' and template_id = 'team_chapters') || ':%'));
select pg_temp.expect('both get the cape and a removed member does not',
  (select count(*) = 2 from public.user_costumes where costume_id = 'cape' and user_id in (:cara, :dev))
  and not exists (select 1 from public.user_costumes where costume_id = 'cape' and user_id = :esha));
select pg_temp.expect('quest payments add to the profile', (select xp = (select sum(xp) from public.community_ledger where user_id = :cara) from public.community_profiles where user_id = :cara));

-- Real sources: the chapter trigger counts one chapter at a time, and not faster than one a minute.
set role authenticated;
select set_config('request.jwt.claim.sub', :esha, false);
insert into public.library_entries (book_id, furthest_chapter) values ('10000000-0000-0000-0000-000000000000', 0);
update public.library_entries set furthest_chapter = 1 where book_id = '10000000-0000-0000-0000-000000000000';
select pg_temp.expect('reaching the next chapter counts', (select count(*) = 1 from public.quest_events where event_type = 'chapter_completed'));
update public.library_entries set furthest_chapter = 4 where book_id = '10000000-0000-0000-0000-000000000000';
select pg_temp.expect('skipping ahead counts for nothing', (select count(*) = 1 from public.quest_events where event_type = 'chapter_completed'));
update public.library_entries set furthest_chapter = 5 where book_id = '10000000-0000-0000-0000-000000000000';
select pg_temp.expect('a second chapter within a minute counts for nothing', (select count(*) = 1 from public.quest_events where event_type = 'chapter_completed'));
reset role;
update public.quest_events set created_at = now() - interval '2 minutes' where user_id = :esha;
set role authenticated;
select set_config('request.jwt.claim.sub', :esha, false);
update public.library_entries set furthest_chapter = 6 where book_id = '10000000-0000-0000-0000-000000000000';
select pg_temp.expect('a minute later the next chapter counts again', (select count(*) = 2 from public.quest_events where event_type = 'chapter_completed'));
reset role;
update public.quest_events set created_at = now() - interval '2 minutes' where user_id = :esha;
insert into public.chapters (book_id, position, title, paragraphs) values ('10000000-0000-0000-0000-000000000000', 6, 'Before the book', array['A title page.'])
  on conflict (book_id, position) do update set title = excluded.title;
set role authenticated;
select set_config('request.jwt.claim.sub', :esha, false);
update public.library_entries set furthest_chapter = 7 where book_id = '10000000-0000-0000-0000-000000000000';
select pg_temp.expect('going past a title page is not a chapter', (select count(*) = 2 from public.quest_events where event_type = 'chapter_completed'));
select pg_temp.expect('a removed member has no club quest', (select count(*) = 0 from public.quest_instances where group_id = :'club_id')
  and (select count(*) = 0 from jsonb_array_elements(public.quest_board() -> 'quests') x where x ->> 'audience' = 'team'));
select set_config('request.jwt.claim.sub', :cara, false);
select pg_temp.expect('nobody sees another reader''s quests', (select count(*) = 0 from public.quest_instances where user_id = :esha) and (select count(*) = 0 from public.quest_events where user_id = :esha));
select set_config('request.jwt.claim.sub', :dev, false);
select pg_temp.expect('a club member sees the club quest and who helped',
  (select x ->> 'claimedAt' is not null and (x ->> 'xpGranted')::int = 150 and jsonb_array_length(x -> 'contributors') = 2
     from jsonb_array_elements(public.quest_board() -> 'quests') x where x ->> 'templateId' = 'team_chapters'));
select pg_temp.expect('and sees what they were paid in the history', (select count(*) >= 2 from jsonb_array_elements(public.quest_board() -> 'history')));

-- Finishing a quiz counts once.
reset role;
insert into public.quiz_sets (owner_id, book_id, chapter_position, language, difficulty, questions)
values (:esha, '10000000-0000-0000-0000-000000000000', 0, 'en', 1,
  '[{"type":"choice","question":"a","options":["x","y"]},{"type":"choice","question":"b","options":["x","y"]},{"type":"choice","question":"c","options":["x","y"]}]') returning id \gset qset_
insert into public.quizzes (user_id, set_id) values (:esha, :'qset_id') returning id \gset quiz_
select pg_temp.expect('starting a quiz counts for nothing', (select count(*) = 0 from public.quest_events where event_type = 'quiz_completed' and user_id = :esha));
update public.quizzes set finished_at = now() where id = :'quiz_id';
select pg_temp.expect('finishing a quiz counts', (select count(*) = 1 from public.quest_events where user_id = :esha and source_key = 'quiz:' || :'quiz_id'));

-- A new day starts a fresh daily quest, and yesterday's takes nothing.
select private.quest_ensure(:esha);
update public.quest_instances set starts_on = starts_on - 1, ends_on = ends_on - 1, period_key = (starts_on - 1)::text
 where user_id = :esha and template_id = 'daily_room';
select private.quest_event(:esha, 'room_session', 'test:r1');
select pg_temp.expect('a new day makes a new daily quest', (select count(*) = 2 from public.quest_instances where user_id = :esha and template_id = 'daily_room'));
select pg_temp.expect('yesterday''s quest takes nothing', (select progress = 0 and completed_at is null from public.quest_instances where user_id = :esha and template_id = 'daily_room' and starts_on < private.today()));
select pg_temp.expect('today''s quest counted it', (select progress = 1 and completed_at is not null from public.quest_instances where user_id = :esha and template_id = 'daily_room' and starts_on = private.today()));

-- Reactions: a post or message is helpful once two other readers react to it, and short ones never are.
set role authenticated;
select set_config('request.jwt.claim.sub', :fay, false);
select public.join_group(:'club_id');
select set_config('request.jwt.claim.sub', :dev, false);
select public.send_chat_message(:'room_id', 'This chapter changed how I see the whole story, and I keep thinking about it.') as id \gset long_
select public.send_chat_message(:'room_id', 'Short one') as id \gset short_
select public.react_chat_message(:'long_id', '👍');
select public.react_chat_message(:'short_id', '👍');
select set_config('request.jwt.claim.sub', :cara, false);
select public.react_chat_message(:'long_id', '👍');
select public.react_chat_message(:'short_id', '👍');
select pg_temp.expect('one other reader is not enough', (select count(*) = 0 from public.quest_events where source_key like 'helpful:message:%'));
select set_config('request.jwt.claim.sub', :fay, false);
select public.react_chat_message(:'long_id', '👍');
select public.react_chat_message(:'short_id', '👍');
select set_config('request.jwt.claim.sub', :dev, false);
select pg_temp.expect('two other readers make a long message helpful, and writing it yourself does not count',
  (select count(*) = 1 from public.quest_events where source_key = 'helpful:message:' || :'long_id'));
select pg_temp.expect('a short message never is', (select count(*) = 0 from public.quest_events where source_key = 'helpful:message:' || :'short_id'));
select public.react_chat_message(:'long_id', '❤️');
select pg_temp.expect('more reactions do not count it again', (select count(*) = 1 from public.quest_events where event_type = 'helpful_discussion'));

-- A counted reading room sprint is a quest event too.
select set_config('request.jwt.claim.sub', :cara, false);
select (public.room_timer_start(:'rroom_id') ->> 'sessionId')::uuid as id \gset sprint_
reset role;
update public.room_attendance set seconds_present = 800 where session_id = :'sprint_id' and user_id = :cara;
set role authenticated;
select set_config('request.jwt.claim.sub', :cara, false);
select public.room_timer_complete(:'rroom_id', :'sprint_id');
select pg_temp.expect('a counted sprint finishes the daily quest', exists (
  select 1 from public.quest_instances where user_id = :cara and template_id = 'daily_room' and completed_at is not null));
select pg_temp.expect('and pays for it', (select count(*) = 1 from public.community_ledger where user_id = :cara and kind = 'quest' and xp = 30));

-- Guests and visitors.
select set_config('request.jwt.claim.sub', :guest, false);
select set_config('request.jwt.claims', '{"is_anonymous": true}', false);
select pg_temp.blocked('a guest opens the quest board', 'select public.quest_board()');
select pg_temp.expect('a guest sees no quests', (select count(*) = 0 from public.quest_instances) and (select count(*) = 0 from public.quest_templates));
reset role;
select private.quest_event(:guest, 'quiz_completed', 'guest:1');
select pg_temp.expect('a guest earns nothing', (select count(*) = 0 from public.quest_events where user_id = :guest));
select set_config('request.jwt.claims', '', false);
set role anon;
select pg_temp.blocked('a visitor opens the quest board', 'select public.quest_board()');
select pg_temp.blocked('visitor reads ' || t, 'select * from public.' || t) from unnest(array['quest_templates', 'quest_instances', 'quest_progress', 'quest_events']) t;
reset role;

-- Mystery challenges: the key stays private, answers are checked on the server, rewards are paid once.
reset role;
insert into public.chapters values ('10000000-0000-0000-0000-000000000000', 2, 'Three', array['Last.']);
update public.books set chapter_count = 3 where id = '10000000-0000-0000-0000-000000000000';
select public.mystery_create(:cara, '10000000-0000-0000-0000-000000000000', 1, 'riddle', 'medium', 'text', 'I run through the wood. Who am I?', '{}', 'The Fox', array['fox'], array['It is an animal.', 'It is orange.']) as id \gset mys_
select pg_temp.expect('a challenge is made with its key', :'mys_id' is not null);
select pg_temp.expect('a second one the same day is not made', public.mystery_create(:cara, '10000000-0000-0000-0000-000000000000', 1, 'riddle', 'easy', 'text', 'Again?', '{}', 'x', '{}', '{}') is null);
select pg_temp.blocked('a chapter the reader has not reached', format('select public.mystery_create(%L, %L, 2, ''riddle'', ''easy'', ''text'', ''Q'', ''{}'', ''a'', ''{}'', ''{}'')', :dev, '10000000-0000-0000-0000-000000000000'));
select pg_temp.blocked('a kind that does not fit the type', format('select public.mystery_create(%L, %L, 0, ''ordering'', ''easy'', ''text'', ''Q'', ''{}'', ''a'', ''{}'', ''{}'')', :dev, '10000000-0000-0000-0000-000000000000'));

set role authenticated;
select set_config('request.jwt.claim.sub', :cara, false);
select pg_temp.blocked('a reader makes a challenge', format('select public.mystery_create(%L, %L, 0, ''riddle'', ''easy'', ''text'', ''Q'', ''{}'', ''a'', ''{}'', ''{}'')', :cara, '10000000-0000-0000-0000-000000000000'));
select pg_temp.blocked('a reader judges an answer', format('select public.mystery_judged(%L, %L, ''fox'', true)', :cara, :'mys_id'));
select pg_temp.blocked('a reader reads the judge context', format('select public.mystery_judge_context(%L, %L)', :cara, :'mys_id'));
select pg_temp.blocked('a reader settles a prediction', format('select public.mystery_settle(%L, %L, true)', :cara, :'mys_id'));
select pg_temp.blocked('a reader reads the answer keys', 'select * from private.mystery_keys');
select pg_temp.blocked('a reader edits a challenge', 'update public.mystery_challenges set status = ''solved''');
select pg_temp.blocked('a reader writes an attempt', format('insert into public.mystery_attempts (challenge_id, user_id, answer, correct) values (%L, %L, ''x'', true)', :'mys_id', :cara));
select pg_temp.expect('today shows the challenge without its answer',
  (select x ->> 'status' = 'open' and x -> 'hints' = '[]'::jsonb and x ->> 'answer' is null and x::text not ilike '%fox%' from (select public.mystery_today() x) s));
select pg_temp.expect('a reader reads no key column', (select count(*) = 1 from public.mystery_challenges where id = :'mys_id'));
select pg_temp.expect('a hint lowers the reward', (select (x -> 'reward' ->> 'xp')::int = 23 and (x ->> 'hintsUsed')::int = 1 and jsonb_array_length(x -> 'hints') = 1
  from (select public.mystery_hint(:'mys_id') x) s));
select pg_temp.expect('a text answer that does not match goes to the judge and costs nothing',
  (select (x ->> 'judge')::boolean and (x ->> 'attemptsLeft')::int = 3 from (select public.mystery_answer(:'mys_id', 'dog') x) s));
select pg_temp.expect('a one-letter miss is simply wrong', (select not (x ->> 'correct')::boolean and (x ->> 'attemptsLeft')::int = 2 from (select public.mystery_answer(:'mys_id', 'x') x) s));
select pg_temp.expect('a right answer in other spelling is accepted and paid',
  (select (x ->> 'correct')::boolean and x ->> 'status' = 'solved' and (x ->> 'xpGranted')::int = 23 and x ->> 'answer' = 'The Fox' from (select public.mystery_answer(:'mys_id', ' FOX! ') x) s));
select pg_temp.expect('it paid once', (select count(*) = 1 from public.community_ledger where user_id = :cara and source_key = 'mystery:' || :'mys_id'));
select public.mystery_answer(:'mys_id', 'the fox');
select public.mystery_hint(:'mys_id');
select pg_temp.expect('answering again pays nothing more and hints do nothing',
  (select count(*) = 1 from public.community_ledger where user_id = :cara and kind = 'mystery') and (select hints_used = 1 and attempts = 2 from public.mystery_challenges where id = :'mys_id'));
select pg_temp.blocked('an answer that is empty', format('select public.mystery_answer(%L, ''   '')', :'mys_id'));
select pg_temp.blocked('someone else''s challenge', format('select public.mystery_answer(%L, ''fox'')', gen_random_uuid()));

-- Nobody else can see it.
select set_config('request.jwt.claim.sub', :esha, false);
select pg_temp.expect('another reader sees none of it', (select count(*) = 0 from public.mystery_challenges) and (select count(*) = 0 from public.mystery_attempts) and public.mystery_today() is null);
select pg_temp.blocked('another reader answers it', format('select public.mystery_answer(%L, ''fox'')', :'mys_id'));
select pg_temp.blocked('another reader takes a hint', format('select public.mystery_hint(%L)', :'mys_id'));

-- A free-text answer goes to the judge, who decides. Three wrong verdicts close the challenge.
reset role;
select public.mystery_create(:esha, '10000000-0000-0000-0000-000000000000', 0, 'clue', 'hard', 'text', 'Three clues. Who?', '{"clues":["a","b","c"]}', 'Garden Gate', '{}', array['one']) as id \gset mys_e_
select pg_temp.expect('the judge reads the key', public.mystery_judge_context(:esha, :'mys_e_id') ->> 'expected' = 'Garden Gate');
select pg_temp.expect('a stranger gets no judge context', public.mystery_judge_context(:cara, :'mys_e_id') is null);
select public.mystery_judged(:esha, :'mys_e_id', 'a door', false);
select public.mystery_judged(:esha, :'mys_e_id', 'a wall', false);
select pg_temp.expect('two wrong verdicts leave it open', (select status = 'open' and attempts = 2 from public.mystery_challenges where id = :'mys_e_id'));
select pg_temp.expect('the third closes it and shows the answer',
  (select x ->> 'status' = 'failed' and x ->> 'answer' = 'Garden Gate' from (select public.mystery_judged(:esha, :'mys_e_id', 'a gate house', false) x) s));
select pg_temp.expect('a failed challenge pays nothing', (select count(*) = 0 from public.community_ledger where user_id = :esha and kind = 'mystery'));
select pg_temp.expect('a verdict after the end changes nothing', (select x ->> 'status' = 'failed' from (select public.mystery_judged(:esha, :'mys_e_id', 'garden gate', true) x) s));
select pg_temp.expect('and the judge context is gone', public.mystery_judge_context(:esha, :'mys_e_id') is null);

-- An accepted verdict pays.
select public.mystery_create(:dev, '10000000-0000-0000-0000-000000000000', 0, 'word', 'easy', 'text', 'Unscramble it', '{"tiles":["g","a","r","d","e","n"]}', 'garden', '{}', array['g', 'ga']) as id \gset mys_d_
select pg_temp.expect('an accepted verdict solves it', (select x ->> 'status' = 'solved' and (x ->> 'xpGranted')::int = 20 from (select public.mystery_judged(:dev, :'mys_d_id', 'a garden', true) x) s));

-- Time runs out on the server.
update public.mystery_challenges set day = day - 1 where user_id = :dev;
select public.mystery_create(:dev, '10000000-0000-0000-0000-000000000000', 1, 'riddle', 'easy', 'text', 'Late?', '{}', 'owl', '{}', '{}') as id \gset mys_late_
update public.mystery_challenges set expires_at = now() - interval '1 minute' where id = :'mys_late_id';
set role authenticated;
select set_config('request.jwt.claim.sub', :dev, false);
select pg_temp.expect('an answer after the time is refused and the answer is shown',
  (select x ->> 'status' = 'expired' and x ->> 'answer' = 'owl' and not (x ->> 'correct')::boolean from (select public.mystery_answer(:'mys_late_id', 'owl') x) s));
select pg_temp.expect('nothing was paid for it', (select count(*) = 0 from public.community_ledger where source_key = 'mystery:' || :'mys_late_id'));

-- Putting events in order: spaces and commas do not matter.
reset role;
update public.mystery_challenges set day = day - 1 where user_id = :cara;
select public.mystery_create(:cara, '10000000-0000-0000-0000-000000000000', 1, 'ordering', 'easy', 'order', 'Put these in order', '{"items":["a","b","c"]}', '2,0,1', '{}', array['first']) as id \gset mys_o_
set role authenticated;
select set_config('request.jwt.claim.sub', :cara, false);
select pg_temp.expect('a wrong order is wrong and shows no judge', (select not (x ->> 'correct')::boolean and x ->> 'judge' is null and (x ->> 'attemptsLeft')::int = 1 from (select public.mystery_answer(:'mys_o_id', '0,1,2') x) s));
select pg_temp.expect('the right order, spaced differently, is right', (select (x ->> 'correct')::boolean from (select public.mystery_answer(:'mys_o_id', '2, 0, 1') x) s));

-- A prediction waits until the next chapter has been read, then is judged.
reset role;
update public.mystery_challenges set day = day - 2 where user_id = :cara and status = 'solved' and type = 'ordering';
select public.mystery_create(:cara, '10000000-0000-0000-0000-000000000000', 1, 'prediction', 'medium', 'prediction', 'What happens next?', '{}', '', '{}', '{}') as id \gset mys_p_
select pg_temp.blocked('a prediction for a chapter that is not the latest', format('select public.mystery_create(%L, %L, 0, ''prediction'', ''easy'', ''prediction'', ''Q'', ''{}'', '''', ''{}'', ''{}'')', :esha, '10000000-0000-0000-0000-000000000000'));
set role authenticated;
select set_config('request.jwt.claim.sub', :cara, false);
select pg_temp.expect('a prediction is saved and waits', (select x ->> 'status' = 'waiting' and x ->> 'prediction' = 'The fox wins' and (x ->> 'ready')::boolean = false from (select public.mystery_answer(:'mys_p_id', 'The fox wins') x) s));
select pg_temp.expect('it pays nothing yet', (select count(*) = 0 from public.community_ledger where source_key = 'mystery:' || :'mys_p_id'));
select pg_temp.expect('it cannot be judged before the next chapter', public.mystery_waiting(:'mys_p_id') is null);
reset role;
select pg_temp.expect('the server cannot settle it early', (select x ->> 'status' = 'waiting' from (select public.mystery_settle(:cara, :'mys_p_id', true) x) s));
update public.library_entries set furthest_chapter = 2 where user_id = :cara and book_id = '10000000-0000-0000-0000-000000000000';
set role authenticated;
select set_config('request.jwt.claim.sub', :cara, false);
select pg_temp.expect('after reading on, the prediction is ready to judge', public.mystery_waiting(:'mys_p_id') ->> 'prediction' = 'The fox wins' and (public.mystery_waiting(:'mys_p_id') ->> 'nextChapter')::int = 2);
select pg_temp.expect('history says it is ready', (select (x ->> 'ready')::boolean from jsonb_array_elements(public.mystery_history()) x where x ->> 'id' = :'mys_p_id'));
reset role;
select pg_temp.expect('a good prediction is paid', (select x ->> 'status' = 'solved' and (x ->> 'xpGranted')::int = 30 from (select public.mystery_settle(:cara, :'mys_p_id', true) x) s));
select pg_temp.expect('and is settled once', (select x ->> 'status' = 'solved' from (select public.mystery_settle(:cara, :'mys_p_id', false) x) s) and (select count(*) = 1 from public.community_ledger where source_key = 'mystery:' || :'mys_p_id'));

-- Ten solved challenges unlock the detective hat and the badge.
insert into public.mystery_challenges (user_id, day, book_id, max_chapter, type, difficulty, kind, prompt, status, attempts, max_attempts, expires_at, created_at)
select :dev, private.today() - 10 - n, '10000000-0000-0000-0000-000000000000', 0, 'riddle', 'easy', 'text', 'old', 'solved', 1, 3, now(), now() - make_interval(days => 20 + n) from generate_series(1, 8) n;
select pg_temp.expect('nine solved is not enough', not exists (select 1 from public.user_costumes where user_id = :dev and costume_id = 'detective'));
update public.mystery_challenges set day = day - 2 where id = :'mys_late_id';
select public.mystery_create(:dev, '10000000-0000-0000-0000-000000000000', 1, 'riddle', 'easy', 'text', 'Tenth?', '{}', 'ten', '{}', '{}') as id \gset mys_t_
set role authenticated;
select set_config('request.jwt.claim.sub', :dev, false);
select public.mystery_answer(:'mys_t_id', 'ten');
reset role;
select pg_temp.expect('the tenth gives the detective hat and the Mystery Master badge',
  exists (select 1 from public.user_costumes where user_id = :dev and costume_id = 'detective')
  and exists (select 1 from public.user_community_badges where user_id = :dev and badge_id = 'mystery_master'));

-- History pages, newest first, and only the reader's own.
set role authenticated;
select pg_temp.expect('history lists the reader''s challenges, newest first', (select jsonb_array_length(public.mystery_history(null, 3)) = 3 and (public.mystery_history(null, 3) -> 0 ->> 'id') = :'mys_t_id'));
select pg_temp.expect('the next page starts after the cursor',
  (select jsonb_array_length(public.mystery_history((public.mystery_history(null, 2) -> 1 ->> 'createdAt')::timestamptz, 30)) = (select count(*) - 2 from public.mystery_challenges)));
select set_config('request.jwt.claim.sub', :esha, false);
select pg_temp.expect('history never shows another reader''s challenges', (select count(*) = 1 from jsonb_array_elements(public.mystery_history())));

-- Guests and visitors.
select set_config('request.jwt.claim.sub', :guest, false);
select set_config('request.jwt.claims', '{"is_anonymous": true}', false);
select pg_temp.blocked('a guest opens the mystery', 'select public.mystery_today()');
select pg_temp.blocked('a guest answers', format('select public.mystery_answer(%L, ''x'')', :'mys_id'));
select pg_temp.blocked('a guest takes a hint', format('select public.mystery_hint(%L)', :'mys_id'));
select pg_temp.blocked('a guest reads history', 'select public.mystery_history()');
select pg_temp.expect('a guest sees no challenges', (select count(*) = 0 from public.mystery_challenges));
select set_config('request.jwt.claims', '', false);
set role anon;
select pg_temp.blocked('visitor calls ' || f, 'select public.' || f) from unnest(array[
  'mystery_today()', 'mystery_answer(gen_random_uuid(),''x'')', 'mystery_hint(gen_random_uuid())', 'mystery_waiting(gen_random_uuid())', 'mystery_history()',
  'mystery_create(gen_random_uuid(),gen_random_uuid(),0,''riddle'',''easy'',''text'',''q'',''{}'',''a'',''{}'',''{}'')', 'mystery_judged(gen_random_uuid(),gen_random_uuid(),''x'',true)',
  'mystery_judge_context(gen_random_uuid(),gen_random_uuid())', 'mystery_settle(gen_random_uuid(),gen_random_uuid(),true)']) f;
select pg_temp.blocked('visitor reads ' || t, 'select * from public.' || t) from unnest(array['mystery_challenges', 'mystery_attempts']) t;
reset role;

-- Competitions: scores come only from recorded events, rules hold, results are paid once, and privacy holds.
reset role;
select pg_temp.expect('the scoring check rejects odd config', not private.scoring_ok('{"chapter": 500}') and not private.scoring_ok('{"hack": 1}') and not private.scoring_ok('{"chapter": 1.5}') and private.scoring_ok('{"chapter": 10, "quiz": 20}'));
select pg_temp.expect('a right answer earns the base plus a speed bonus',
  private.battle_points('{"battle": 100, "speed": 50}', true, 0) = 150 and private.battle_points('{"battle": 100, "speed": 50}', true, 10000) = 125
  and private.battle_points('{"battle": 100, "speed": 50}', true, 25000) = 100 and private.battle_points('{"battle": 100, "speed": 50}', true, 30001) = 0
  and private.battle_points('{"battle": 100, "speed": 50}', false, 0) = 0);

set role authenticated;
select set_config('request.jwt.claim.sub', :cara, false);
select public.competition_create('Reading week', 'Who reads most', 'individual', 'public', 'general', now(), now() + interval '2 days', null, null) as id \gset cmp_a_
select pg_temp.expect('the owner is entered as a member', (select count(*) = 1 from public.competition_members where competition_id = :'cmp_a_id' and user_id = :cara));
select pg_temp.expect('the default scoring is filled in', (select scoring = '{"chapter": 10, "quiz": 20, "mystery": 30, "room": 25}'::jsonb from public.competitions where id = :'cmp_a_id'));
select pg_temp.blocked('a bad title', $$select public.competition_create('ab', '', 'individual', 'public', 'general', now(), now() + interval '2 days', null, null)$$);
select pg_temp.blocked('a window under an hour', $$select public.competition_create('Too short', '', 'individual', 'public', 'general', now(), now() + interval '10 minutes', null, null)$$);
select pg_temp.blocked('a window over a month', $$select public.competition_create('Too long', '', 'individual', 'public', 'general', now(), now() + interval '40 days', null, null)$$);
select pg_temp.blocked('a quiz battle made from the browser', $$select public.competition_create('Battle', '', 'quiz_battle', 'public', 'general', now(), now() + interval '2 days', null, null)$$);
select pg_temp.blocked('a scoring config worth nothing', $$select public.competition_create('Zero', '', 'individual', 'public', 'general', now(), now() + interval '2 days', '{"chapter": 0}', null)$$);
select pg_temp.blocked('a club competition without a club', $$select public.competition_create('Clubless', '', 'club', 'public', 'general', now(), now() + interval '2 days', null, null)$$);

select set_config('request.jwt.claim.sub', :dev, false);
select pg_temp.expect('the competition is public and browsable', (select jsonb_array_length(public.competition_list('browse')) >= 1));
select public.competition_join(:'cmp_a_id');
select pg_temp.expect('a reader joins a public competition', (select count(*) = 2 from public.competition_members where competition_id = :'cmp_a_id'));
select pg_temp.expect('joining twice changes nothing', (select public.competition_join(:'cmp_a_id') and (select count(*) = 2 from public.competition_members where competition_id = :'cmp_a_id')));

-- Events: duplicates, caps, the minimum gap, outsiders.
reset role;
select private.competition_feed(:cara, 'chapter', 'cmp:c1');
select private.competition_feed(:cara, 'chapter', 'cmp:c1');
select pg_temp.expect('an event counts once', (select points = 10 and events = 1 from public.competition_scores where competition_id = :'cmp_a_id' and user_id = :cara));
select private.competition_feed(:cara, 'chapter', 'cmp:c2');
select pg_temp.expect('a second chapter inside a minute does not count', (select points = 10 from public.competition_scores where competition_id = :'cmp_a_id' and user_id = :cara));
select pg_temp.expect('and is flagged for the owner', (select count(*) = 1 from public.competition_flags where competition_id = :'cmp_a_id' and user_id = :cara and reason = 'too_fast'));
update public.competition_events set created_at = created_at - interval '5 minutes' where competition_id = :'cmp_a_id';
select private.competition_feed(:cara, 'chapter', 'cmp:c2');
select pg_temp.expect('a chapter after the gap counts', (select points = 20 from public.competition_scores where competition_id = :'cmp_a_id' and user_id = :cara));
select private.competition_feed(:cara, 'mystery', 'cmp:m1');
select private.competition_feed(:cara, 'mystery', 'cmp:m2');
select pg_temp.expect('a mystery counts once a day', (select points = 50 from public.competition_scores where competition_id = :'cmp_a_id' and user_id = :cara)
  and exists (select 1 from public.competition_flags where competition_id = :'cmp_a_id' and reason = 'daily_cap'));
select private.competition_feed(:esha, 'chapter', 'cmp:e1');
select pg_temp.expect('a reader who has not joined earns nothing', not exists (select 1 from public.competition_scores where competition_id = :'cmp_a_id' and user_id = :esha));
select private.competition_feed(:cara, 'badkind', 'cmp:x');
select pg_temp.expect('an unknown kind earns nothing', (select events = 3 from public.competition_scores where competition_id = :'cmp_a_id' and user_id = :cara));

-- The quest sink feeds competitions too (and a competition problem never stops it).
select private.quest_event(:dev, 'quiz_completed', 'cmp:quiz1');
select pg_temp.expect('a finished quiz counts through the quest sink', (select points = 20 from public.competition_scores where competition_id = :'cmp_a_id' and user_id = :dev));
select private.quest_event(:dev, 'quiz_completed', 'cmp:quiz1');
select pg_temp.expect('the same quiz does not count twice', (select points = 20 from public.competition_scores where competition_id = :'cmp_a_id' and user_id = :dev));

-- Not started yet, and already over: no points.
set role authenticated;
select set_config('request.jwt.claim.sub', :cara, false);
select public.competition_create('Later', '', 'marathon', 'public', 'general', now() + interval '1 day', now() + interval '3 days', null, null) as id \gset cmp_later_
select pg_temp.expect('a marathon scores chapters only', (select scoring = '{"chapter": 10}'::jsonb from public.competitions where id = :'cmp_later_id'));
reset role;
select private.competition_feed(:cara, 'chapter', 'cmp:later1');
select pg_temp.expect('events before the start do not count', not exists (select 1 from public.competition_scores where competition_id = :'cmp_later_id'));

-- Ranking: ties share a rank.
update public.competition_scores set points = 50 where competition_id = :'cmp_a_id' and user_id = :dev;
set role authenticated;
select set_config('request.jwt.claim.sub', :esha, false);
select public.competition_join(:'cmp_a_id');
reset role;
insert into public.competition_scores (competition_id, user_id, points, events, last_event_at) values (:'cmp_a_id', :esha, 20, 1, now());
set role authenticated;
select pg_temp.expect('tied readers share rank 1 and the next is 3',
  (select array_agg((l ->> 'rank')::int order by ord) = array[1, 1, 3] from jsonb_array_elements(public.competition_view(:'cmp_a_id') -> 'leaders') with ordinality t(l, ord)));
select pg_temp.expect('the view shows the reader''s own place', (select (l ->> 'isMe')::boolean from jsonb_array_elements(public.competition_view(:'cmp_a_id') -> 'leaders') l where l ->> 'name' = 'Esha'));
select pg_temp.expect('only the owner sees flags', (public.competition_view(:'cmp_a_id') -> 'flags') = '[]'::jsonb);
select pg_temp.blocked('a member disqualifies someone', format('select public.competition_disqualify(%L, %L)', :'cmp_a_id', :dev));
select pg_temp.expect('a reader sees only their own events', (select count(*) = 0 from public.competition_events where user_id <> :esha));

-- The owner disqualifies a cheater, whose points stop counting.
select set_config('request.jwt.claim.sub', :cara, false);
select pg_temp.expect('the owner sees the flags', (select jsonb_array_length(public.competition_view(:'cmp_a_id') -> 'flags') >= 2));
select pg_temp.blocked('disqualifying herself', format('select public.competition_disqualify(%L, %L)', :'cmp_a_id', :cara));
select pg_temp.expect('the owner disqualifies a reader', public.competition_disqualify(:'cmp_a_id', :esha));
select pg_temp.expect('the disqualified reader leaves the board', (select count(*) = 2 from jsonb_array_elements(public.competition_view(:'cmp_a_id') -> 'leaders')));
reset role;
select private.competition_feed(:esha, 'quiz', 'cmp:e-after');
select pg_temp.expect('a disqualified reader earns nothing more', (select points = 20 from public.competition_scores where competition_id = :'cmp_a_id' and user_id = :esha));

-- Finishing: lazy, once, paid, announced.
update public.competitions set starts_at = starts_at - interval '4 days', ends_at = ends_at - interval '3 days' where id = :'cmp_a_id';
set role authenticated;
select set_config('request.jwt.claim.sub', :dev, false);
select pg_temp.expect('the first reader to look closes it', (select (public.competition_view(:'cmp_a_id') ->> 'status') = 'finished'));
select pg_temp.expect('results hold the leader and the tie',
  (select count(*) = 2 and bool_and(rank = 1 or rank = 1) from public.competition_results where competition_id = :'cmp_a_id' and rank = 1 and reward_xp = 150));
select pg_temp.expect('the winner is paid once', (select count(*) = 1 from public.community_ledger where user_id = :dev and source_key = 'competition:' || :'cmp_a_id' and xp = 150));
select pg_temp.expect('the winner gets the crown and a podium badge',
  exists (select 1 from public.user_costumes where user_id = :dev and costume_id = 'crown')
  and exists (select 1 from public.user_community_badges where user_id = :dev and badge_id = 'podium_finisher'));
select pg_temp.expect('a disqualified reader gets no result', not exists (select 1 from public.competition_results where competition_id = :'cmp_a_id' and user_id = :esha));
select pg_temp.expect('the announcement is posted to the competition channel',
  (select count(*) = 1 from public.chat_messages m join public.chat_channels c on c.id = m.channel_id where c.competition_id = :'cmp_a_id' and m.body like 'Results are in for "Reading week"%'));
select pg_temp.expect('a reader of the competition can open the channel', (select count(*) = 1 from public.chat_channels where competition_id = :'cmp_a_id'));
select pg_temp.expect('history lists it with my rank', (select (public.competition_list('history') -> 0 ->> 'myRank')::int = 1));
select pg_temp.expect('finishing again changes nothing', public.competition_view(:'cmp_a_id') is not null
  and (select count(*) = 2 from public.competition_results where competition_id = :'cmp_a_id')
  and (select count(*) = 1 from public.community_ledger where user_id = :dev and source_key = 'competition:' || :'cmp_a_id'));
reset role;
select pg_temp.expect('finalise on a finished competition does nothing', not private.competition_finalise(:'cmp_a_id'));
select private.competition_feed(:dev, 'quiz', 'cmp:after-end');
select pg_temp.expect('events after the end do not count', (select points = 50 from public.competition_scores where competition_id = :'cmp_a_id' and user_id = :dev));
set role authenticated;
select set_config('request.jwt.claim.sub', :esha, false);
select pg_temp.blocked('joining a finished competition', format('select public.competition_join(%L)', :'cmp_a_id'));

-- A competition of one has no winner and pays nothing.
select set_config('request.jwt.claim.sub', :esha, false);
select public.competition_create('Lonely', '', 'marathon', 'public', 'general', now(), now() + interval '2 days', null, null) as id \gset cmp_solo_
reset role;
select private.competition_feed(:esha, 'chapter', 'cmp:solo1');
update public.competitions set starts_at = starts_at - interval '4 days', ends_at = ends_at - interval '3 days' where id = :'cmp_solo_id';
select pg_temp.expect('a lone entrant closes', private.competition_finalise(:'cmp_solo_id'));
select pg_temp.expect('without a reward', (select reward_xp = 0 from public.competition_results where competition_id = :'cmp_solo_id')
  and not exists (select 1 from public.community_ledger where source_key = 'competition:' || :'cmp_solo_id'));

-- Private competitions, invitations and blocks.
set role authenticated;
select set_config('request.jwt.claim.sub', :cara, false);
select public.competition_create('Secret', '', 'mystery_tournament', 'private', 'mystery', now(), now() + interval '2 days', '{"mystery": 40, "chapter": 99}', null) as id \gset cmp_p_
select pg_temp.expect('the type keeps only its own scoring', (select scoring = '{"mystery": 40}'::jsonb from public.competitions where id = :'cmp_p_id'));
select set_config('request.jwt.claim.sub', :dev, false);
select pg_temp.expect('a private competition is hidden from others', (select count(*) = 0 from public.competitions where id = :'cmp_p_id'));
select pg_temp.expect('and from the browse list', (select count(*) = 0 from jsonb_array_elements(public.competition_list('browse')) l where l ->> 'id' = :'cmp_p_id'));
select pg_temp.blocked('viewing it', format('select public.competition_view(%L)', :'cmp_p_id'));
select pg_temp.blocked('joining it without an invitation', format('select public.competition_join(%L)', :'cmp_p_id'));
select pg_temp.blocked('inviting to a competition that is not theirs', format('select public.competition_invite(%L, %L)', :'cmp_p_id', :esha));
select set_config('request.jwt.claim.sub', :cara, false);
select pg_temp.expect('the owner lists people from her clubs', (select count(*) >= 2 from jsonb_array_elements(public.competition_people())));
select pg_temp.blocked('inviting a stranger', format('select public.competition_invite(%L, %L)', :'cmp_p_id', :guest));
select pg_temp.expect('the owner invites a clubmate', public.competition_invite(:'cmp_p_id', :dev));
select set_config('request.jwt.claim.sub', :dev, false);
select pg_temp.expect('the invitee sees the competition', (select count(*) = 1 from public.competitions where id = :'cmp_p_id'));
select pg_temp.expect('and the invitation', (select jsonb_array_length(public.competition_inbox()) = 1));
select pg_temp.expect('the inviter and invitee see the invite row', (select count(*) = 1 from public.competition_invites));
select set_config('request.jwt.claim.sub', :esha, false);
select pg_temp.expect('others do not see the invite row', (select count(*) = 0 from public.competition_invites));
select set_config('request.jwt.claim.sub', :dev, false);
select public.competition_respond((select id from public.competition_invites where invitee_id = :dev), true);
select pg_temp.expect('accepting enters the competition', (select count(*) = 2 from public.competition_members where competition_id = :'cmp_p_id'));
select pg_temp.blocked('answering the same invitation twice', format('select public.competition_respond(%L, true)', (select id from public.competition_invites where invitee_id = :dev)));
select set_config('request.jwt.claim.sub', :esha, false);
select pg_temp.expect('a stranger still sees nothing of it', (select count(*) = 0 from public.competition_members where competition_id = :'cmp_p_id') and (select count(*) = 0 from public.competition_scores where competition_id = :'cmp_p_id'));
select set_config('request.jwt.claim.sub', :cara, false);
select public.block_user(:esha);
select pg_temp.blocked('inviting someone she blocked', format('select public.competition_invite(%L, %L)', :'cmp_p_id', :esha));
select public.unblock_user(:esha);

-- Club vs club: teams are clubs, and a club needs an admin or a member to enter.
select set_config('request.jwt.claim.sub', :dev, false);
select public.create_book('{"title":"Dev book","language":"en","format":"txt","wordCount":2}', '[{"title":"One","paragraphs":["Delta"]}]') as id \gset devbook_
select public.create_group('Dev club', 'about', true, :'devbook_id', current_date + 30) as id \gset devclub_
select set_config('request.jwt.claim.sub', :cara, false);
select public.competition_create('Club cup', '', 'club', 'public', 'general', now(), now() + interval '2 days', null, :'club_id') as id \gset cmp_c_
select pg_temp.expect('her club is the first team', (select count(*) = 1 from public.competition_teams where competition_id = :'cmp_c_id' and group_id = :'club_id'));
select pg_temp.blocked('a club she does not run', format('select public.competition_create(''Not mine'', '''', ''club'', ''public'', ''general'', now(), now() + interval ''2 days'', null, %L)', :'devclub_id'));
reset role;
update public.group_members set removed_at = null where group_id = :'club_id' and user_id = :esha;
set role authenticated;
select set_config('request.jwt.claim.sub', :esha, false);
select pg_temp.blocked('joining a club competition without a club', format('select public.competition_join(%L)', :'cmp_c_id'));
select pg_temp.blocked('joining for a club she is not in', format('select public.competition_join(%L, %L)', :'cmp_c_id', :'devclub_id'));
select public.competition_join(:'cmp_c_id', :'club_id');
select set_config('request.jwt.claim.sub', :dev, false);
select public.competition_join(:'cmp_c_id', :'devclub_id');
select pg_temp.expect('a club''s admin adds the club as a team', (select count(*) = 2 from public.competition_teams where competition_id = :'cmp_c_id'));
reset role;
select private.competition_feed(:cara, 'quiz', 'cmp:club-q1');
select private.competition_feed(:esha, 'quiz', 'cmp:club-q2');
select private.competition_feed(:dev, 'room', 'cmp:club-r1');
select pg_temp.expect('a club scores the sum of its members',
  (select points = 40 from private.competition_board(:'cmp_c_id') where group_id = :'club_id') and (select points = 25 from private.competition_board(:'cmp_c_id') where group_id = :'devclub_id'));
select pg_temp.expect('the winning club ranks first', (select rank = 1 from private.competition_board(:'cmp_c_id') where group_id = :'club_id'));
update public.competitions set starts_at = starts_at - interval '4 days', ends_at = ends_at - interval '3 days' where id = :'cmp_c_id';
select pg_temp.expect('a club competition closes', private.competition_finalise(:'cmp_c_id'));
select pg_temp.expect('every scoring member of the winning club is paid',
  (select count(*) = 2 from public.community_ledger where source_key = 'competition:' || :'cmp_c_id' and xp = 150 and user_id in (:cara, :esha)));
select pg_temp.expect('the other club gets the second prize', (select count(*) = 1 from public.community_ledger where source_key = 'competition:' || :'cmp_c_id' and xp = 80 and user_id = :dev));

-- Quiz battle: the answer stays private and the clock is the server's.
select public.competition_create_battle(:cara, 'Chapter duel', '', 'public', 'general', now(), now() + interval '2 days', null, null, 0,
  '[{"type":"choice","question":"Q1?","options":["a","b","c","d"]},{"type":"choice","question":"Q2?","options":["a","b","c","d"]},{"type":"truth","question":"Q3","options":["True","False"]}]',
  '[{"answer":1,"why":"one"},{"answer":2,"why":"two"},{"answer":0,"why":"three"}]') as id \gset cmp_b_
select pg_temp.blocked('a battle with too few questions', format('select public.competition_create_battle(%L, ''Tiny'', '''', ''public'', ''general'', now(), now() + interval ''2 days'', null, %L, 0, ''[]'', ''[]'')', :cara, :'shelf_id'));
select pg_temp.blocked_as('a public battle about a private book', 'private_book', format('select public.competition_create_battle(%L, ''Leak'', '''', ''public'', ''general'', now(), now() + interval ''2 days'', null, %L, 0, %L, %L)', :cara, :'other_id',
  '[{"type":"choice","question":"a","options":["x","y"]},{"type":"choice","question":"b","options":["x","y"]},{"type":"choice","question":"c","options":["x","y"]}]', '[{"answer":0},{"answer":0},{"answer":0}]'));
select public.competition_create_battle(:cara, 'Later chapter', '', 'public', 'general', now(), now() + interval '2 days', null, '10000000-0000-0000-0000-000000000000', 3,
  '[{"type":"choice","question":"a","options":["x","y"]},{"type":"choice","question":"b","options":["x","y"]},{"type":"choice","question":"c","options":["x","y"]}]', '[{"answer":0},{"answer":0},{"answer":0}]') as id \gset late_
insert into public.library_entries (user_id, book_id, furthest_chapter) values (:dev, '10000000-0000-0000-0000-000000000000', 2) on conflict (user_id, book_id) do update set furthest_chapter = 2;
set role authenticated;
select set_config('request.jwt.claim.sub', :dev, false);
select pg_temp.blocked_as('joining a battle about a later chapter', 'read_first', format('select public.competition_join(%L)', :'late_id'));
reset role;
update public.library_entries set furthest_chapter = 3 where user_id = :dev and book_id = '10000000-0000-0000-0000-000000000000';
set role authenticated;
select pg_temp.expect('after reading it, they join', public.competition_join(:'late_id'));
reset role;
delete from public.competitions where id = :'late_id';
select set_config('request.jwt.claim.sub', :cara, false);
select pg_temp.expect('the battle scoring is the default', (select scoring = '{"battle": 100, "speed": 50}'::jsonb from public.competitions where id = :'cmp_b_id'));
set role authenticated;
select set_config('request.jwt.claim.sub', :cara, false);
select pg_temp.blocked('reading battle questions directly', 'select * from private.battle_questions');
select pg_temp.expect('the next question has no answer in it', (public.battle_next(:'cmp_b_id') -> 'question') ? 'question' and not ((public.battle_next(:'cmp_b_id') -> 'question') ? 'answer'));
select pg_temp.expect('asking again returns the same open question', (public.battle_next(:'cmp_b_id') ->> 'idx') = '0');
select pg_temp.blocked('answering a question that was not asked', format('select public.battle_answer(%L, 1, 0)', :'cmp_b_id'));
select pg_temp.expect('a quick right answer gets nearly the full bonus', (select (x ->> 'correct')::boolean and (x ->> 'points')::int >= 145 from (select public.battle_answer(:'cmp_b_id', 0, 1) x) s));
select pg_temp.blocked('answering twice', format('select public.battle_answer(%L, 0, 1)', :'cmp_b_id'));
select public.battle_next(:'cmp_b_id');
reset role;
update private.battle_answers set served_at = now() - interval '15 seconds' where competition_id = :'cmp_b_id' and user_id = :cara and idx = 1;
set role authenticated;
select pg_temp.expect('a slower right answer gets a smaller bonus', (select (x ->> 'correct')::boolean and (x ->> 'points')::int between 112 and 130 from (select public.battle_answer(:'cmp_b_id', 1, 2) x) s));
select public.battle_next(:'cmp_b_id');
reset role;
update private.battle_answers set served_at = now() - interval '40 seconds' where competition_id = :'cmp_b_id' and user_id = :cara and idx = 2;
set role authenticated;
select pg_temp.expect('a late answer is wrong, however right', (select not (x ->> 'correct')::boolean and (x ->> 'points')::int = 0 and (x ->> 'done')::boolean from (select public.battle_answer(:'cmp_b_id', 2, 0) x) s));
select pg_temp.expect('the battle is done', (public.battle_next(:'cmp_b_id') ->> 'done')::boolean);
select pg_temp.expect('the battle score is the sum of its answers', (select points between 257 and 280 from public.competition_scores where competition_id = :'cmp_b_id' and user_id = :cara));
select set_config('request.jwt.claim.sub', :esha, false);
select pg_temp.blocked('a reader who has not joined asks for a question', format('select public.battle_next(%L)', :'cmp_b_id'));
select public.competition_join(:'cmp_b_id');
select pg_temp.expect('after joining, the first question is served', (public.battle_next(:'cmp_b_id') ->> 'idx') = '0');
select pg_temp.expect('a wrong answer earns nothing', (select not (x ->> 'correct')::boolean and (x ->> 'points')::int = 0 from (select public.battle_answer(:'cmp_b_id', 0, 3) x) s));
select pg_temp.expect('the view says how far a reader is', (select (public.competition_view(:'cmp_b_id') -> 'battle' ->> 'answered') = '1'));

-- Weekly leagues start on a Monday, India time, and last a week.
select set_config('request.jwt.claim.sub', :dev, false);
select public.competition_create('League', '', 'weekly_league', 'public', 'general', now(), null, null, null) as id \gset cmp_w_
select pg_temp.expect('a weekly league is a whole Monday-to-Monday week',
  (select extract(isodow from starts_at at time zone 'Asia/Kolkata') = 1 and (starts_at at time zone 'Asia/Kolkata')::time = '00:00' and ends_at = starts_at + interval '7 days' and ends_at > now()
     from public.competitions where id = :'cmp_w_id'));

-- At most five open competitions each.
select set_config('request.jwt.claim.sub', :guest, false);
select set_config('request.jwt.claims', '{"is_anonymous": true}', false);
select pg_temp.blocked('a guest makes a competition', $$select public.competition_create('Guest cup', '', 'individual', 'public', 'general', now(), now() + interval '2 days', null, null)$$);
select pg_temp.blocked('a guest lists competitions', $$select public.competition_list('browse')$$);
select pg_temp.blocked('a guest opens the inbox', 'select public.competition_inbox()');
select pg_temp.blocked('a guest joins', format('select public.competition_join(%L)', :'cmp_b_id'));
select pg_temp.blocked('a guest asks for a battle question', format('select public.battle_next(%L)', :'cmp_b_id'));
select pg_temp.expect('a guest sees no competitions', (select count(*) = 0 from public.competitions) and (select count(*) = 0 from public.competition_scores));
select set_config('request.jwt.claims', '', false);
select set_config('request.jwt.claim.sub', :esha, false);
select public.competition_create('Cup ' || n, '', 'marathon', 'public', 'general', now(), now() + interval '2 days', null, null) from generate_series(1, 5) n;
select pg_temp.blocked('a sixth open competition', $$select public.competition_create('One too many', '', 'marathon', 'public', 'general', now(), now() + interval '2 days', null, null)$$);

-- Visitors have no access at all.
set role anon;
select pg_temp.blocked('visitor calls ' || f, 'select public.' || f) from unnest(array[
  'competition_list(''browse'')', 'competition_inbox()', 'competition_people()', 'competition_view(gen_random_uuid())', 'competition_join(gen_random_uuid())',
  'battle_next(gen_random_uuid())', 'battle_answer(gen_random_uuid(),0,0)', 'competition_disqualify(gen_random_uuid(),gen_random_uuid())',
  'competition_create_battle(gen_random_uuid(),''abc'','''',''public'',''general'',now(),now()+interval ''2 days'',null,gen_random_uuid(),0,''[]'',''[]'')']) f;
select pg_temp.blocked('visitor reads ' || t, 'select * from public.' || t) from unnest(array[
  'competitions', 'competition_members', 'competition_scores', 'competition_events', 'competition_results', 'competition_flags', 'competition_invites', 'competition_teams']) t;
set role authenticated;
select set_config('request.jwt.claim.sub', :dev, false);
select pg_temp.blocked('a signed-in reader calls the server-only battle maker',
  format('select public.competition_create_battle(%L, ''abc'', '''', ''public'', ''general'', now(), now() + interval ''2 days'', null, %L, 0, ''[]'', ''[]'')', :dev, :'shelf_id'));
reset role;

-- Community search: genre filter, privacy, shelf books, paging, wildcards and guests.
reset role;
\set gus '''00000000-0000-0000-0000-0000000000d6'''
insert into auth.users values (:gus);
insert into public.profiles (id, display_name) values (:gus, 'Gus');
update public.groups set genre = 'fantasy' where id = :'club_id';
set role authenticated;
select set_config('request.jwt.claim.sub', :dev, false);
select public.create_group('Hidden den', 'secret', false, :'devbook_id', current_date + 30) as id \gset den_
reset role;
update public.groups set genre = 'fantasy' where id = :'den_id';
insert into public.books (owner_id, title, author, format, genre, chapter_count)
select null, 'Zed Tome ' || lpad(n::text, 2, '0'), 'Zed', 'txt', 'history', 1 from generate_series(1, 25) n;
set role authenticated;
select pg_temp.expect('a genre filter finds the public club', (select count(*) = 1 from jsonb_array_elements(public.community_search(null, 'fantasy', array['club'])->'items') i where i->>'id' = :'club_id'));
select pg_temp.expect('a member sees their private club by genre', (select count(*) = 1 from jsonb_array_elements(public.community_search(null, 'fantasy', array['club'])->'items') i where i->>'id' = :'den_id'));
select set_config('request.jwt.claim.sub', :gus, false);
select pg_temp.expect('an outsider does not see a private club by genre', (select count(*) = 0 from jsonb_array_elements(public.community_search(null, 'fantasy', array['club'])->'items') i where i->>'id' = :'den_id'));
select pg_temp.expect('nor by its name', (select count(*) = 0 from jsonb_array_elements(public.community_search('Hidden', null, array['club'])->'items')));
select pg_temp.expect('a club is not found under another genre', (select count(*) = 0 from jsonb_array_elements(public.community_search(null, 'romance', array['club'])->'items') i where i->>'id' = :'club_id'));
select pg_temp.expect('words match a public club by name', (select count(*) = 1 from jsonb_array_elements(public.community_search('shelf club', null, array['club'])->'items') i where i->>'id' = :'club_id'));
select pg_temp.expect('a private competition stays out of search', (select count(*) = 0 from jsonb_array_elements(public.community_search('Secret', null, array['competition'])->'items')));
select pg_temp.expect('a public competition is found by genre', (select count(*) >= 1 from jsonb_array_elements(public.community_search(null, 'general', array['competition'])->'items')));

-- A shelf book is found through its club, and only by members.
select set_config('request.jwt.claim.sub', :cara, false);
select public.add_group_book(:'club_id', :'other_id', true);
select pg_temp.expect('a member finds the club by a shelf book', (select count(*) = 1 from jsonb_array_elements(public.community_search('Cara other', null, array['club'])->'items') i where i->>'id' = :'club_id'));
select set_config('request.jwt.claim.sub', :gus, false);
select pg_temp.expect('a non-member does not', (select count(*) = 0 from jsonb_array_elements(public.community_search('Cara other', null, array['club'])->'items')));
select pg_temp.expect('and the shelf book is not a result on its own', (select count(*) = 0 from jsonb_array_elements(public.community_search('Cara other', null, array['book'])->'items')));

-- Paging and wildcards.
select pg_temp.expect('the first page is full and has a next', (select jsonb_array_length(r->'items') = 10 and (r->>'next')::int = 10 from (select public.community_search(null, 'history', array['book'], 0, 10) r) s));
select pg_temp.expect('the last page has the rest and no next', (select jsonb_array_length(r->'items') = 5 and r->'next' = 'null'::jsonb from (select public.community_search(null, 'history', array['book'], 20, 10) r) s));
select pg_temp.expect('pages do not overlap', (select count(distinct i->>'id') = 25 from (
  select jsonb_array_elements(public.community_search(null, 'history', array['book'], 0, 10)->'items') i union all
  select jsonb_array_elements(public.community_search(null, 'history', array['book'], 10, 10)->'items') union all
  select jsonb_array_elements(public.community_search(null, 'history', array['book'], 20, 10)->'items')) p));
select pg_temp.expect('the page size is capped', (select jsonb_array_length(public.community_search(null, 'history', array['book'], 0, 500)->'items') <= 30));
select pg_temp.expect('a percent sign is not a wildcard', (select count(*) = 0 from jsonb_array_elements(public.community_search('%', null, array['book'])->'items')));
select pg_temp.expect('an underscore is not a wildcard', (select count(*) = 0 from jsonb_array_elements(public.community_search('Zed_Tome', null, array['book'])->'items')));
select pg_temp.blocked('an unknown genre', $$select public.community_search(null, 'cooking')$$);
select pg_temp.blocked('an unknown kind', $$select public.community_search(null, null, array['user'])$$);
select pg_temp.blocked('a very long query', format('select public.community_search(%L)', repeat('a', 200)));

-- Guests and visitors.
select set_config('request.jwt.claim.sub', :guest, false);
select set_config('request.jwt.claims', '{"is_anonymous": true}', false);
select pg_temp.blocked('a guest searches', $$select public.community_search('Zed')$$);
select set_config('request.jwt.claims', '', false);
set role anon;
select pg_temp.blocked('a visitor searches', $$select public.community_search('Zed')$$);
reset role;
