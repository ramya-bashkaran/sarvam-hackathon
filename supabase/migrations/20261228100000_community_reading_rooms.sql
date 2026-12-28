-- Community: Virtual Reading Rooms (migration, timer RPCs, attendance, weekly streaks, and room channels)

-- 1. Reading Rooms Tables --------------------------------------------------------

create table if not exists public.reading_rooms (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 60),
  about text not null default '' check (char_length(about) <= 300),
  is_public boolean not null default true,
  capacity integer not null default 12 check (capacity between 2 and 50),
  book_id uuid references public.books (id) on delete set null,
  group_id uuid references public.groups (id) on delete cascade,
  genre text not null default 'general' check (genre in ('general', 'scifi', 'fantasy', 'romance', 'horror', 'children', 'study', 'mystery', 'history')),
  invite_code text not null default encode(gen_random_bytes(6), 'hex') unique,
  closed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists reading_rooms_owner_idx on public.reading_rooms (owner_id);
create index if not exists reading_rooms_group_idx on public.reading_rooms (group_id) where group_id is not null;
create index if not exists reading_rooms_genre_idx on public.reading_rooms (genre) where closed_at is null;
create index if not exists reading_rooms_public_idx on public.reading_rooms (is_public, created_at desc) where closed_at is null;

create table if not exists public.room_members (
  room_id uuid not null references public.reading_rooms (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  joined_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  primary key (room_id, user_id)
);

create index if not exists room_members_user_idx on public.room_members (user_id);

create table if not exists public.room_sessions (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.reading_rooms (id) on delete cascade,
  host_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'idle' check (status in ('idle', 'running', 'paused', 'completed', 'abandoned')),
  target_seconds integer not null default 1500 check (target_seconds between 60 and 7200),
  started_at timestamptz,
  paused_at timestamptz,
  resumed_at timestamptz,
  elapsed_seconds_before_pause integer not null default 0 check (elapsed_seconds_before_pause >= 0),
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists room_sessions_room_idx on public.room_sessions (room_id, created_at desc);

create table if not exists public.room_attendance (
  session_id uuid not null references public.room_sessions (id) on delete cascade,
  room_id uuid not null references public.reading_rooms (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  joined_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  seconds_present integer not null default 0 check (seconds_present >= 0),
  counted boolean not null default false,
  primary key (session_id, user_id)
);

create index if not exists room_attendance_user_idx on public.room_attendance (user_id, counted);

-- 2. Security & Access Helpers ---------------------------------------------------

create or replace function private.is_room_host(this_room uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.reading_rooms r
    where r.id = this_room and (
      r.owner_id = (select auth.uid()) or
      (r.group_id is not null and private.is_group_admin(r.group_id))
    )
  );
$$;

create or replace function private.can_access_room(this_room uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.reading_rooms r
    where r.id = this_room and r.closed_at is null and (
      r.is_public = true or
      r.owner_id = (select auth.uid()) or
      exists (select 1 from public.room_members m where m.room_id = r.id and m.user_id = (select auth.uid())) or
      (r.group_id is not null and private.is_member(r.group_id))
    )
  );
$$;

create or replace function private.is_room_member(this_room uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.room_members m
    where m.room_id = this_room and m.user_id = (select auth.uid())
  );
$$;

-- RLS
alter table public.reading_rooms enable row level security;
drop policy if exists "Readers see accessible reading rooms" on public.reading_rooms;
create policy "Readers see accessible reading rooms" on public.reading_rooms
  for select to authenticated using (private.can_access_room(id));
revoke all on public.reading_rooms from anon, authenticated;
grant select on public.reading_rooms to authenticated;
grant all on public.reading_rooms to service_role;

alter table public.room_members enable row level security;
drop policy if exists "Members see room members" on public.room_members;
create policy "Members see room members" on public.room_members
  for select to authenticated using (private.can_access_room(room_id));
revoke all on public.room_members from anon, authenticated;
grant select on public.room_members to authenticated;
grant all on public.room_members to service_role;

alter table public.room_sessions enable row level security;
drop policy if exists "Members see room sessions" on public.room_sessions;
create policy "Members see room sessions" on public.room_sessions
  for select to authenticated using (private.can_access_room(room_id));
revoke all on public.room_sessions from anon, authenticated;
grant select on public.room_sessions to authenticated;
grant all on public.room_sessions to service_role;

alter table public.room_attendance enable row level security;
drop policy if exists "Readers see attendance in their rooms" on public.room_attendance;
create policy "Readers see attendance in their rooms" on public.room_attendance
  for select to authenticated using (private.can_access_room(room_id));
revoke all on public.room_attendance from anon, authenticated;
grant select on public.room_attendance to authenticated;
grant all on public.room_attendance to service_role;

-- Update channel policy so room channels check room access
create or replace function private.can_access_channel(this_channel uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.chat_channels c
    where c.id = this_channel and (
      (c.kind = 'group' and private.is_member(c.group_id)) or
      (c.kind = 'book' and private.is_full_reader()) or
      (c.kind = 'room' and private.is_full_reader() and private.can_access_room(c.room_id)) or
      (c.kind = 'dm' and (c.user1_id = (select auth.uid()) or c.user2_id = (select auth.uid()))
        and not private.is_blocked_between(c.user1_id, c.user2_id))
    )
  );
$$;

-- Realtime topic for rooms
create or replace function private.can_use_room_topic(topic text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when topic ~ '^community:room:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then private.can_access_room(substring(topic from 16)::uuid)
    else false
  end;
$$;
revoke execute on function private.can_use_room_topic(text) from public, anon;
grant execute on function private.can_use_room_topic(text) to authenticated;

do $$
begin
  if to_regclass('realtime.messages') is not null then
    drop policy if exists "Readers listen to their rooms" on realtime.messages;
    create policy "Readers listen to their rooms" on realtime.messages
      for select to authenticated using (private.can_use_room_topic((select realtime.topic())));
    drop policy if exists "Readers speak in their rooms" on realtime.messages;
    create policy "Readers speak in their rooms" on realtime.messages
      for insert to authenticated with check (private.can_use_room_topic((select realtime.topic())));
  end if;
end $$;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.reading_rooms;
    alter publication supabase_realtime add table public.room_members;
    alter publication supabase_realtime add table public.room_sessions;
  end if;
exception when others then null;
end $$;

-- 3. Room Management RPCs --------------------------------------------------------

-- Create a reading room
create or replace function public.create_reading_room(
  p_name text,
  p_about text default '',
  p_is_public boolean default true,
  p_capacity integer default 12,
  p_book_id uuid default null,
  p_group_id uuid default null,
  p_target_seconds integer default 1500
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  v_name text := btrim(p_name);
  v_about text := btrim(coalesce(p_about, ''));
  v_capacity integer := coalesce(p_capacity, 12);
  v_target_seconds integer := coalesce(p_target_seconds, 1500);
  v_genre text := 'general';
  v_made_room uuid;
  v_channel_id uuid;
  v_invite_code text;
  v_b public.books;
  v_g public.groups;
begin
  if not private.is_full_reader() then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;

  if char_length(v_name) < 2 or char_length(v_name) > 60 then
    raise exception 'invalid_name' using errcode = '22023';
  end if;

  if v_capacity < 2 or v_capacity > 50 then
    raise exception 'invalid_capacity' using errcode = '22023';
  end if;

  if v_target_seconds < 60 or v_target_seconds > 7200 then
    raise exception 'invalid_target_seconds' using errcode = '22023';
  end if;

  if p_book_id is not null then
    select * into v_b from public.books where id = p_book_id;
    if not found then
      raise exception 'book_not_found' using errcode = 'P0002';
    end if;
    v_genre := v_b.genre;
  elsif p_group_id is not null then
    select * into v_g from public.groups where id = p_group_id;
    if not found or not private.is_member(p_group_id) then
      raise exception 'group_not_found' using errcode = 'P0002';
    end if;
    v_genre := coalesce(v_g.genre, 'general');
  end if;

  perform pg_advisory_xact_lock(hashtext('create_room_' || reader::text));
  if (select count(*) from public.reading_rooms where owner_id = reader and closed_at is null) >= 10 then
    raise exception 'too_many_rooms' using errcode = 'P0001';
  end if;

  insert into public.reading_rooms (owner_id, name, about, is_public, capacity, book_id, group_id, genre)
  values (reader, v_name, v_about, coalesce(p_is_public, true), v_capacity, p_book_id, p_group_id, v_genre)
  returning id, invite_code into v_made_room, v_invite_code;

  -- Creator joins the room
  insert into public.room_members (room_id, user_id, joined_at, last_seen_at)
  values (v_made_room, reader, now(), now());

  -- Create chat channel for the room
  insert into public.chat_channels (kind, room_id)
  values ('room', v_made_room)
  returning id into v_channel_id;

  -- Initial session in idle state
  insert into public.room_sessions (room_id, host_id, status, target_seconds)
  values (v_made_room, reader, 'idle', v_target_seconds);

  return jsonb_build_object(
    'id', v_made_room,
    'channelId', v_channel_id,
    'inviteCode', v_invite_code,
    'name', v_name,
    'genre', v_genre
  );
end;
$$;

-- Join a reading room
create or replace function public.join_reading_room(
  p_room_id uuid,
  p_invite_code text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  r public.reading_rooms;
  v_channel_id uuid;
  v_active_session uuid;
begin
  if not private.is_full_reader() then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;

  select * into r from public.reading_rooms where id = p_room_id and closed_at is null;
  if not found then
    raise exception 'room_not_found' using errcode = 'P0002';
  end if;

  if r.group_id is not null and not private.is_member(r.group_id) then
    raise exception 'club_members_only' using errcode = '42501';
  end if;

  if not r.is_public and r.owner_id <> reader and not private.is_room_member(p_room_id) then
    if p_invite_code is null or btrim(p_invite_code) <> r.invite_code then
      raise exception 'invalid_invite_code' using errcode = '42501';
    end if;
  end if;

  perform pg_advisory_xact_lock(hashtext('room_join_' || p_room_id::text));
  if (select count(*) from public.room_members where room_id = p_room_id and user_id <> reader) >= r.capacity then
    raise exception 'room_full' using errcode = 'P0001';
  end if;

  insert into public.room_members (room_id, user_id, joined_at, last_seen_at)
  values (p_room_id, reader, now(), now())
  on conflict (room_id, user_id) do update set last_seen_at = now();

  select id into v_channel_id from public.chat_channels where room_id = p_room_id limit 1;

  -- If a session is actively running, register attendance entry
  select id into v_active_session from public.room_sessions where room_id = p_room_id and status = 'running' order by created_at desc limit 1;
  if v_active_session is not null then
    insert into public.room_attendance (session_id, room_id, user_id, joined_at, last_seen_at)
    values (v_active_session, p_room_id, reader, now(), now())
    on conflict (session_id, user_id) do update set last_seen_at = now();
  end if;

  return jsonb_build_object(
    'ok', true,
    'roomId', p_room_id,
    'channelId', v_channel_id
  );
end;
$$;

-- Leave a reading room
create or replace function public.leave_reading_room(p_room_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
begin
  if not private.is_full_reader() then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;

  delete from public.room_members where room_id = p_room_id and user_id = reader;
  return true;
end;
$$;

-- Weekly streak calculation for a reader (consecutive weeks starting Monday, India time)
create or replace function public.room_user_streak(p_user_id uuid) returns integer
language plpgsql stable security definer set search_path = '' as $$
declare
  cur_week date := (date_trunc('week', (now() at time zone 'Asia/Kolkata')))::date;
  streak integer := 0;
  expected_week date;
  rec record;
begin
  expected_week := cur_week;

  for rec in (
    select distinct (date_trunc('week', (s.completed_at at time zone 'Asia/Kolkata')))::date as w
    from public.room_attendance a
    join public.room_sessions s on s.id = a.session_id
    where a.user_id = p_user_id and a.counted = true and s.completed_at is not null
    order by w desc
  ) loop
    if streak = 0 and rec.w = (cur_week - interval '7 days')::date then
      expected_week := rec.w;
    end if;

    if rec.w = expected_week then
      streak := streak + 1;
      expected_week := (expected_week - interval '7 days')::date;
    else
      exit;
    end if;
  end loop;

  return streak;
end;
$$;

-- List public reading rooms with search and genre filter
create or replace function public.reading_rooms_list(
  p_genre text default null,
  p_limit integer default 20,
  p_offset integer default 0
) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', r.id,
      'name', r.name,
      'about', r.about,
      'isPublic', r.is_public,
      'capacity', r.capacity,
      'genre', r.genre,
      'memberCount', coalesce(m.cnt, 0),
      'bookId', r.book_id,
      'bookTitle', b.title,
      'bookAuthor', b.author,
      'groupId', r.group_id,
      'groupName', g.name,
      'sessionStatus', coalesce(s.status, 'idle'),
      'targetSeconds', coalesce(s.target_seconds, 1500),
      'elapsedSeconds', case
        when s.status = 'running' then s.elapsed_seconds_before_pause + greatest(0, extract(epoch from (now() - coalesce(s.resumed_at, s.started_at)))::integer)
        when s.status = 'paused' then s.elapsed_seconds_before_pause
        when s.status = 'completed' then s.target_seconds
        else 0
      end,
      'createdAt', r.created_at
    ) order by coalesce(m.cnt, 0) desc, r.created_at desc
  ), '[]'::jsonb)
  from public.reading_rooms r
  left join public.books b on b.id = r.book_id
  left join public.groups g on g.id = r.group_id
  left join lateral (
    select count(*) as cnt from public.room_members where room_id = r.id
  ) m on true
  left join lateral (
    select * from public.room_sessions where room_id = r.id order by created_at desc limit 1
  ) s on true
  where r.closed_at is null
    and (r.is_public = true or r.owner_id = (select auth.uid()) or private.is_room_member(r.id) or (r.group_id is not null and private.is_member(r.group_id)))
    and (p_genre is null or p_genre = '' or r.genre = p_genre)
  limit least(coalesce(p_limit, 20), 50)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

-- Reading room home / details
create or replace function public.reading_room_home(p_room_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  r public.reading_rooms;
  b public.books;
  g public.groups;
  s public.room_sessions;
  v_channel_id uuid;
  v_is_host boolean := false;
  v_is_member boolean := false;
  v_members jsonb;
  v_attendance record;
  v_streak integer := 0;
  v_elapsed integer := 0;
begin
  if not private.is_full_reader() or not private.can_access_room(p_room_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  select * into r from public.reading_rooms where id = p_room_id and closed_at is null;
  if not found then
    raise exception 'room_not_found' using errcode = 'P0002';
  end if;

  v_is_host := private.is_room_host(p_room_id);
  v_is_member := private.is_room_member(p_room_id);

  if r.book_id is not null then
    select * into b from public.books where id = r.book_id;
  end if;

  if r.group_id is not null then
    select * into g from public.groups where id = r.group_id;
  end if;

  select id into v_channel_id from public.chat_channels where room_id = p_room_id limit 1;

  -- Active or latest session
  select * into s from public.room_sessions where room_id = p_room_id order by created_at desc limit 1;

  if s.id is not null then
    if s.status = 'running' then
      v_elapsed := s.elapsed_seconds_before_pause + greatest(0, extract(epoch from (now() - coalesce(s.resumed_at, s.started_at)))::integer);
    elsif s.status = 'paused' then
      v_elapsed := s.elapsed_seconds_before_pause;
    elsif s.status = 'completed' then
      v_elapsed := s.target_seconds;
    else
      v_elapsed := 0;
    end if;

    select * into v_attendance from public.room_attendance where session_id = s.id and user_id = reader;
  end if;

  v_streak := public.room_user_streak(reader);

  -- Member participants list with profile & costume
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', rm.user_id,
      'displayName', coalesce(p.display_name, 'Reader'),
      'avatar', p.avatar,
      'costume', cp.equipped_costume,
      'isHost', (rm.user_id = r.owner_id),
      'isMe', (rm.user_id = reader),
      'joinedAt', rm.joined_at,
      'lastSeenAt', rm.last_seen_at
    ) order by (rm.user_id = r.owner_id) desc, rm.joined_at asc
  ), '[]'::jsonb) into v_members
  from public.room_members rm
  left join public.profiles p on p.id = rm.user_id
  left join public.community_profiles cp on cp.user_id = rm.user_id
  where rm.room_id = p_room_id;

  return jsonb_build_object(
    'room', jsonb_build_object(
      'id', r.id,
      'name', r.name,
      'about', r.about,
      'isPublic', r.is_public,
      'capacity', r.capacity,
      'genre', r.genre,
      'inviteCode', case when v_is_host or v_is_member then r.invite_code else null end,
      'bookId', r.book_id,
      'bookTitle', b.title,
      'bookAuthor', b.author,
      'groupId', r.group_id,
      'groupName', g.name,
      'ownerId', r.owner_id,
      'isHost', v_is_host,
      'isMember', v_is_member,
      'createdAt', r.created_at
    ),
    'session', case when s.id is not null then jsonb_build_object(
      'id', s.id,
      'hostId', s.host_id,
      'status', s.status,
      'targetSeconds', s.target_seconds,
      'elapsedSeconds', v_elapsed,
      'startedAt', s.started_at,
      'pausedAt', s.paused_at,
      'completedAt', s.completed_at
    ) else null end,
    'channelId', v_channel_id,
    'members', v_members,
    'attendance', jsonb_build_object(
      'secondsPresent', coalesce(v_attendance.seconds_present, 0),
      'counted', coalesce(v_attendance.counted, false)
    ),
    'weeklyStreak', v_streak
  );
end;
$$;

-- 4. Server-Authoritative Timer & Attendance RPCs --------------------------------

-- Host starts a sprint session
create or replace function public.room_timer_start(p_room_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  s public.room_sessions;
  v_session_id uuid;
begin
  if not private.is_room_host(p_room_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtext('room_timer_' || p_room_id::text));

  select * into s from public.room_sessions where room_id = p_room_id order by created_at desc limit 1;

  if s.id is not null and s.status = 'idle' then
    update public.room_sessions
       set status = 'running',
           started_at = now(),
           resumed_at = null,
           paused_at = null,
           elapsed_seconds_before_pause = 0
     where id = s.id
     returning id into v_session_id;
  else
    insert into public.room_sessions (room_id, host_id, status, target_seconds, started_at)
    values (p_room_id, reader, 'running', coalesce(s.target_seconds, 1500), now())
    returning id into v_session_id;
  end if;

  -- Add all currently present members into attendance for this session
  insert into public.room_attendance (session_id, room_id, user_id, joined_at, last_seen_at, seconds_present, counted)
  select v_session_id, p_room_id, rm.user_id, now(), now(), 0, false
    from public.room_members rm
   where rm.room_id = p_room_id
  on conflict (session_id, user_id) do nothing;

  return jsonb_build_object(
    'ok', true,
    'sessionId', v_session_id,
    'status', 'running',
    'startedAt', now()
  );
end;
$$;

-- Host pauses the sprint session
create or replace function public.room_timer_pause(p_room_id uuid, p_session_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s public.room_sessions;
  curr_elapsed integer := 0;
begin
  if not private.is_room_host(p_room_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtext('room_timer_' || p_room_id::text));

  select * into s from public.room_sessions where id = p_session_id and room_id = p_room_id for update;
  if not found or s.status <> 'running' then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;

  curr_elapsed := s.elapsed_seconds_before_pause + greatest(0, extract(epoch from (now() - coalesce(s.resumed_at, s.started_at)))::integer);

  update public.room_sessions
     set status = 'paused',
         paused_at = now(),
         elapsed_seconds_before_pause = curr_elapsed
   where id = p_session_id;

  return jsonb_build_object(
    'ok', true,
    'sessionId', p_session_id,
    'status', 'paused',
    'elapsedSeconds', curr_elapsed
  );
end;
$$;

-- Host resumes the sprint session
create or replace function public.room_timer_resume(p_room_id uuid, p_session_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s public.room_sessions;
begin
  if not private.is_room_host(p_room_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtext('room_timer_' || p_room_id::text));

  select * into s from public.room_sessions where id = p_session_id and room_id = p_room_id for update;
  if not found or s.status <> 'paused' then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;

  update public.room_sessions
     set status = 'running',
         resumed_at = now(),
         paused_at = null
   where id = p_session_id;

  return jsonb_build_object(
    'ok', true,
    'sessionId', p_session_id,
    'status', 'running',
    'resumedAt', now()
  );
end;
$$;

-- Host completes the sprint session (awards attendance and grants rewards)
create or replace function public.room_timer_complete(p_room_id uuid, p_session_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s public.room_sessions;
  att record;
  v_threshold integer;
  v_counted_count integer := 0;
  v_streak integer := 0;
begin
  if not private.is_room_host(p_room_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtext('room_timer_' || p_room_id::text));

  select * into s from public.room_sessions where id = p_session_id and room_id = p_room_id for update;
  if not found or s.status not in ('running', 'paused') then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;

  update public.room_sessions
     set status = 'completed',
         completed_at = now()
   where id = p_session_id;

  -- 50% attendance threshold (e.g. 750 seconds for 25-min sprint, or minimum 300 seconds)
  v_threshold := greatest(300, (s.target_seconds * 0.5)::integer);

  -- Mark attendees who met threshold as counted
  update public.room_attendance
     set counted = true
   where session_id = p_session_id
     and seconds_present >= v_threshold;

  -- Award rewards to counted participants
  for att in (
    select user_id from public.room_attendance where session_id = p_session_id and counted = true
  ) loop
    v_counted_count := v_counted_count + 1;

    -- Grant 50 XP and 25 points via community ledger
    perform private.community_grant(
      att.user_id,
      'room',
      'room_session:' || p_session_id::text || ':' || att.user_id::text,
      50,
      25
    );

    -- Check weekly streak for costume / badge unlock
    v_streak := public.room_user_streak(att.user_id);
    if v_streak >= 2 then
      -- Unlock scholar costume (Scholar's Cap)
      insert into public.user_costumes (user_id, costume_id)
      values (att.user_id, 'scholar')
      on conflict do nothing;

      -- Award room_regular badge (Room Regular)
      insert into public.user_community_badges (user_id, badge_id)
      values (att.user_id, 'room_regular')
      on conflict do nothing;
    end if;
  end loop;

  return jsonb_build_object(
    'ok', true,
    'sessionId', p_session_id,
    'status', 'completed',
    'completedAt', now(),
    'countedCount', v_counted_count
  );
end;
$$;

-- Heartbeat called by clients periodically to refresh presence and accumulate attendance
create or replace function public.room_heartbeat(p_room_id uuid, p_session_id uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  s public.room_sessions;
  v_delta integer := 0;
  v_seconds integer := 0;
begin
  if not private.is_full_reader() then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;

  update public.room_members
     set last_seen_at = now()
   where room_id = p_room_id and user_id = reader;

  if p_session_id is not null then
    select * into s from public.room_sessions where id = p_session_id and room_id = p_room_id;
    if found and s.status = 'running' then
      insert into public.room_attendance as a (session_id, room_id, user_id, joined_at, last_seen_at, seconds_present, counted)
      values (p_session_id, p_room_id, reader, now(), now(), 15, false)
      on conflict (session_id, user_id) do update set
        seconds_present = least(s.target_seconds, a.seconds_present + greatest(0, least(60, extract(epoch from (now() - a.last_seen_at))::integer))),
        last_seen_at = now()
      returning seconds_present into v_seconds;
    end if;
  end if;

  return jsonb_build_object('ok', true, 'secondsPresent', v_seconds);
end;
$$;

-- Grants
revoke all on function public.create_reading_room(text, text, boolean, integer, uuid, uuid, integer) from public, anon;
grant execute on function public.create_reading_room(text, text, boolean, integer, uuid, uuid, integer) to authenticated;

revoke all on function public.join_reading_room(uuid, text) from public, anon;
grant execute on function public.join_reading_room(uuid, text) to authenticated;

revoke all on function public.leave_reading_room(uuid) from public, anon;
grant execute on function public.leave_reading_room(uuid) to authenticated;

revoke all on function public.reading_rooms_list(text, integer, integer) from public, anon;
grant execute on function public.reading_rooms_list(text, integer, integer) to authenticated;

revoke all on function public.reading_room_home(uuid) from public, anon;
grant execute on function public.reading_room_home(uuid) to authenticated;

revoke all on function public.room_timer_start(uuid) from public, anon;
grant execute on function public.room_timer_start(uuid) to authenticated;

revoke all on function public.room_timer_pause(uuid, uuid) from public, anon;
grant execute on function public.room_timer_pause(uuid, uuid) to authenticated;

revoke all on function public.room_timer_resume(uuid, uuid) from public, anon;
grant execute on function public.room_timer_resume(uuid, uuid) to authenticated;

revoke all on function public.room_timer_complete(uuid, uuid) from public, anon;
grant execute on function public.room_timer_complete(uuid, uuid) to authenticated;

revoke all on function public.room_heartbeat(uuid, uuid) from public, anon;
grant execute on function public.room_heartbeat(uuid, uuid) to authenticated;

revoke all on function public.room_user_streak(uuid) from public, anon;
grant execute on function public.room_user_streak(uuid) to authenticated;
