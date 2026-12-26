\set ON_ERROR_STOP on
\set asha '''00000000-0000-0000-0000-00000000000a'''
\set bala '''00000000-0000-0000-0000-00000000000b'''
insert into auth.users values (:asha), (:bala);
insert into public.books (id, owner_id, title, format) values ('10000000-0000-0000-0000-000000000000', null, 'Ready book', 'txt');
insert into public.chapters values ('10000000-0000-0000-0000-000000000000', 0, 'One', array['Open to all.']);

create function pg_temp.expect(label text, ok boolean) returns void language plpgsql as
  $$ begin if ok is not true then raise exception 'FAILED: %', label; end if; raise notice 'ok: %', label; end $$;
create function pg_temp.blocked(label text, statement text) returns void language plpgsql as $$
begin
  begin execute statement;
  exception when others then raise notice 'ok: % (%)', label, sqlerrm; return; end;
  raise exception 'FAILED, was allowed: %', label;
end $$;

-- Asha saves a book.
set role authenticated;
select set_config('request.jwt.claim.sub', :asha, false);
select public.create_book(
  '{"title":"Private book","language":"ta","format":"epub","wordCount":4}',
  '[{"title":"முதல்","paragraphs":["வணக்கம் உலகம்","Second"],"styles":{"0":"heading"}},{"title":"Two","paragraphs":["Third"]}]') as id \gset book_
select set_config('test.book', :'book_id', false);
insert into public.annotations (book_id, kind, chapter_position, paragraph, note)
  values (:'book_id', 'note', 0, 0, 'secret');
insert into public.profiles (id, display_name) values (:asha, 'Asha');
select pg_temp.expect('owner reads her book in order',
  (select paragraphs = array['வணக்கம் உலகம்','Second'] from public.chapters where book_id = :'book_id' and position = 0));
select pg_temp.expect('owner sees her library entry', (select count(*) = 1 from public.library_entries));
select pg_temp.expect('owner sees the ready book too', (select count(*) = 2 from public.books));
select pg_temp.expect('paragraph styles are saved, and optional', (
  select array_agg(styles order by position) = array['{"0":"heading"}', '{}']::jsonb[] from public.chapters where book_id = current_setting('test.book')::uuid));
select pg_temp.blocked('a book needs chapters', $$select public.create_book('{"title":"x","language":"en","format":"txt"}','[]')$$);
select pg_temp.expect('a failed save leaves nothing behind', (select count(*) = 2 from public.books));

-- Bala tries to reach it.
select set_config('request.jwt.claim.sub', :bala, false);
select pg_temp.expect('other reader sees only the ready book', (select array_agg(title) = array['Ready book'] from public.books));
select pg_temp.expect('other reader sees no private chapters', (select count(*) = 1 from public.chapters));
select pg_temp.expect('other reader sees no notes', (select count(*) = 0 from public.annotations));
select pg_temp.expect('other reader sees no library entries', (select count(*) = 0 from public.library_entries));
select pg_temp.expect('other reader sees no profiles', (select count(*) = 0 from public.profiles));
select pg_temp.blocked('adding someone else''s book to a library',
  format('insert into public.library_entries (book_id) values (%L)', current_setting('test.book')));
select pg_temp.blocked('annotating someone else''s book',
  format('insert into public.annotations (book_id, kind, chapter_position, paragraph) values (%L, ''note'', 0, 0)', current_setting('test.book')));
select pg_temp.blocked('adding chapters to someone else''s book',
  format('insert into public.chapters values (%L, 9, ''x'', array[''x''])', current_setting('test.book')));
select pg_temp.blocked('adding chapters to a ready book',
  $$insert into public.chapters values ('10000000-0000-0000-0000-000000000000', 9, 'x', array['x'])$$);
select pg_temp.blocked('creating a ready book', $$insert into public.books (owner_id, title, format) values (null, 'x', 'txt')$$);
select pg_temp.blocked('creating a book for someone else',
  $$insert into public.books (owner_id, title, format) values ('00000000-0000-0000-0000-00000000000a', 'x', 'txt')$$);
update public.books set title = 'hacked';
delete from public.books;
delete from public.annotations;
select pg_temp.blocked('reading AI usage', 'select * from private.ai_usage');

-- The daily allowance runs out, for this reader only.
select pg_temp.expect('first use leaves 59', public.use_ai_allowance() = 59);
select count(public.use_ai_allowance()) as used from generate_series(1, 59) \gset
select pg_temp.expect('the 61st use is refused', public.use_ai_allowance() = -1);

-- Books per reader are capped.
do $$ begin for i in 1..40 loop insert into public.books (title, format) values ('b' || i, 'txt'); end loop; end $$;
select pg_temp.blocked('a 41st book', $$insert into public.books (title, format) values ('one too many', 'txt')$$);

