-- Community: Group roles (creator is admin, promoting/demoting admins),
-- Group books (admin shares uploaded book to group shelf with copyright rights confirmed),
-- Discussions extensions (replies, edits, post reactions),
-- Realtime chat channels (group general chat, public book rooms, DMs), messages, reactions, polls and voting.

-- 1. Group Roles -----------------------------------------------------------------

alter table public.group_members add column if not exists role text not null default 'member' check (role in ('member', 'admin'));

-- Backfill all existing group creators/owners to admin
update public.group_members m
   set role = 'admin'
  from public.groups g
 where g.id = m.group_id and g.owner_id = m.user_id;

-- Function to check if caller is an active group admin (or group creator)
create or replace function private.is_group_admin(this_group uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.group_members m
     join public.groups g on g.id = m.group_id
    where m.group_id = this_group
      and m.user_id = (select auth.uid())
      and m.removed_at is null
      and (m.role = 'admin' or g.owner_id = (select auth.uid()))
  );
$$;

-- Audit log for admin role changes
create table if not exists public.group_role_log (
  id bigint generated always as identity primary key,
  group_id uuid not null references public.groups (id) on delete cascade,
  changed_by uuid not null references auth.users (id) on delete cascade,
  target_user uuid not null references auth.users (id) on delete cascade,
  old_role text not null,
  new_role text not null,
  created_at timestamptz not null default now()
);
alter table public.group_role_log enable row level security;
drop policy if exists "Members see role log" on public.group_role_log;
create policy "Members see role log" on public.group_role_log for select to authenticated using (private.is_member(group_id));
revoke all on public.group_role_log from anon, authenticated;
grant select on public.group_role_log to authenticated;
grant all on public.group_role_log to service_role;

