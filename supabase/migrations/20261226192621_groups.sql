-- Reading groups. The browser can read a little here directly, but every change goes through a function.
-- Uploaded books are never shared: a group reads a ready book, or each member links their own copy.

-- Off until the reader turns it on. Followers see a name, avatar, XP and streak.
alter table public.profiles add column can_be_followed boolean not null default false;

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  about text not null default '' check (char_length(about) <= 300),
  is_public boolean not null default false,
  invite_code text not null unique default left(replace(gen_random_uuid()::text, '-', ''), 20),
  -- Set only for ready books. For an uploaded book we keep its name and length, and nothing else.
  book_id uuid references public.books (id) on delete restrict,
  title text not null check (char_length(title) between 1 and 300),
  author text not null default '' check (char_length(author) <= 300),
  genre text not null default 'general',
  chapter_count integer not null check (chapter_count between 1 and 600),
  starts_on date not null default private.today(),
  target_date date not null,
  created_at timestamptz not null default now(),
  check (target_date between starts_on and starts_on + 366)
);
create index groups_owner_id_idx on public.groups (owner_id);
create index groups_book_id_idx on public.groups (book_id);
create index groups_public_idx on public.groups (created_at desc) where is_public;

create table public.group_members (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  -- This member's copy: the ready book, or one they uploaded.
  book_id uuid references public.books (id) on delete set null,
  joined_at timestamptz not null default now(),
  -- Set when the owner removes someone, so the invite link can't bring them back.
  removed_at timestamptz,
  primary key (group_id, user_id)
);
create index group_members_user_id_idx on public.group_members (user_id);
create index group_members_book_id_idx on public.group_members (book_id);

create table public.group_posts (
  id bigint generated always as identity primary key,
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  chapter_position integer not null check (chapter_position between 0 and 599),
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  -- A copy of a card the reader chose to share: its name, idea, and when it helps or fails. Never the passage.
  card jsonb check (jsonb_typeof(card) = 'object'),
  created_at timestamptz not null default now()
);
create index group_posts_chapter_idx on public.group_posts (group_id, chapter_position, id);
create index group_posts_user_id_idx on public.group_posts (user_id, created_at);

create table private.post_reports (
  post_id bigint not null references public.group_posts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  reason text not null default '' check (char_length(reason) <= 300),
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index post_reports_user_id_idx on private.post_reports (user_id);

create table public.follows (
  follower_id uuid not null references auth.users (id) on delete cascade,
  followed_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, followed_id),
  check (follower_id <> followed_id)
);
create index follows_followed_id_idx on public.follows (followed_id);

-- Who can see what ---------------------------------------------------------------

create function private.is_member(this_group uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.group_members m where m.group_id = this_group and m.user_id = (select auth.uid()) and m.removed_at is null);
$$;

-- How far a member has read, counted in the group's chapters. -1 means not started, or no copy yet.
-- Copies can be split differently, so the place is scaled and rounded down.
create function private.member_reach(this_group uuid, member uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select (e.furthest_chapter + 1) * g.chapter_count / b.chapter_count - 1
    from public.group_members m
    join public.groups g on g.id = m.group_id
    join public.books b on b.id = m.book_id
    join public.library_entries e on e.book_id = m.book_id and e.user_id = m.user_id
    where m.group_id = this_group and m.user_id = member and m.removed_at is null and b.chapter_count > 0
  ), -1);
$$;

-- The reader has reached the chapter, hasn't reported the post, and fewer than three readers have.
-- Writers always see their own posts. Owners see reported ones too, once they get there.
create function private.can_see_post(post public.group_posts) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_member(post.group_id) and (
    post.user_id = (select auth.uid())
    or (post.chapter_position <= private.member_reach(post.group_id, (select auth.uid()))
      and not exists (select 1 from private.post_reports r where r.post_id = post.id and r.user_id = (select auth.uid()))
      and ((select count(*) from private.post_reports r where r.post_id = post.id) < 3
        or exists (select 1 from public.groups g where g.id = post.group_id and g.owner_id = (select auth.uid()))))
  );
$$;

alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.group_posts enable row level security;
alter table public.follows enable row level security;
alter table private.post_reports enable row level security;
create policy "Members and owners see their groups" on public.groups for select to authenticated using (private.is_member(id));
create policy "Readers see their own memberships" on public.group_members for select to authenticated using (user_id = (select auth.uid()) and removed_at is null);
create policy "Members see posts up to their chapter" on public.group_posts for select to authenticated using (private.can_see_post(group_posts));
create policy "Readers see who they follow" on public.follows for select to authenticated using (follower_id = (select auth.uid()));
revoke all on public.groups, public.group_members, public.group_posts, public.follows from anon, authenticated;
grant select on public.groups, public.group_members, public.group_posts, public.follows to authenticated;

-- Reading ------------------------------------------------------------------------

create function private.group_summary(g public.groups) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', g.id, 'name', g.name, 'about', g.about, 'isPublic', g.is_public, 'bookId', g.book_id, 'title', g.title, 'author', g.author, 'genre', g.genre,
    'chapterCount', g.chapter_count, 'startsOn', g.starts_on, 'targetDate', g.target_date,
    'members', (select count(*) from public.group_members m where m.group_id = g.id and m.removed_at is null),
    'isMember', private.is_member(g.id), 'isOwner', g.owner_id = (select auth.uid()),
    'myBookId', (select m.book_id from public.group_members m where m.group_id = g.id and m.user_id = (select auth.uid()) and m.removed_at is null),
    'reach', private.member_reach(g.id, (select auth.uid())));
$$;

-- The reader's own groups, then public ones they could join.
create function private.groups_list() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when (select auth.uid()) is not null then jsonb_build_object(
    'mine', (select coalesce(jsonb_agg(private.group_summary(g) order by m.joined_at desc), '[]') from public.groups g join public.group_members m on m.group_id = g.id
      where m.user_id = (select auth.uid()) and m.removed_at is null),
    'open', (select coalesce(jsonb_agg(private.group_summary(g) order by g.created_at desc), '[]') from public.groups g where g.id in (
      select p.id from public.groups p where p.is_public and p.target_date >= private.today()
        and not exists (select 1 from public.group_members m where m.group_id = p.id and m.user_id = (select auth.uid()))
      order by p.created_at desc limit 20))) end;
$$;

-- What someone with an invite link sees before joining.
create function private.group_by_code(code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.group_summary(g) from public.groups g
  where g.invite_code = code and (select auth.uid()) is not null
    and not exists (select 1 from public.group_members m where m.group_id = g.id and m.user_id = (select auth.uid()) and m.removed_at is not null);
$$;

-- One group's page. Members also get the invite code, each other's names and chapters, and how many posts each chapter has.
create function private.group_home(this_group uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.group_summary(g) || case when not private.is_member(g.id) then '{}' else jsonb_build_object(
    'inviteCode', g.invite_code,
    'people', (select coalesce(jsonb_agg(jsonb_build_object('id', m.user_id, 'name', coalesce(p.display_name, 'Reader'), 'avatar', p.avatar, 'reach', private.member_reach(g.id, m.user_id),
        'isMe', m.user_id = (select auth.uid()), 'isOwner', m.user_id = g.owner_id, 'canFollow', coalesce(p.can_be_followed, false),
        'following', exists (select 1 from public.follows f where f.follower_id = (select auth.uid()) and f.followed_id = m.user_id)) order by private.member_reach(g.id, m.user_id) desc, m.joined_at), '[]')
      from public.group_members m left join public.profiles p on p.id = m.user_id where m.group_id = g.id and m.removed_at is null),
    'posts', (select coalesce(jsonb_object_agg(c.chapter_position, c.n), '{}') from (select t.chapter_position, count(*) n from public.group_posts t where t.group_id = g.id group by 1) c),
    'reported', case when g.owner_id = (select auth.uid()) then (
      select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'chapter', t.chapter_position, 'body', t.body, 'name', coalesce(p.display_name, 'Reader'), 'reports', r.n) order by r.n desc), '[]')
      from public.group_posts t left join public.profiles p on p.id = t.user_id
      join lateral (select count(*) n from private.post_reports x where x.post_id = t.id) r on r.n > 0 where t.group_id = g.id) else '[]' end) end
  from public.groups g
  where g.id = this_group and (private.is_member(g.id) or (g.is_public and (select auth.uid()) is not null
    and not exists (select 1 from public.group_members m where m.group_id = g.id and m.user_id = (select auth.uid()))));
$$;