select set_config('request.jwt.claim.sub', :asha, false);
select pg_temp.expect('the book survived', (select count(*) = 1 from public.books where title = 'Private book'));
select pg_temp.expect('the note survived', (select count(*) = 1 from public.annotations));
select pg_temp.expect('the ready book survived', (select count(*) = 1 from public.books where owner_id is null));
select pg_temp.blocked('giving a book away', $$update public.books set owner_id = '00000000-0000-0000-0000-00000000000b' where title = 'Private book'$$);
select pg_temp.expect('another reader''s allowance is separate', public.use_ai_allowance() = 59);

-- BookieBee: conversations and summaries stay private, and search respects both owner and chapter.
select id as private_book from public.books where title = 'Private book' \gset
insert into public.bee_messages (book_id, chapter_position, role, action, content) values (:'private_book', 0, 'reader', 'ask', 'secret question');
insert into public.chapter_summaries (book_id, chapter_position, language, level, content) values (:'private_book', 0, 'en', 'beginner', 'secret summary');
insert into public.books (title, format) values ('Search book', 'txt') returning id as search_book \gset
insert into public.chapters values
  (:'search_book', 0, 'One', array['The captain slept.', 'அவள் கேப்டனிடம் பேசினாள்.', 'Rain fell. The Captain found a lantern.']),
  (:'search_book', 1, 'Two', array['The captain opened the door.']);
select pg_temp.expect('search ranks the best passage first',
  (select paragraph = 2 from public.find_passages(:'search_book', array['captain', 'lantern'], 0) limit 1));
select pg_temp.expect('search stops at the reader''s chapter',
  (select bool_and(chapter_position = 0) and count(*) = 2 from public.find_passages(:'search_book', array['captain'], 0)));
select pg_temp.expect('search finds Tamil words with other endings',
  (select count(*) = 1 from public.find_passages(:'search_book', array['கேப்டன'], 0)));
select set_config('request.jwt.claim.sub', :bala, false);
select pg_temp.expect('another reader sees no conversations', (select count(*) = 0 from public.bee_messages));
select pg_temp.expect('another reader sees no summaries', (select count(*) = 0 from public.chapter_summaries));
select pg_temp.expect('another reader finds no passages', (select count(*) = 0 from public.find_passages(:'search_book', array['captain'], 9)));
select pg_temp.blocked('writing in someone else''s conversation',
  $$insert into public.bee_messages (user_id, book_id, chapter_position, role, action, content) select '00000000-0000-0000-0000-00000000000a', id, 0, 'bee', 'ask', 'x' from public.books where owner_id is null limit 1$$);

-- Talks: private, and the voice allowance can't be bypassed.
select set_config('request.jwt.claim.sub', :asha, false);
insert into public.chapter_guides (book_id, chapter_position, language, level, question, notes) values (:'private_book', 0, 'en', 'beginner', 'Why?', 'secret notes');
insert into public.talks (book_id, chapter_position, language) values (:'private_book', 0, 'en') returning id as talk \gset
select set_config('test.talk', :'talk', false);
insert into public.talk_lines (talk_id, position, role, content) values (:'talk', 0, 'bee', 'Hello');
insert into public.talk_lines (talk_id, position, role, content) values (:'talk', 0, 'bee', 'Hello there') on conflict (talk_id, position) do update set content = excluded.content;
select pg_temp.expect('a line can be completed', (select content = 'Hello there' from public.talk_lines));
select pg_temp.blocked('marking voice as unused', 'update public.talks set voice_at = null');
select pg_temp.blocked('starting a talk for someone else',
  $$insert into public.talks (user_id, book_id, chapter_position, language) select '00000000-0000-0000-0000-00000000000b', id, 0, 'en' from public.books limit 1$$);
select pg_temp.blocked('reading voice usage', 'select * from private.voice_usage');

select set_config('request.jwt.claim.sub', :bala, false);
select pg_temp.expect('another reader sees no talks', (select count(*) = 0 from public.talks));
select pg_temp.expect('another reader sees no lines', (select count(*) = 0 from public.talk_lines));
select pg_temp.expect('another reader sees no guides', (select count(*) = 0 from public.chapter_guides));
select pg_temp.expect('another reader can''t use the talk for voice', public.claim_voice_call(:'talk') = 'missing');
select pg_temp.blocked('adding a line to someone else''s talk',
  format('insert into public.talk_lines values (%L, 5, ''reader'', ''x'')', current_setting('test.talk')));
update public.talk_lines set content = 'hacked';
delete from public.talks;

