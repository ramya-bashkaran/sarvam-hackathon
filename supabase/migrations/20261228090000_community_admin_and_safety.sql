-- Community, part 3: group admins can moderate (not only the owner), shelf books reach new members,
-- chat spoilers and polls are checked in Postgres, and community AI use is counted against daily limits.

-- 1. Ledger is insert-only, and only the server grants rewards -------------------------

revoke execute on function private.community_grant(uuid, text, text, integer, integer) from public, anon, authenticated;
revoke update, delete, truncate on public.community_ledger from service_role;

-- 2. Daily limits for community AI ------------------------------------------------------

create or replace function private.claim_community_ai(what text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_full_reader() then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if what not in ('community_ai_moderate', 'community_ai_helper', 'community_ai_mystery', 'community_ai_search') then
    raise exception 'unknown_limit' using errcode = '22023';
  end if;
  return private.spend(what, 1);
end;
$$;
create or replace function public.claim_community_ai(what text) returns boolean
language sql security invoker set search_path = '' as $$ select private.claim_community_ai(what); $$;
revoke execute on function private.claim_community_ai(text) from public, anon;
revoke execute on function public.claim_community_ai(text) from public, anon;
grant execute on function private.claim_community_ai(text), public.claim_community_ai(text) to authenticated;

-- 3. Group admins: summary, home page, post moderation ----------------------------------

create or replace function private.group_summary(g public.groups) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', g.id, 'name', g.name, 'about', g.about, 'isPublic', g.is_public, 'bookId', g.book_id, 'title', g.title, 'author', g.author, 'genre', g.genre,
    'chapterCount', g.chapter_count, 'startsOn', g.starts_on, 'targetDate', g.target_date,
    'members', (select count(*) from public.group_members m where m.group_id = g.id and m.removed_at is null),
    'isMember', private.is_member(g.id), 'isOwner', g.owner_id = (select auth.uid()), 'isAdmin', private.is_group_admin(g.id),
    'myBookId', (select m.book_id from public.group_members m where m.group_id = g.id and m.user_id = (select auth.uid()) and m.removed_at is null),
    'reach', private.member_reach(g.id, (select auth.uid())));
$$;

create or replace function private.group_home(this_group uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.group_summary(g) || case when not private.is_member(g.id) then '{}' else jsonb_build_object(
    'inviteCode', g.invite_code,
    'people', (select coalesce(jsonb_agg(jsonb_build_object('id', m.user_id, 'name', coalesce(p.display_name, 'Reader'), 'avatar', p.avatar, 'reach', private.member_reach(g.id, m.user_id),
        'isMe', m.user_id = (select auth.uid()), 'isOwner', m.user_id = g.owner_id, 'isAdmin', m.role = 'admin' or m.user_id = g.owner_id,
        'canFollow', coalesce(p.can_be_followed, false),
        'following', exists (select 1 from public.follows f where f.follower_id = (select auth.uid()) and f.followed_id = m.user_id)) order by private.member_reach(g.id, m.user_id) desc, m.joined_at), '[]')
      from public.group_members m left join public.profiles p on p.id = m.user_id where m.group_id = g.id and m.removed_at is null),
    'posts', (select coalesce(jsonb_object_agg(c.chapter_position, c.n), '{}') from (select t.chapter_position, count(*) n from public.group_posts t where t.group_id = g.id group by 1) c),
    'reported', case when private.is_group_admin(g.id) then (
      select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'chapter', t.chapter_position, 'body', t.body, 'name', coalesce(p.display_name, 'Reader'), 'reports', r.n) order by r.n desc), '[]')
      from public.group_posts t left join public.profiles p on p.id = t.user_id
      join lateral (select count(*) n from private.post_reports x where x.post_id = t.id) r on r.n > 0 where t.group_id = g.id) else '[]' end) end
  from public.groups g
  where g.id = this_group and (private.is_member(g.id) or (g.is_public and (select auth.uid()) is not null
    and not exists (select 1 from public.group_members m where m.group_id = g.id and m.user_id = (select auth.uid()))));