-- One chapter's discussion. Null when the reader isn't there yet.
create function private.group_talk(this_group uuid, chapter integer) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when chapter <= private.member_reach(this_group, (select auth.uid())) then (
    select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'body', t.body, 'card', t.card, 'at', t.created_at, 'name', coalesce(p.display_name, 'Reader'), 'avatar', p.avatar, 'isMine', t.user_id = (select auth.uid())) order by t.id), '[]')
    from (select x.* from public.group_posts x where x.group_id = this_group and x.chapter_position = chapter and private.can_see_post(x) order by x.id desc limit 200) t
    left join public.profiles p on p.id = t.user_id) end;
$$;

-- Changing -----------------------------------------------------------------------

create function private.create_group(group_name text, group_about text, open_to_all boolean, book uuid, finish_by date) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  b public.books;
  made uuid;
begin
  if reader is null then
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
  insert into public.group_members (group_id, user_id, book_id) values (made, reader, b.id);
  return made;
end;
$$;

-- Joins with an invite code, or without one if the group is public. A ready book is added to the reader's library.
create function private.join_group(this_group uuid, code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  g public.groups;
begin
  if reader is null then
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
  insert into public.group_members (group_id, user_id, book_id) values (g.id, reader, g.book_id);
  return g.id;
end;
$$;

-- Links the reader's own copy of an uploaded book.
create function private.link_copy(this_group uuid, book uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
begin
  if not private.is_member(this_group) or exists (select 1 from public.groups g where g.id = this_group and g.book_id is not null)
    or not exists (select 1 from public.library_entries e join public.books b on b.id = e.book_id where e.user_id = reader and e.book_id = book and b.chapter_count > 0) then
    raise exception 'book_not_found' using errcode = 'P0002';
  end if;
  update public.group_members m set book_id = book where m.group_id = this_group and m.user_id = reader;
end;
$$;

-- The owner's group closes with them. Anyone else just leaves.
create function private.leave_group(this_group uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_member(this_group) then
    raise exception 'group_not_found' using errcode = 'P0002';
  end if;
  delete from public.groups g where g.id = this_group and g.owner_id = (select auth.uid());
  delete from public.group_members m where m.group_id = this_group and m.user_id = (select auth.uid());
end;
$$;

create function private.remove_member(this_group uuid, member uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if member = (select auth.uid()) or not exists (select 1 from public.groups g where g.id = this_group and g.owner_id = (select auth.uid())) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  update public.group_members m set removed_at = now(), book_id = null where m.group_id = this_group and m.user_id = member;
  delete from public.group_posts t where t.group_id = this_group and t.user_id = member;
end;
$$;

create function private.add_post(this_group uuid, chapter integer, words text, shared_card uuid) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  copied jsonb;
  made bigint;
begin
  if chapter is null or chapter < 0 or chapter > private.member_reach(this_group, reader) then
    raise exception 'not_there_yet' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('posts' || reader));
  if (select count(*) from public.group_posts t where t.user_id = reader and t.created_at > now() - interval '1 day') >= 100 then
    raise exception 'too_many_posts' using errcode = 'P0001';
  end if;
  if shared_card is not null then
    -- Only a card from this book, and not from a later chapter than the discussion.
    select jsonb_build_object('name', c.name, 'idea', c.idea, 'useWhen', c.use_when, 'failsWhen', c.fails_when, 'language', c.language) into copied
    from public.cards c
    join public.group_members m on m.group_id = this_group and m.user_id = reader and m.book_id = c.book_id
    join public.groups g on g.id = m.group_id
    join public.books b on b.id = c.book_id
    where c.id = shared_card and c.user_id = reader and (c.chapter_position + 1) * g.chapter_count <= (chapter + 1) * b.chapter_count;
    if copied is null then
      raise exception 'card_not_found' using errcode = 'P0002';
    end if;
  end if;
  insert into public.group_posts (group_id, user_id, chapter_position, body, card) values (this_group, reader, chapter, btrim(words), copied) returning id into made;
  return made;
end;
$$;

-- The writer or the group's owner.
create function private.remove_post(post bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.group_posts t using public.groups g
  where t.id = post and g.id = t.group_id and private.is_member(g.id) and (select auth.uid()) in (t.user_id, g.owner_id);
  if not found then
    raise exception 'post_not_found' using errcode = 'P0002';
  end if;
end;
$$;

create function private.report_post(post bigint, why text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.group_posts t where t.id = post and t.user_id <> (select auth.uid()) and private.can_see_post(t)) then
    raise exception 'post_not_found' using errcode = 'P0002';
  end if;
  insert into private.post_reports (post_id, user_id, reason) values (post, (select auth.uid()), left(coalesce(why, ''), 300)) on conflict do nothing;
end;
$$;

-- The owner keeps a post that was reported.
create function private.clear_reports(post bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.group_posts t join public.groups g on g.id = t.group_id where t.id = post and g.owner_id = (select auth.uid())) then
    raise exception 'post_not_found' using errcode = 'P0002';
  end if;
  delete from private.post_reports r where r.post_id = post;
end;
$$;

-- Readers can follow people they share a group with, if that person allows it.
create function private.follow_reader(other uuid, wanted boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
begin
  if reader is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if not coalesce(wanted, false) then
    delete from public.follows f where f.follower_id = reader and f.followed_id = other;
    return;
  end if;
  if not exists (select 1 from public.profiles p where p.id = other and p.can_be_followed) or not exists (
    select 1 from public.group_members a join public.group_members b on b.group_id = a.group_id
    where a.user_id = reader and b.user_id = other and a.removed_at is null and b.removed_at is null) then
    raise exception 'reader_not_found' using errcode = 'P0002';
  end if;
  insert into public.follows (follower_id, followed_id) values (reader, other) on conflict do nothing;
end;
$$;

create function public.groups_list() returns jsonb language sql stable security invoker set search_path = '' as $$ select private.groups_list(); $$;
create function public.group_by_code(code text) returns jsonb language sql stable security invoker set search_path = '' as $$ select private.group_by_code(code); $$;
create function public.group_home(this_group uuid) returns jsonb language sql stable security invoker set search_path = '' as $$ select private.group_home(this_group); $$;
create function public.group_talk(this_group uuid, chapter integer) returns jsonb language sql stable security invoker set search_path = '' as $$ select private.group_talk(this_group, chapter); $$;
create function public.create_group(group_name text, group_about text, open_to_all boolean, book uuid, finish_by date) returns uuid language sql security invoker set search_path = '' as $$ select private.create_group(group_name, group_about, open_to_all, book, finish_by); $$;
create function public.join_group(this_group uuid default null, code text default null) returns uuid language sql security invoker set search_path = '' as $$ select private.join_group(this_group, code); $$;
create function public.link_copy(this_group uuid, book uuid) returns void language sql security invoker set search_path = '' as $$ select private.link_copy(this_group, book); $$;
create function public.leave_group(this_group uuid) returns void language sql security invoker set search_path = '' as $$ select private.leave_group(this_group); $$;
create function public.remove_member(this_group uuid, member uuid) returns void language sql security invoker set search_path = '' as $$ select private.remove_member(this_group, member); $$;
create function public.add_post(this_group uuid, chapter integer, words text, shared_card uuid default null) returns bigint language sql security invoker set search_path = '' as $$ select private.add_post(this_group, chapter, words, shared_card); $$;
create function public.remove_post(post bigint) returns void language sql security invoker set search_path = '' as $$ select private.remove_post(post); $$;
create function public.report_post(post bigint, why text default '') returns void language sql security invoker set search_path = '' as $$ select private.report_post(post, why); $$;
create function public.clear_reports(post bigint) returns void language sql security invoker set search_path = '' as $$ select private.clear_reports(post); $$;
create function public.follow_reader(other uuid, wanted boolean) returns void language sql security invoker set search_path = '' as $$ select private.follow_reader(other, wanted); $$;

do $$
declare
  f record;
begin
  for f in select p.oid::regprocedure as name, p.proname, n.nspname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private') and p.proname in ('groups_list', 'group_by_code', 'group_home', 'group_talk', 'create_group', 'join_group', 'link_copy', 'leave_group',
      'remove_member', 'add_post', 'remove_post', 'report_post', 'clear_reports', 'follow_reader', 'is_member', 'member_reach', 'can_see_post', 'group_summary')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.name);
    -- These two are used by the row policies. member_reach and group_summary stay inside other functions.
    if f.proname not in ('member_reach', 'group_summary') then
      execute format('grant execute on function %s to authenticated', f.name);
    end if;
  end loop;
end;
$$;