select set_config('request.jwt.claim.sub', :asha, false);
select pg_temp.expect('the talk survived', (select content = 'Hello there' from public.talk_lines));
select pg_temp.expect('voice starts once', public.claim_voice_call(:'talk') = 'ok');
select pg_temp.expect('the same talk can''t call twice', public.claim_voice_call(:'talk') = 'used');
delete from public.talks;
select pg_temp.expect('deleting a talk deletes its lines', (select count(*) = 0 from public.talk_lines));
insert into public.talks (book_id, chapter_position, language) select :'private_book', 0, 'en' from generate_series(1, 4);
create temp table claims as select public.claim_voice_call(id) as result from public.talks;
select pg_temp.expect('three voice calls a day, even after deleting talks',
  (select count(*) filter (where result = 'ok') = 2 and count(*) filter (where result = 'reader_limit') = 2 from claims));

-- Cards: kept only by their reader, linked only to their own, and safe when the book goes.
select id as card_talk from public.talks order by id limit 1 \gset
select id as other_talk from public.talks order by id offset 1 limit 1 \gset
select set_config('test.card_talk', :'card_talk', false), set_config('test.other_talk', :'other_talk', false);
insert into public.card_drafts (talk_id, content) values (:'card_talk', '{"name":"secret draft"}');
select public.keep_card(:'card_talk', '{"name":" First ","idea":"An idea"}', 1) as first_card \gset
select set_config('test.first_card', :'first_card', false);
select pg_temp.expect('a card copies its passage from the book',
  (select name = 'First' and source_quote = 'Second' and book_title = 'Private book' and my_example = '' from public.cards));
select pg_temp.expect('keeping a card clears its draft', (select count(*) = 0 from public.card_drafts));
select pg_temp.expect('keeping a card settles its talk', (select card_settled_at is not null from public.talks where id = :'card_talk'));
select pg_temp.blocked('a second card from one talk', format('select public.keep_card(%L, ''{"name":"x","idea":"y"}'')', current_setting('test.card_talk')));
select pg_temp.blocked('a card without an idea', format('select public.keep_card(%L, ''{"name":"x"}'')', current_setting('test.other_talk')));
select public.keep_card(:'other_talk', '{"name":"Second","idea":"Another"}', 99, jsonb_build_array(jsonb_build_object('id', :'first_card', 'reason', 'Alike'))) as second_card \gset
select pg_temp.expect('a passage that does not exist is left out', (select source_paragraph is null and source_quote = '' from public.cards where id = :'second_card'));
select pg_temp.expect('cards link', (select linked_id = :'first_card' from public.card_links));
select pg_temp.blocked('changing where a card came from', $$update public.cards set book_title = 'x'$$);

select set_config('request.jwt.claim.sub', :bala, false);
insert into public.talks (book_id, chapter_position, language) values ('10000000-0000-0000-0000-000000000000', 0, 'en') returning id as bala_talk \gset
select set_config('test.bala_talk', :'bala_talk', false);
select pg_temp.expect('another reader sees no cards, links or drafts',
  (select count(*) = 0 from public.cards) and (select count(*) = 0 from public.card_links) and (select count(*) = 0 from public.card_drafts));
update public.talks set card_settled_at = null;
select pg_temp.expect('settling only reaches the reader''s own talks', (select count(*) = 1 from public.talks));
select pg_temp.blocked('keeping a card from someone else''s talk', format('select public.keep_card(%L, ''{"name":"x","idea":"y"}'')', current_setting('test.card_talk')));
select pg_temp.blocked('linking to someone else''s card', format('select public.keep_card(%L, ''{"name":"x","idea":"y"}'', null, ''[{"id":"%s"}]'')', current_setting('test.bala_talk'), current_setting('test.first_card')));
select pg_temp.expect('a refused link leaves no card behind', (select count(*) = 0 from public.cards));
update public.cards set name = 'hacked';
delete from public.cards;
delete from public.talks;

select set_config('request.jwt.claim.sub', :asha, false);
select pg_temp.expect('the cards survived', (select count(*) = 2 and bool_and(name <> 'hacked') from public.cards));
begin;
delete from public.books where title = 'Private book';
select pg_temp.expect('cards stay when their book is removed', (select count(*) = 2 and bool_and(book_id is null and talk_id is null) from public.cards));
rollback;

-- Pages: limited for each reader and for everyone, and a job belongs to whoever started it.
select set_config('request.jwt.claim.sub', :asha, false);
select pg_temp.expect('a reader starts with 40 pages', public.pages_left() = 40);
select public.claim_pages(10) as page_job \gset
select set_config('test.page_job', :'page_job', false);
select pg_temp.expect('pages are counted', public.pages_left() = 30);
update public.page_jobs set sarvam_job = 'job-1' where id = :'page_job';
update public.page_jobs set sarvam_job = 'job-2';
select pg_temp.expect('a job is named once', (select sarvam_job = 'job-1' from public.page_jobs));
select pg_temp.blocked('changing the page count', 'update public.page_jobs set pages = 1');
select pg_temp.blocked('deleting a page job', 'delete from public.page_jobs');
select pg_temp.blocked('making a page job by hand', $$insert into public.page_jobs (user_id, day, pages) values (auth.uid(), current_date, 1)$$);
select pg_temp.blocked('eleven pages at once', 'select public.claim_pages(11)');
select pg_temp.blocked('reading the limits', 'select * from private.daily_limits');
select public.claim_pages(10), public.claim_pages(10), public.claim_pages(5);
select pg_temp.expect('too few pages left', public.claim_pages(6) is null and public.claim_pages(5) is not null and public.claim_pages(1) is null);
select set_config('request.jwt.claim.sub', :bala, false);
select pg_temp.expect('another reader sees no page jobs, and has their own pages', (select count(*) = 0 from public.page_jobs) and public.pages_left() = 40);
select public.claim_pages(1) as bala_job \gset
select pg_temp.blocked('naming someone else''s Sarvam job as your own', $$update public.page_jobs set sarvam_job = 'job-1'$$);