-- Update create_group so the creator is inserted as admin
create or replace function private.create_group(group_name text, group_about text, open_to_all boolean, book uuid, finish_by date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  b public.books;
  made uuid;
begin
  if reader is null or not private.is_full_reader() then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  select k.* into b from public.books k join public.library_entries e on e.book_id = k.id and e.user_id = reader where k.id = book;
  if not found then
    raise exception 'book_not_found' using errcode = 'P0002';
  end if;
  perform pg_advisory_xact_lock(hashtext('groups' || reader));
  if (select count(*) from public.groups g where g.owner_id = reader) >= 10 then
    raise exception 'too_many_groups' using errcode = 'P0001';
  end if;
  insert into public.groups (owner_id, name, about, is_public, book_id, title, author, genre, chapter_count, target_date)
  values (reader, btrim(group_name), btrim(coalesce(group_about, '')), coalesce(open_to_all, false), case when b.owner_id is null then b.id end, b.title, b.author, b.genre, b.chapter_count, finish_by)
  returning id into made;
  insert into public.group_members (group_id, user_id, book_id, role) values (made, reader, b.id, 'admin');
  return made;
end;
$$;

-- Admins can promote/demote members (group owner cannot be changed or demoted)
create or replace function public.set_member_role(this_group uuid, target_member uuid, new_role text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  g public.groups;
  target_m public.group_members;
begin
  if not private.is_group_admin(this_group) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  select * into g from public.groups where id = this_group;
  if not found then
    raise exception 'group_not_found' using errcode = 'P0002';
  end if;

  if target_member = g.owner_id then
    raise exception 'cannot_change_owner_role' using errcode = '42501';
  end if;

  select * into target_m from public.group_members where group_id = this_group and user_id = target_member and removed_at is null;
  if not found then
    raise exception 'member_not_found' using errcode = 'P0002';
  end if;

  if new_role not in ('member', 'admin') then
    raise exception 'invalid_role' using errcode = '22023';
  end if;

  if target_m.role = new_role then
    return true;
  end if;

  update public.group_members set role = new_role where group_id = this_group and user_id = target_member;
  insert into public.group_role_log (group_id, changed_by, target_user, old_role, new_role)
  values (this_group, reader, target_member, target_m.role, new_role);

  return true;
end;
$$;

-- Replace remove_member to allow group admins (not just owner)
create or replace function private.remove_member(this_group uuid, member uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  g public.groups;
begin
  select * into g from public.groups where id = this_group;
  if not found then raise exception 'group_not_found' using errcode = 'P0002'; end if;

  -- Cannot remove group creator/owner or yourself via remove_member
  if member = (select auth.uid()) or member = g.owner_id or not private.is_group_admin(this_group) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  update public.group_members m set removed_at = now(), book_id = null where m.group_id = this_group and m.user_id = member;
  delete from public.group_posts t where t.group_id = this_group and t.user_id = member;
end;
$$;

-- 2. Group Books (Shelf) ---------------------------------------------------------

create table if not exists public.group_books (
  group_id uuid not null references public.groups (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete cascade,
  added_by uuid not null references auth.users (id) on delete cascade,
  rights_confirmed boolean not null check (rights_confirmed is true),
  added_at timestamptz not null default now(),
  primary key (group_id, book_id)
);
create index if not exists group_books_book_idx on public.group_books (book_id);

alter table public.group_books enable row level security;
drop policy if exists "Members see group shelf books" on public.group_books;
create policy "Members see group shelf books" on public.group_books for select to authenticated using (private.is_member(group_id));
revoke all on public.group_books from anon, authenticated;
grant select on public.group_books to authenticated;
grant all on public.group_books to service_role;

-- Checks if a caller can open an uploaded book via an active group shelf membership
create or replace function private.can_open_group_book(this_book uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.group_books gb
    join public.group_members gm on gm.group_id = gb.group_id
    where gb.book_id = this_book
      and gm.user_id = (select auth.uid())
      and gm.removed_at is null
  );
$$;

-- Permissive policies granting shelf book access to current members (OR-combined with existing policies)
drop policy if exists "Group members can see group shelf books" on public.books;
create policy "Group members can see group shelf books" on public.books
  for select to authenticated using (private.can_open_group_book(id));

drop policy if exists "Group members can see group shelf book chapters" on public.chapters;
create policy "Group members can see group shelf book chapters" on public.chapters
  for select to authenticated using (private.can_open_group_book(book_id));

-- Add a book to a group shelf (admin only, book must be owned by caller and rights confirmed)
create or replace function public.add_group_book(this_group uuid, this_book uuid, rights_confirmed boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  b public.books;
begin
  if not private.is_group_admin(this_group) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if rights_confirmed is not true then
    raise exception 'rights_must_be_confirmed' using errcode = '22023';
  end if;

  select * into b from public.books where id = this_book and (owner_id = reader or owner_id is null);
  if not found or b.chapter_count <= 0 then
    raise exception 'book_not_found' using errcode = 'P0002';
  end if;

  perform pg_advisory_xact_lock(hashtext('group_shelf_' || this_group::text));
  if (select count(*) from public.group_books where group_id = this_group) >= 12 then
    raise exception 'shelf_full' using errcode = 'P0001';
  end if;

  insert into public.group_books (group_id, book_id, added_by, rights_confirmed)
  values (this_group, this_book, reader, true)
  on conflict do nothing;

  -- Add shelf book to all current members' libraries
  insert into public.library_entries (user_id, book_id, shelf)
  select gm.user_id, this_book, 'reading'
    from public.group_members gm
   where gm.group_id = this_group and gm.removed_at is null
  on conflict do nothing;

  return true;
end;
$$;

-- Remove a book from a group shelf (admin only)
create or replace function public.remove_group_book(this_group uuid, this_book uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_group_admin(this_group) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  delete from public.group_books where group_id = this_group and book_id = this_book;
  return true;
end;
$$;

-- Get shelf books for a group
create or replace function public.group_shelf(this_group uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', b.id,
      'title', b.title,
      'author', b.author,
      'genre', b.genre,
      'chapterCount', b.chapter_count,
      'addedAt', gb.added_at,
      'addedBy', gb.added_by,
      'addedByName', coalesce(p.display_name, 'Reader')
    ) order by gb.added_at desc
  ), '[]'::jsonb)
  from public.group_books gb
  join public.books b on b.id = gb.book_id
  left join public.profiles p on p.id = gb.added_by
  where gb.group_id = this_group and private.is_member(this_group);
$$;

-- 3. Discussion Post Extensions (Replies, Edits, Reactions) -----------------------

alter table public.group_posts add column if not exists reply_to bigint references public.group_posts (id) on delete set null;
alter table public.group_posts add column if not exists edited_at timestamptz;

create table if not exists public.post_reactions (
  post_id bigint not null references public.group_posts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 8),
  created_at timestamptz not null default now(),
  primary key (post_id, user_id, emoji)
);
create index if not exists post_reactions_post_idx on public.post_reactions (post_id);

alter table public.post_reactions enable row level security;
drop policy if exists "Members see post reactions" on public.post_reactions;
create policy "Members see post reactions" on public.post_reactions
  for select to authenticated using (
    exists (select 1 from public.group_posts p where p.id = post_reactions.post_id and private.is_member(p.group_id))
  );
revoke all on public.post_reactions from anon, authenticated;
grant select on public.post_reactions to authenticated;
grant all on public.post_reactions to service_role;

-- Edit a group post within 15 minutes by author
create or replace function public.edit_post(p_post_id bigint, p_body text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  p public.group_posts;
begin
  select * into p from public.group_posts where id = p_post_id;
  if not found then raise exception 'post_not_found' using errcode = 'P0002'; end if;
  if p.user_id <> reader then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p.created_at < now() - interval '15 minutes' then raise exception 'edit_window_expired' using errcode = '42501'; end if;

  update public.group_posts
     set body = btrim(p_body), edited_at = now()
   where id = p_post_id;

  return true;
end;
$$;

-- React to a group post
create or replace function public.react_post(p_post_id bigint, p_emoji text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  p public.group_posts;
begin
  select * into p from public.group_posts where id = p_post_id;
  if not found or not private.is_member(p.group_id) then
    raise exception 'post_not_found' using errcode = 'P0002';
  end if;

  insert into public.post_reactions (post_id, user_id, emoji)
  values (p_post_id, reader, p_emoji)
  on conflict do nothing;

  return true;
end;
$$;

create or replace function public.unreact_post(p_post_id bigint, p_emoji text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
begin
  delete from public.post_reactions where post_id = p_post_id and user_id = reader and emoji = p_emoji;
  return true;
end;
$$;

-- 4. Realtime Chat Channels, Messages, Reactions, and Polls ----------------------

create table if not exists public.chat_channels (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('group', 'book', 'room', 'dm')),
  group_id uuid references public.groups (id) on delete cascade,
  book_id uuid references public.books (id) on delete cascade,
  room_id uuid, -- reading rooms
  user1_id uuid references auth.users (id) on delete cascade,
  user2_id uuid references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  check (
    (kind = 'group' and group_id is not null) or
    (kind = 'book' and book_id is not null) or
    (kind = 'room' and room_id is not null) or
    (kind = 'dm' and user1_id is not null and user2_id is not null and user1_id <> user2_id)
  )
);
create index if not exists chat_channels_group_idx on public.chat_channels (group_id) where group_id is not null;
create index if not exists chat_channels_book_idx on public.chat_channels (book_id) where book_id is not null;
create index if not exists chat_channels_room_idx on public.chat_channels (room_id) where room_id is not null;
create unique index if not exists chat_channels_dm_pair_idx on public.chat_channels (
  least(user1_id, user2_id),
  greatest(user1_id, user2_id)
) where kind = 'dm';

create or replace function private.can_access_channel(this_channel uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.chat_channels c
    where c.id = this_channel and (
      (c.kind = 'group' and private.is_member(c.group_id)) or
      (c.kind = 'book' and private.is_full_reader()) or
      (c.kind = 'room' and private.is_full_reader()) or
      (c.kind = 'dm' and (c.user1_id = (select auth.uid()) or c.user2_id = (select auth.uid()))
        and not private.is_blocked_between(c.user1_id, c.user2_id))
    )
  );
$$;

alter table public.chat_channels enable row level security;
drop policy if exists "Readers see accessible chat channels" on public.chat_channels;
create policy "Readers see accessible chat channels" on public.chat_channels
  for select to authenticated using (private.can_access_channel(id));
revoke all on public.chat_channels from anon, authenticated;
grant select on public.chat_channels to authenticated;
grant all on public.chat_channels to service_role;

create table if not exists public.chat_messages (
  id bigint generated always as identity primary key,
  channel_id uuid not null references public.chat_channels (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  reply_to bigint references public.chat_messages (id) on delete set null,
  spoiler_chapter integer check (spoiler_chapter >= 0),
  is_toxic boolean not null default false,
  is_spoiler boolean not null default false,
  edited_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists chat_messages_channel_idx on public.chat_messages (channel_id, id desc);
create index if not exists chat_messages_user_idx on public.chat_messages (user_id, created_at);

create or replace function private.chat_can_see(msg public.chat_messages) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.can_access_channel(msg.channel_id) and (
    msg.user_id = (select auth.uid())
    or (
      msg.deleted_at is null
      and not exists (
        select 1 from public.user_blocks b
        where (b.blocker_id = (select auth.uid()) and b.blocked_id = msg.user_id)
           or (b.blocker_id = msg.user_id and b.blocked_id = (select auth.uid()))
      )
    )
  );
$$;

alter table public.chat_messages enable row level security;
drop policy if exists "Readers see messages in accessible channels" on public.chat_messages;
create policy "Readers see messages in accessible channels" on public.chat_messages
  for select to authenticated using (private.chat_can_see(chat_messages));
revoke all on public.chat_messages from anon, authenticated;
grant select on public.chat_messages to authenticated;
grant all on public.chat_messages to service_role;

create table if not exists public.chat_reactions (
  message_id bigint not null references public.chat_messages (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 8),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id, emoji)
);
create index if not exists chat_reactions_msg_idx on public.chat_reactions (message_id);

alter table public.chat_reactions enable row level security;
drop policy if exists "Readers see reactions on accessible messages" on public.chat_reactions;
create policy "Readers see reactions on accessible messages" on public.chat_reactions
  for select to authenticated using (
    exists (
      select 1 from public.chat_messages m
      where m.id = chat_reactions.message_id and private.chat_can_see(m)
    )
  );
revoke all on public.chat_reactions from anon, authenticated;
grant select on public.chat_reactions to authenticated;
grant all on public.chat_reactions to service_role;

create table if not exists public.chat_reads (
  channel_id uuid not null references public.chat_channels (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  last_read_message_id bigint not null default 0,
  last_read_at timestamptz not null default now(),
  primary key (channel_id, user_id)
);
alter table public.chat_reads enable row level security;
drop policy if exists "Readers see their own read receipts" on public.chat_reads;
create policy "Readers see their own read receipts" on public.chat_reads
  for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.chat_reads from anon, authenticated;
grant select, insert, update on public.chat_reads to authenticated;
grant all on public.chat_reads to service_role;

-- Polls attached to group post threads or chat channels
create table if not exists public.polls (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid references public.chat_channels (id) on delete cascade,
  post_id bigint references public.group_posts (id) on delete cascade,
  creator_id uuid not null references auth.users (id) on delete cascade,
  question text not null check (char_length(btrim(question)) between 1 and 300),
  created_at timestamptz not null default now(),
  check (channel_id is not null or post_id is not null)
);
alter table public.polls enable row level security;
drop policy if exists "Anyone with access can see polls" on public.polls;
create policy "Anyone with access can see polls" on public.polls
  for select to authenticated using (
    (channel_id is not null and private.can_access_channel(channel_id)) or
    (post_id is not null and exists (select 1 from public.group_posts p where p.id = polls.post_id and private.is_member(p.group_id)))
  );
revoke all on public.polls from anon, authenticated;
grant select on public.polls to authenticated;
grant all on public.polls to service_role;

create table if not exists public.poll_options (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.polls (id) on delete cascade,
  position integer not null check (position between 0 and 9),
  text text not null check (char_length(btrim(text)) between 1 and 100),
  unique (poll_id, position)
);
alter table public.poll_options enable row level security;
drop policy if exists "Anyone can see poll options" on public.poll_options;
create policy "Anyone can see poll options" on public.poll_options
  for select to authenticated using (
    exists (select 1 from public.polls p where p.id = poll_options.poll_id)
  );
revoke all on public.poll_options from anon, authenticated;
grant select on public.poll_options to authenticated;
grant all on public.poll_options to service_role;

create table if not exists public.poll_votes (
  poll_id uuid not null references public.polls (id) on delete cascade,
  option_id uuid not null references public.poll_options (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (poll_id, user_id)
);
alter table public.poll_votes enable row level security;
drop policy if exists "Anyone can see poll votes" on public.poll_votes;
create policy "Anyone can see poll votes" on public.poll_votes
  for select to authenticated using (
    exists (select 1 from public.polls p where p.id = poll_votes.poll_id)
  );
revoke all on public.poll_votes from anon, authenticated;
grant select on public.poll_votes to authenticated;
grant all on public.poll_votes to service_role;

-- Chat RPCs ----------------------------------------------------------------------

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
  if not private.can_access_channel(p_channel_id) then
    raise exception 'not_allowed' using errcode = '42501';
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

create or replace function public.edit_chat_message(p_message_id bigint, p_body text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  m public.chat_messages;
begin
  select * into m from public.chat_messages where id = p_message_id;
  if not found or m.deleted_at is not null then
    raise exception 'message_not_found' using errcode = 'P0002';
  end if;
  if m.user_id <> reader then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  update public.chat_messages set body = btrim(p_body), edited_at = now() where id = p_message_id;
  return true;
end;
$$;

create or replace function public.delete_chat_message(p_message_id bigint) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  m public.chat_messages;
  c public.chat_channels;
begin
  select * into m from public.chat_messages where id = p_message_id;
  if not found then raise exception 'message_not_found' using errcode = 'P0002'; end if;
  select * into c from public.chat_channels where id = m.channel_id;

  if m.user_id <> reader and not (c.kind = 'group' and private.is_group_admin(c.group_id)) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  update public.chat_messages set deleted_at = now(), body = '[Message deleted]' where id = p_message_id;
  return true;
end;
$$;

create or replace function public.react_chat_message(p_message_id bigint, p_emoji text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  m public.chat_messages;
begin
  select * into m from public.chat_messages where id = p_message_id;
  if not found or not private.can_access_channel(m.channel_id) or m.deleted_at is not null then
    raise exception 'message_not_found' using errcode = 'P0002';
  end if;

  insert into public.chat_reactions (message_id, user_id, emoji)
  values (p_message_id, reader, p_emoji)
  on conflict do nothing;

  return true;
end;
$$;

create or replace function public.unreact_chat_message(p_message_id bigint, p_emoji text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
begin
  delete from public.chat_reactions where message_id = p_message_id and user_id = reader and emoji = p_emoji;
  return true;
end;
$$;

create or replace function public.open_dm_channel(p_target_user uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  chan_id uuid;
begin
  if not private.is_full_reader() or reader = p_target_user then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if private.is_blocked_between(reader, p_target_user) then
    raise exception 'user_blocked' using errcode = '42501';
  end if;

  select id into chan_id
    from public.chat_channels
   where kind = 'dm'
     and ((user1_id = reader and user2_id = p_target_user) or (user1_id = p_target_user and user2_id = reader));

  if chan_id is null then
    insert into public.chat_channels (kind, user1_id, user2_id)
    values ('dm', least(reader, p_target_user), greatest(reader, p_target_user))
    returning id into chan_id;
  end if;

  return chan_id;
end;
$$;

create or replace function public.get_or_create_group_channel(p_group_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  chan_id uuid;
begin
  if not private.is_member(p_group_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  select id into chan_id from public.chat_channels where kind = 'group' and group_id = p_group_id;
  if chan_id is null then
    insert into public.chat_channels (kind, group_id) values ('group', p_group_id) returning id into chan_id;
  end if;

  return chan_id;
end;
$$;

create or replace function public.get_or_create_book_channel(p_book_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  chan_id uuid;
begin
  if not private.is_full_reader() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  select id into chan_id from public.chat_channels where kind = 'book' and book_id = p_book_id;
  if chan_id is null then
    insert into public.chat_channels (kind, book_id) values ('book', p_book_id) returning id into chan_id;
  end if;

  return chan_id;
end;
$$;

create or replace function public.chat_messages_page(
  p_channel_id uuid,
  p_before_id bigint default null,
  p_limit integer default 50
) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', m.id,
      'channelId', m.channel_id,
      'userId', m.user_id,
      'body', m.body,
      'replyTo', m.reply_to,
      'spoilerChapter', m.spoiler_chapter,
      'isToxic', m.is_toxic,
      'isSpoiler', m.is_spoiler,
      'editedAt', m.edited_at,
      'deletedAt', m.deleted_at,
      'createdAt', m.created_at,
      'name', coalesce(p.display_name, 'Reader'),
      'avatar', p.avatar,
      'costume', cp.equipped_costume,
      'isMine', m.user_id = (select auth.uid()),
      'reactions', (
        select coalesce(jsonb_agg(jsonb_build_object('emoji', r.emoji, 'userId', r.user_id)), '[]'::jsonb)
        from public.chat_reactions r where r.message_id = m.id
      )
    ) order by m.id asc
  ), '[]'::jsonb)
  from (
    select x.* from public.chat_messages x
    where x.channel_id = p_channel_id
      and (p_before_id is null or x.id < p_before_id)
      and private.chat_can_see(x)
    order by x.id desc
    limit least(coalesce(p_limit, 50), 100)
  ) m
  left join public.profiles p on p.id = m.user_id
  left join public.community_profiles cp on cp.user_id = m.user_id;
$$;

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
begin
  if not private.is_full_reader() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_channel_id is not null and not private.can_access_channel(p_channel_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_options is null or cardinality(p_options) < 2 or cardinality(p_options) > 10 then
    raise exception 'invalid_options_count' using errcode = '22023';
  end if;

  insert into public.polls (channel_id, post_id, creator_id, question)
  values (p_channel_id, p_post_id, reader, btrim(p_question))
  returning id into poll_uuid;

  foreach opt_text in array p_options loop
    insert into public.poll_options (poll_id, position, text)
    values (poll_uuid, opt_pos, btrim(opt_text));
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
  if not private.is_full_reader() then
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
        'id', o.id,
        'position', o.position,
        'text', o.text,
        'votes', (select count(*) from public.poll_votes v where v.option_id = o.id)
      ) order by o.position), '[]'::jsonb)
      from public.poll_options o where o.poll_id = p.id
    )
  )
  from public.polls p
  where p.id = p_poll_id;
$$;

-- Permissions for public RPCs
revoke execute on function
  public.set_member_role(uuid, uuid, text),
  public.add_group_book(uuid, uuid, boolean),
  public.remove_group_book(uuid, uuid),
  public.group_shelf(uuid),
  public.edit_post(bigint, text),
  public.react_post(bigint, text),
  public.unreact_post(bigint, text),
  public.send_chat_message(uuid, text, bigint, integer),
  public.edit_chat_message(bigint, text),
  public.delete_chat_message(bigint),
  public.react_chat_message(bigint, text),
  public.unreact_chat_message(bigint, text),
  public.open_dm_channel(uuid),
  public.get_or_create_group_channel(uuid),
  public.get_or_create_book_channel(uuid),
  public.chat_messages_page(uuid, bigint, integer),
  public.create_poll(uuid, bigint, text, text[]),
  public.vote_poll(uuid, uuid),
  public.poll_get(uuid)
from public, anon;

grant execute on function
  public.set_member_role(uuid, uuid, text),
  public.add_group_book(uuid, uuid, boolean),
  public.remove_group_book(uuid, uuid),
  public.group_shelf(uuid),
  public.edit_post(bigint, text),
  public.react_post(bigint, text),
  public.unreact_post(bigint, text),
  public.send_chat_message(uuid, text, bigint, integer),
  public.edit_chat_message(bigint, text),
  public.delete_chat_message(bigint),
  public.react_chat_message(bigint, text),
  public.unreact_chat_message(bigint, text),
  public.open_dm_channel(uuid),
  public.get_or_create_group_channel(uuid),
  public.get_or_create_book_channel(uuid),
  public.chat_messages_page(uuid, bigint, integer),
  public.create_poll(uuid, bigint, text, text[]),
  public.vote_poll(uuid, uuid),
  public.poll_get(uuid)
to authenticated;