$$;

-- Admins see reported posts too, once they get there.
create or replace function private.can_see_post(post public.group_posts) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_member(post.group_id) and (
    post.user_id = (select auth.uid())
    or (post.chapter_position <= private.member_reach(post.group_id, (select auth.uid()))
      and not exists (select 1 from private.post_reports r where r.post_id = post.id and r.user_id = (select auth.uid()))
      and ((select count(*) from private.post_reports r where r.post_id = post.id) < 3
        or private.is_group_admin(post.group_id)))
  );
$$;

-- The writer or any admin of the group.
create or replace function private.remove_post(post bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.group_posts t
  where t.id = post and private.is_member(t.group_id) and ((select auth.uid()) = t.user_id or private.is_group_admin(t.group_id));
  if not found then
    raise exception 'post_not_found' using errcode = 'P0002';
  end if;
end;
$$;

-- An admin keeps a post that was reported.
create or replace function private.clear_reports(post bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.group_posts t where t.id = post and private.is_group_admin(t.group_id)) then
    raise exception 'post_not_found' using errcode = 'P0002';
  end if;
  delete from private.post_reports r where r.post_id = post;
end;
$$;

-- Removing a member also removes what they wrote in the club chat.
create or replace function private.remove_member(this_group uuid, member uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  g public.groups;
begin
  select * into g from public.groups where id = this_group;
  if not found then raise exception 'group_not_found' using errcode = 'P0002'; end if;
  if member = (select auth.uid()) or member = g.owner_id or not private.is_group_admin(this_group) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  update public.group_members m set removed_at = now(), book_id = null, role = 'member' where m.group_id = this_group and m.user_id = member;
  delete from public.group_posts t where t.group_id = this_group and t.user_id = member;
  delete from public.chat_messages x using public.chat_channels c
    where c.id = x.channel_id and c.kind = 'group' and c.group_id = this_group and x.user_id = member;
end;
$$;

-- Joining adds the group's ready book and everything on its shelf to the new member's library.
create or replace function private.join_group(this_group uuid, code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  g public.groups;
begin
  if reader is null or not private.is_full_reader() then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  select * into g from public.groups x where (code is not null and x.invite_code = code) or (code is null and x.id = this_group and x.is_public) for update;
  if not found or exists (select 1 from public.group_members m where m.group_id = g.id and m.user_id = reader and m.removed_at is not null) then
    raise exception 'group_not_found' using errcode = 'P0002';
  end if;
  if private.is_member(g.id) then return g.id; end if;
  if (select count(*) from public.group_members m where m.group_id = g.id and m.removed_at is null) >= 50
    or (select count(*) from public.group_members m where m.user_id = reader and m.removed_at is null) >= 30 then
    raise exception 'group_full' using errcode = 'P0001';
  end if;
  if g.book_id is not null then
    insert into public.library_entries (user_id, book_id, shelf) values (reader, g.book_id, 'reading') on conflict do nothing;
  end if;
  insert into public.group_members (group_id, user_id, book_id, role) values (g.id, reader, g.book_id, 'member');
  insert into public.library_entries (user_id, book_id, shelf)
    select reader, b.book_id, 'reading' from public.group_books b where b.group_id = g.id
  on conflict do nothing;
  return g.id;
end;
$$;

-- 4. Group posts: only posts the reader can see take reactions ---------------------------

create or replace function public.react_post(p_post_id bigint, p_emoji text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  p public.group_posts;
begin
  select * into p from public.group_posts where id = p_post_id;
  if not found or not private.can_see_post(p) then
    raise exception 'post_not_found' using errcode = 'P0002';
  end if;
  insert into public.post_reactions (post_id, user_id, emoji) values (p_post_id, reader, p_emoji) on conflict do nothing;
  return true;
end;
$$;

-- 5. Chat: spoilers, replies, edits ------------------------------------------------------

-- Has the reader reached this chapter in the channel's book? A group channel uses the group's chapters.
create or replace function private.chat_reached(this_channel uuid, chapter integer) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case c.kind
      when 'book' then coalesce((select e.furthest_chapter from public.library_entries e where e.user_id = (select auth.uid()) and e.book_id = c.book_id), -1) >= chapter
      when 'group' then private.member_reach(c.group_id, (select auth.uid())) >= chapter
      else true
    end
    from public.chat_channels c where c.id = this_channel
  ), false);
$$;
revoke execute on function private.chat_reached(uuid, integer) from public, anon;
grant execute on function private.chat_reached(uuid, integer) to authenticated;

create or replace function private.chat_can_see(msg public.chat_messages) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.can_access_channel(msg.channel_id) and (
    msg.user_id = (select auth.uid())
    or (
      msg.deleted_at is null
      and (msg.spoiler_chapter is null or private.chat_reached(msg.channel_id, msg.spoiler_chapter))
      -- A message BookieBee found toxic stays with its writer and the club's admins.
      and (not msg.is_toxic or exists (select 1 from public.chat_channels c where c.id = msg.channel_id and c.kind = 'group' and private.is_group_admin(c.group_id)))
      and not exists (
        select 1 from public.user_blocks b
        where (b.blocker_id = (select auth.uid()) and b.blocked_id = msg.user_id)
           or (b.blocker_id = msg.user_id and b.blocked_id = (select auth.uid()))
      )
    )
  );
$$;

create or replace function public.send_chat_message(
  p_channel_id uuid,
  p_body text,
  p_reply_to bigint default null,
  p_spoiler_chapter integer default null
) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  msg_id bigint;
begin
  if not private.is_full_reader() or not private.can_access_channel(p_channel_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_body is null or char_length(btrim(p_body)) not between 1 and 2000 then
    raise exception 'invalid_message' using errcode = '22023';
  end if;
  if p_reply_to is not null and not exists (select 1 from public.chat_messages r where r.id = p_reply_to and r.channel_id = p_channel_id) then
    raise exception 'message_not_found' using errcode = 'P0002';
  end if;
  if p_spoiler_chapter is not null and not private.chat_reached(p_channel_id, p_spoiler_chapter) then
    raise exception 'not_there_yet' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtext('chat_send_' || reader::text));
  if (select count(*) from public.chat_messages where user_id = reader and created_at > now() - interval '1 minute') >= 30 then
    raise exception 'rate_limit_exceeded' using errcode = 'P0001';
  end if;

  insert into public.chat_messages (channel_id, user_id, body, reply_to, spoiler_chapter)
  values (p_channel_id, reader, btrim(p_body), p_reply_to, p_spoiler_chapter)
  returning id into msg_id;

  return msg_id;
end;
$$;

-- The writer can edit for 15 minutes.
create or replace function public.edit_chat_message(p_message_id bigint, p_body text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  m public.chat_messages;
begin
  select * into m from public.chat_messages where id = p_message_id;
  if not found or m.deleted_at is not null or not private.can_access_channel(m.channel_id) then
    raise exception 'message_not_found' using errcode = 'P0002';
  end if;
  if m.user_id <> reader then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if m.created_at < now() - interval '15 minutes' then
    raise exception 'edit_window_expired' using errcode = '42501';
  end if;
  if p_body is null or char_length(btrim(p_body)) not between 1 and 2000 then
    raise exception 'invalid_message' using errcode = '22023';
  end if;
  update public.chat_messages set body = btrim(p_body), edited_at = now() where id = p_message_id;
  return true;
end;
$$;

-- Public book rooms exist only for ready books. Uploaded books are private.
create or replace function public.get_or_create_book_channel(p_book_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  chan_id uuid;
begin
  if not private.is_full_reader() or not exists (select 1 from public.books b where b.id = p_book_id and b.owner_id is null) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select id into chan_id from public.chat_channels where kind = 'book' and book_id = p_book_id;
  if chan_id is null then
    insert into public.chat_channels (kind, book_id) values ('book', p_book_id) returning id into chan_id;
  end if;
  return chan_id;
end;
$$;

-- 6. Polls: only people who can see a poll can vote on it or read it, and club polls are made by admins ----

create or replace function private.can_see_poll(this_poll uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.polls p
    where p.id = this_poll and (
      (p.channel_id is not null and private.can_access_channel(p.channel_id)) or
      (p.post_id is not null and exists (select 1 from public.group_posts g where g.id = p.post_id and private.is_member(g.group_id)))
    )
  );
$$;
revoke execute on function private.can_see_poll(uuid) from public, anon;
grant execute on function private.can_see_poll(uuid) to authenticated;

create or replace function public.create_poll(
  p_channel_id uuid,
  p_post_id bigint,
  p_question text,
  p_options text[]
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  poll_uuid uuid;
  opt_text text;
  opt_pos integer := 0;
  club uuid;
begin
  if not private.is_full_reader() or (p_channel_id is null) = (p_post_id is null) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_channel_id is not null then
    if not private.can_access_channel(p_channel_id) then
      raise exception 'not_allowed' using errcode = '42501';
    end if;
    select c.group_id into club from public.chat_channels c where c.id = p_channel_id and c.kind = 'group';
  else
    select g.group_id into club from public.group_posts g where g.id = p_post_id;
    if club is null then
      raise exception 'post_not_found' using errcode = 'P0002';
    end if;
  end if;
  if club is not null and not private.is_group_admin(club) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_question is null or char_length(btrim(p_question)) not between 1 and 300 then
    raise exception 'invalid_question' using errcode = '22023';
  end if;
  if p_options is null or cardinality(p_options) < 2 or cardinality(p_options) > 10 then
    raise exception 'invalid_options_count' using errcode = '22023';
  end if;

  insert into public.polls (channel_id, post_id, creator_id, question)
  values (p_channel_id, p_post_id, reader, btrim(p_question))
  returning id into poll_uuid;

  foreach opt_text in array p_options loop
    insert into public.poll_options (poll_id, position, text) values (poll_uuid, opt_pos, btrim(opt_text));
    opt_pos := opt_pos + 1;
  end loop;

  return poll_uuid;
end;
$$;

create or replace function public.vote_poll(p_poll_id uuid, p_option_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
begin
  if not private.is_full_reader() or not private.can_see_poll(p_poll_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if not exists (select 1 from public.poll_options where id = p_option_id and poll_id = p_poll_id) then
    raise exception 'option_not_found' using errcode = 'P0002';
  end if;
  insert into public.poll_votes (poll_id, option_id, user_id)
  values (p_poll_id, p_option_id, reader)
  on conflict (poll_id, user_id) do update set option_id = p_option_id, created_at = now();
  return true;
end;
$$;

create or replace function public.poll_get(p_poll_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id,
    'question', p.question,
    'creatorId', p.creator_id,
    'createdAt', p.created_at,
    'myVote', (select v.option_id from public.poll_votes v where v.poll_id = p.id and v.user_id = (select auth.uid())),
    'totalVotes', (select count(*) from public.poll_votes v where v.poll_id = p.id),
    'options', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', o.id, 'position', o.position, 'text', o.text,
        'votes', (select count(*) from public.poll_votes v where v.option_id = o.id)
      ) order by o.position), '[]'::jsonb)
      from public.poll_options o where o.poll_id = p.id
    )
  )
  from public.polls p
  where p.id = p_poll_id and private.can_see_poll(p.id);
$$;

-- The polls in one chat, newest first.
create or replace function public.channel_polls(p_channel_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(public.poll_get(p.id) order by p.created_at desc), '[]'::jsonb)
  from (select x.id, x.created_at from public.polls x where x.channel_id = p_channel_id and private.can_access_channel(p_channel_id) order by x.created_at desc limit 5) p;
$$;
revoke execute on function public.channel_polls(uuid) from public, anon;
grant execute on function public.channel_polls(uuid) to authenticated;

-- 7. Live chat: Supabase Realtime sends new and changed messages to the people who can read them ----

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'chat_messages') then
    alter publication supabase_realtime add table public.chat_messages;
  end if;
end $$;