-- Pages added later go at the end of the reader's own book.
delete from public.books where owner_id = :bala;
select public.create_book('{"title":"Photos","language":"en","format":"photo","wordCount":1}', '[{"title":"One","paragraphs":["Hello"]}]') as photos \gset
select pg_temp.expect('new chapters go last', public.add_chapters(:'photos', '[{"title":"Two","paragraphs":["Two more words here","And three"],"styles":{"0":"heading"}}]') = 1);
select pg_temp.expect('the book knows its new size', (select chapter_count = 2 and word_count = 7 from public.books where id = :'photos'));
select pg_temp.blocked('adding to a ready book', $$select public.add_chapters('10000000-0000-0000-0000-000000000000', '[{"title":"x","paragraphs":["x"]}]')$$);
select set_config('test.photos', :'photos', false);
select set_config('request.jwt.claim.sub', :asha, false);
select pg_temp.blocked('adding to someone else''s book', format('select public.add_chapters(%L, ''[{"title":"x","paragraphs":["x"]}]'')', current_setting('test.photos')));

-- Podcasts: counted, checked, voiced a few times at most, and heard only by their reader.
\set script '\'[{"host":"bee","text":"Hello"},{"host":"friend","text":"Hi"}]\''
select pg_temp.expect('a reader starts with 2 episodes', public.podcasts_left() = 2);
select public.create_podcast(:'book_id', 0, 'en', :script) as episode \gset
select pg_temp.expect('making the same episode again is free', public.create_podcast(:'book_id', 0, 'en', :script) = :'episode' and public.podcasts_left() = 1);
select pg_temp.blocked('an episode past the reader''s chapter', format('select public.create_podcast(%L, 1, ''en'', ''[{"host":"bee","text":"x"},{"host":"bee","text":"x"}]'')', current_setting('test.book')));
select pg_temp.blocked('an episode with an unknown host', format('select public.create_podcast(%L, 0, ''ta'', ''[{"host":"x","text":"x"},{"host":"bee","text":"x"}]'')', current_setting('test.book')));
select pg_temp.blocked('a very long episode', format('select public.create_podcast(%L, 0, ''ta'', (select jsonb_agg(jsonb_build_object(''host'', ''bee'', ''text'', repeat(''x'', 590))) from generate_series(1, 9)))', current_setting('test.book')));
select pg_temp.expect('a second episode works', public.create_podcast(:'book_id', 0, 'ta', :script) is not null);
select pg_temp.expect('then none are left', public.podcasts_left() = 0);
select set_config('test.episode', :'episode', false);
select pg_temp.expect('a turn can be voiced three times', public.claim_podcast_turn(:'episode', 1) and public.claim_podcast_turn(:'episode', 1) and public.claim_podcast_turn(:'episode', 1));
select pg_temp.expect('but not four, and not a turn that isn''t there', not public.claim_podcast_turn(:'episode', 1) and not public.claim_podcast_turn(:'episode', 2));
insert into storage.objects (bucket_id, name) values ('podcasts', :asha || '/' || :'episode' || '/0.mp3');
select pg_temp.blocked('saving a file that isn''t a turn', format('insert into storage.objects (bucket_id, name) values (''podcasts'', %L)', auth.uid() || '/other/0.mp3'));
select pg_temp.blocked('changing a script', $$update public.podcasts set lines = '[]'$$);
select pg_temp.blocked('deleting an episode to get another', 'delete from public.podcasts');
select set_config('request.jwt.claim.sub', :bala, false);
select pg_temp.expect('another reader finds no episodes or audio', (select count(*) = 0 from public.podcasts) and (select count(*) = 0 from storage.objects));
select pg_temp.expect('another reader can''t voice it', not public.claim_podcast_turn(:'episode', 0));
select pg_temp.blocked('saving audio in someone else''s folder', format('insert into storage.objects (bucket_id, name) values (''podcasts'', ''00000000-0000-0000-0000-00000000000a/%s/1.mp3'')', current_setting('test.episode')));
select pg_temp.blocked('an episode for a book they don''t have', format('select public.create_podcast(%L, 0, ''en'', ''[{"host":"bee","text":"x"},{"host":"bee","text":"x"}]'')', current_setting('test.book')));
delete from storage.objects;
select set_config('request.jwt.claim.sub', :asha, false);
select pg_temp.expect('the audio survived', (select count(*) = 1 from storage.objects));

-- Avatars and favourite genres.
update public.profiles set avatar = '{"eyes": "happy"}', favourite_genres = '{fantasy,poetry-drama}' where id = auth.uid();
select pg_temp.expect('a reader saves their avatar and genres', (select avatar ->> 'eyes' = 'happy' and cardinality(favourite_genres) = 2 from public.profiles where id = auth.uid()));
select pg_temp.blocked('an unknown genre', $$update public.profiles set favourite_genres = '{nonsense}'$$);
select pg_temp.blocked('an avatar that is not a set of choices', $$update public.profiles set avatar = '"text"'$$);
select pg_temp.blocked('an oversized avatar', $$update public.profiles set avatar = jsonb_build_object('eyes', repeat('x', 900))$$);
select set_config('request.jwt.claim.sub', :bala, false);
select pg_temp.expect('another reader does not see them', (select count(*) = 0 from public.profiles where avatar is not null));
select set_config('request.jwt.claim.sub', :asha, false);

-- Lives, the lock and XP: read by their reader only, and changed only by the database's own functions.
select pg_temp.expect('a new reader has 3 lives, no lock and no XP',
  (select lives_left = 3 and not is_locked and seconds_left = 0 and locked_book is null and total_xp = 0 from public.read_play_state()));
select pg_temp.blocked('reading lives directly', 'select * from private.play_state');
select pg_temp.blocked('reading the XP ledger', 'select * from private.xp_ledger');
select pg_temp.blocked('reading game usage', 'select * from private.game_usage');
select pg_temp.blocked('taking a life by hand', $$select private.lose_life(auth.uid(), null, 0)$$);
select pg_temp.blocked('giving a life by hand', 'select private.restore_life(auth.uid())');
select pg_temp.blocked('giving oneself XP', $$select private.add_xp(auth.uid(), 'game', 500)$$);
select pg_temp.blocked('claiming a game reward by hand', 'select private.reward_game(auth.uid(), 5)');
reset role;
select set_config('request.jwt.claim.sub', :asha, false);
select private.lose_life(:asha, :'book_id', 0), private.lose_life(:asha, :'book_id', 0);
select pg_temp.expect('two lost lives leave one, and no lock', (select lives = 1 and locked_until is null from private.play_state where user_id = :asha));
select private.lose_life(:asha, :'book_id', 0);
select pg_temp.expect('losing the last life starts a 30-minute lock on that chapter', (
  select lives = 0 and locked_book = :'book_id' and locked_chapter = 0 and locked_until between now() + interval '29 minutes 59 seconds' and now() + interval '30 minutes 1 second'
  from private.play_state where user_id = :asha));
select private.lose_life(:asha, :'book_id', 1);
select pg_temp.expect('a lock can''t be started again, or moved to another chapter', (
  select lives = 0 and locked_chapter = 0 and locked_until <= now() + interval '30 minutes 1 second' from private.play_state where user_id = :asha));
select pg_temp.expect('the lock shows the time left, not a clock',
  (select is_locked and lives_left = 0 and seconds_left between 1790 and 1800 and locked_book = :'book_id' from private.read_play_state()));
select private.restore_life(:asha) as won \gset
select pg_temp.expect('a won life lifts the lock', :'won' and (select lives = 1 and locked_until is null and locked_book is null from private.play_state where user_id = :asha));
select private.restore_life(:asha) as second, private.restore_life(:asha) as third, private.restore_life(:asha) as fourth \gset
select pg_temp.expect('lives never go above 3', :'second' and :'third' and not :'fourth' and (select lives = 3 from private.play_state where user_id = :asha));
select private.lose_life(:asha, :'book_id', 1), private.lose_life(:asha, :'book_id', 1), private.lose_life(:asha, :'book_id', 1);
update private.play_state set locked_until = now() - interval '1 second' where user_id = :asha;
select pg_temp.expect('when the lock ends the lives are back to 3',
  (select lives_left = 3 and not is_locked and locked_book is null from private.read_play_state()));
select pg_temp.blocked('a lock with lives left', $$update private.play_state set locked_until = now() where lives = 3$$);
select pg_temp.blocked('a fourth life', $$update private.play_state set lives = 4$$);
select pg_temp.blocked('XP of nothing is not an award', $$insert into private.xp_ledger (user_id, source, amount) values (auth.uid(), 'game', 0)$$);
select pg_temp.blocked('XP from an unknown source', $$insert into private.xp_ledger (user_id, source, amount) values (auth.uid(), 'gift', 5)$$);
select private.add_xp(:asha, 'quiz', 40), private.add_xp(:asha, 'quiz', 0);
select pg_temp.expect('XP adds up, and an award of nothing leaves no row', (select total_xp = 40 from private.read_play_state()) and (select count(*) = 1 from private.xp_ledger));
-- A game gives a life if one is missing, and a little XP, six times a day at most.
select private.lose_life(:asha, :'book_id', 0), private.lose_life(:asha, :'book_id', 0), private.lose_life(:asha, :'book_id', 0);
select private.reward_game(:asha, 5) as game \gset
select pg_temp.expect('a game won while locked gives a life and XP',
  (:'game'::jsonb ->> 'life')::boolean and (:'game'::jsonb ->> 'xp')::integer = 5 and not (:'game'::jsonb ->> 'capped')::boolean
  and (select lives = 1 and locked_until is null from private.play_state where user_id = :asha));
select private.reward_game(:asha, 5), private.reward_game(:asha, 5);
select private.reward_game(:asha, 5) as game \gset
select pg_temp.expect('a game with all lives full still gives XP, but no life',
  not (:'game'::jsonb ->> 'life')::boolean and (:'game'::jsonb ->> 'xp')::integer = 5 and (select lives = 3 from private.play_state where user_id = :asha));
select private.reward_game(:asha, 5), private.reward_game(:asha, 5);
select private.reward_game(:asha, 5) as game \gset
select pg_temp.expect('the seventh game today gives nothing', (:'game'::jsonb ->> 'capped')::boolean and (:'game'::jsonb ->> 'xp')::integer = 0);
select pg_temp.expect('game XP is counted once for each game', (select total_xp = 40 + 5 * 6 from private.read_play_state()));
select set_config('request.jwt.claim.sub', :bala, false);
select pg_temp.expect('another reader has their own lives, lock and XP',
  (select lives_left = 3 and not is_locked and total_xp = 0 from private.read_play_state()));
select private.reward_game(:bala, 5) as game \gset
select pg_temp.expect('another reader still has their own games today', not (:'game'::jsonb ->> 'capped')::boolean);
update private.daily_limits set everyone = 7 where name = 'game';
select private.reward_game(:bala, 5) as game \gset
select pg_temp.expect('the shared game cap stops everyone', (:'game'::jsonb ->> 'capped')::boolean);
update private.daily_limits set everyone = 200 where name = 'game';
select set_config('request.jwt.claim.sub', :asha, false);
set role authenticated;
select pg_temp.expect('a reader still sees only their own state', (select total_xp = 40 + 5 * 6 and lives_left = 3 from public.read_play_state()));

-- Chapter quizzes: readers see their questions and progress, and nothing that grades them.
\set items '[{"type":"what_happened","prompt":"One?","options":["a","b","c"]},{"type":"true_false","prompt":"Two?","options":["True","False"]},{"type":"who_said","prompt":"Three?","options":["a","b","c","d"],"quote":"Open"}]'
select pg_temp.blocked('a reader saving a quiz', format($$select public.quiz_save(auth.uid(), %L, 0, 'en', %L, '[0,1,2]')$$, :'book_id', :'items'));
select pg_temp.blocked('a reader reading an answer key', $$select public.quiz_key(auth.uid(), gen_random_uuid())$$);
select pg_temp.blocked('a reader recording a result', $$select public.quiz_record(auth.uid(), gen_random_uuid(), 5, 5, false, 50)$$);
select pg_temp.blocked('a reader skipping by hand', format($$select public.quiz_skip(auth.uid(), %L, 0, 3)$$, :'book_id'));
select pg_temp.blocked('reading answer keys', 'select * from private.quiz_keys');
select pg_temp.blocked('writing a quiz directly', format($$insert into public.quizzes (user_id, book_id, chapter_position, language, questions) values (auth.uid(), %L, 0, 'en', %L)$$, :'book_id', :'items'));
select pg_temp.blocked('writing progress directly', format($$insert into public.quiz_progress (user_id, book_id, chapter_position, best_xp) values (auth.uid(), %L, 0, 500)$$, :'book_id'));
reset role;
select public.quiz_save(:asha, :'book_id', 0, 'en', :'items', '[0,1,2]') as quiz \gset
select pg_temp.expect('a quiz is saved once for each reader, chapter and language', public.quiz_save(:asha, :'book_id', 0, 'en', :'items', '[2,2,2]') = :'quiz'::uuid);
select pg_temp.blocked('a chapter the reader has not reached', format($$select public.quiz_save(%L, %L, 1, 'en', %L, '[0,1,2]')$$, :asha, :'book_id', :'items'));
select pg_temp.blocked('a book that is not in the reader''s library', format($$select public.quiz_save(%L, %L, 0, 'en', %L, '[0,1,2]')$$, :bala, :'book_id', :'items'));
select pg_temp.blocked('a quiz with too few questions', format($$select public.quiz_save(%L, %L, 0, 'ta', '[{}]', '[0]')$$, :asha, :'book_id'));
select pg_temp.blocked('a key that does not fit the questions', format($$select public.quiz_save(%L, %L, 0, 'ta', %L, '[0,1]')$$, :asha, :'book_id', :'items'));
select pg_temp.blocked('a key with an option that does not exist', format($$select public.quiz_save(%L, %L, 0, 'ta', %L, '[0,1,7]')$$, :asha, :'book_id', :'items'));
select pg_temp.expect('the key is held for the quiz''s own reader', public.quiz_key(:asha, :'quiz'::uuid) ->> 'answers' = '[0, 1, 2]');
select pg_temp.blocked('another reader''s key', format($$select public.quiz_key(%L, %L)$$, :bala, :'quiz'));
set role service_role;
select pg_temp.expect('the server can save, grade, record and skip', public.quiz_key(:asha, :'quiz'::uuid) is not null and public.quiz_skip(:asha, :'book_id', 0, 3) = 2);
reset role;
delete from public.quiz_progress where user_id = :asha;
set role authenticated;
select set_config('request.jwt.claim.sub', :asha, false);
select pg_temp.expect('the reader sees the questions, with no answers in them', (select count(*) = 1 and bool_and(not questions::text ~ '"answer') from public.quizzes));
select set_config('request.jwt.claim.sub', :bala, false);
select pg_temp.expect('another reader sees no quizzes', (select count(*) = 0 from public.quizzes));
select set_config('request.jwt.claim.sub', :asha, false);
reset role;
select public.quiz_record(:asha, :'quiz'::uuid, 2, 5 - 2, true, 10) ->> 'xp' as won \gset
select pg_temp.expect('a low first attempt costs a life and earns reduced XP', :'won' = '10' and (select lives = 2 from private.play_state where user_id = :asha));
select public.quiz_record(:asha, :'quiz'::uuid, 3, 3, false, 30) ->> 'xp' as won \gset
select pg_temp.expect('a retake earns only what it adds, and no life comes back', :'won' = '20' and (select lives = 2 from private.play_state where user_id = :asha));
select public.quiz_record(:asha, :'quiz'::uuid, 0, 3, true, 0) ->> 'xp' as won \gset
select pg_temp.expect('a worse retake earns nothing and costs nothing', :'won' = '0' and (select lives = 2 and best_xp = 30 and best_correct = 3 and attempts = 3 from private.play_state s, public.quiz_progress p where s.user_id = :asha and p.user_id = :asha));
select pg_temp.expect('quiz XP is in the ledger once', (select sum(amount) = 40 + 30 from private.xp_ledger where user_id = :asha and source = 'quiz'));
select pg_temp.blocked('a score that does not fit the quiz', format($$select public.quiz_record(%L, %L, 5, 3, false, 50)$$, :asha, :'quiz'));
select pg_temp.blocked('XP that no quiz can earn', format($$select public.quiz_record(%L, %L, 3, 3, false, 5000)$$, :asha, :'quiz'));
select pg_temp.blocked('a result for another reader''s quiz', format($$select public.quiz_record(%L, %L, 3, 3, false, 30)$$, :bala, :'quiz'));
select private.lose_life(:asha, :'book_id', 0), private.lose_life(:asha, :'book_id', 0);
select pg_temp.blocked('a quiz while locked', format($$select public.quiz_record(%L, %L, 3, 3, false, 30)$$, :asha, :'quiz'));
select private.restore_life(:asha), private.restore_life(:asha), private.restore_life(:asha);
update public.library_entries set furthest_chapter = 1 where user_id = :asha;
select pg_temp.blocked('a skip with none allowed', format($$select public.quiz_skip(%L, %L, 1, 0)$$, :asha, :'book_id'));
select pg_temp.expect('a skip uses one of the skips', public.quiz_skip(:asha, :'book_id', 1, 3) = 2);
select pg_temp.expect('skipping the same chapter again uses no more', public.quiz_skip(:asha, :'book_id', 1, 3) = 2);
select pg_temp.expect('a chapter that was tried does not use a skip', public.quiz_skip(:asha, :'book_id', 0, 3) = 2);
select pg_temp.expect('skips are counted for each book', (select count(*) = 1 from public.quiz_progress where user_id = :asha and skipped_at is not null));
update public.library_entries set furthest_chapter = 0 where user_id = :asha;
reset role; set role authenticated;
select set_config('request.jwt.claim.sub', :asha, false);
select pg_temp.expect('the reader sees their own progress', (select count(*) = 2 and sum(attempts) = 3 from public.quiz_progress));
select set_config('request.jwt.claim.sub', :bala, false);
select pg_temp.expect('another reader sees none of it', (select count(*) = 0 from public.quiz_progress));
select set_config('request.jwt.claim.sub', :asha, false);

-- Mini-games: the solution stays on the server, and a reader can't start, check or finish a game by hand.
select pg_temp.blocked('reading game sessions', 'select * from private.game_sessions');
select pg_temp.blocked('starting a game as a reader', format($$select public.game_start(%L, 'ladder', '{}')$$, :asha));
select pg_temp.blocked('reading a game key as a reader', format($$select public.game_key(%L, gen_random_uuid())$$, :asha));
select pg_temp.blocked('finishing a game as a reader', format($$select public.game_finish(%L, gen_random_uuid(), 0, 5)$$, :asha));
reset role; set role service_role;
select public.game_start(:bala, 'ladder', '{"start":"cold","end":"warm"}') as game \gset
select pg_temp.expect('the server keeps the solution', public.game_key(:bala, :'game'::uuid) -> 'solution' ->> 'end' = 'warm');
select pg_temp.blocked('another reader''s game', format($$select public.game_key(%L, %L)$$, :asha, :'game'));
select pg_temp.blocked('a game that does not exist', format($$select public.game_start(%L, 'chess', '{}')$$, :bala));
select pg_temp.blocked('a game won at once', format($$select public.game_finish(%L, %L, 5, 5)$$, :bala, :'game'));
reset role;
update private.game_sessions set created_at = now() - interval '1 minute' where id = :'game';
set role service_role;
select pg_temp.blocked('XP that no game can give', format($$select public.game_finish(%L, %L, 5, 500)$$, :bala, :'game'));
select public.game_finish(:bala, :'game'::uuid, 5, 5) as done \gset
select pg_temp.expect('a won game is rewarded', (:'done'::jsonb ->> 'xp')::integer = 5);
select pg_temp.blocked('finishing the same game twice', format($$select public.game_finish(%L, %L, 5, 5)$$, :bala, :'game'));
select pg_temp.blocked('checking a game that is over', format($$select public.game_key(%L, %L)$$, :bala, :'game'));
reset role;
select pg_temp.expect('the reward is added to the ledger (the reader had one game award already)', (select count(*) = 2 from private.xp_ledger where user_id = :bala and source = 'game'));
insert into private.game_sessions (user_id, game, solution) select :bala, 'ladder', '{}' from generate_series(1, 30);
set role service_role;
select pg_temp.blocked('too many games in an hour', format($$select public.game_start(%L, 'ladder', '{}')$$, :bala));
reset role;
delete from private.game_sessions where user_id = :bala;
delete from private.xp_ledger where user_id = :bala and source = 'game';
delete from private.game_usage where user_id = :bala;
set role authenticated;
select set_config('request.jwt.claim.sub', :asha, false);

-- Signed-out visitors reach nothing.
reset role; set role anon;
select set_config('request.jwt.claim.sub', '', false);
select pg_temp.blocked('visitor reads ' || t, 'select * from public.' || t)
  from unnest(array['books','chapters','library_entries','annotations','profiles','bee_messages','chapter_summaries','chapter_guides','talks','talk_lines','card_drafts','cards','card_links','page_jobs','podcasts']) t;
select pg_temp.blocked('visitor uses AI', 'select public.use_ai_allowance()');
select pg_temp.blocked('visitor makes a podcast', $$select public.create_podcast(gen_random_uuid(), 0, 'en', '[]')$$);
select pg_temp.expect('visitor hears nothing', (select count(*) = 0 from storage.objects));
select pg_temp.blocked('visitor claims pages', 'select public.claim_pages(1)');
select pg_temp.blocked('visitor adds chapters', $$select public.add_chapters(gen_random_uuid(), '[]')$$);
select pg_temp.blocked('visitor starts a voice call', 'select public.claim_voice_call(gen_random_uuid())');
select pg_temp.blocked('visitor keeps a card', $$select public.keep_card(gen_random_uuid(), '{}')$$);
select pg_temp.blocked('visitor creates a book', $$select public.create_book('{}','[]')$$);
select pg_temp.blocked('visitor reads lives', 'select * from public.read_play_state()');
reset role;

-- The shared cap stops everyone.
update private.ai_usage set uses = 3000 where user_id = :bala;
set role authenticated;
select set_config('request.jwt.claim.sub', :asha, false);
select pg_temp.expect('the shared cap applies', public.use_ai_allowance() = -1);
reset role;
update private.voice_usage set calls = 0 where user_id = :asha;
insert into private.voice_usage values (:bala, (now() at time zone 'Asia/Kolkata')::date, 6);
set role authenticated;
select pg_temp.expect('the shared voice cap applies',
  (select public.claim_voice_call(id) = 'shared_limit' from public.talks where voice_at is null limit 1));
reset role;
update private.daily_limits set everyone = 41 where name = 'pages';
set role authenticated;
select set_config('request.jwt.claim.sub', :bala, false);
select pg_temp.expect('the shared page cap applies, and changes at once', public.pages_left() = 0);
