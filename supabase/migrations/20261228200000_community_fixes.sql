-- Fixes found while testing Community and Professor Bee. Each one is explained where it is.

-- 1. Limits. A spoken answer can cost about Rs 5, so 3,000 a day was far more than we can pay for.
update private.daily_limits set per_reader = 20, everyone = 150 where name = 'tutor_voice';

-- 2. Reading rooms ------------------------------------------------------------------
-- A reader is in the room while their screen keeps saying so, every 15 seconds. Someone who closed the tab stops counting.
create or replace function private.is_here(seen timestamptz) returns boolean
language sql stable set search_path = '' as $$ select seen > now() - interval '3 minutes'; $$;
revoke execute on function private.is_here(timestamptz) from public, anon;
grant execute on function private.is_here(timestamptz) to authenticated;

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
  v_public boolean := coalesce(p_is_public, true);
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

  if p_group_id is not null then
    select * into v_g from public.groups where id = p_group_id;
    if not found or not private.is_member(p_group_id) then
      raise exception 'group_not_found' using errcode = 'P0002';
    end if;
    v_genre := coalesce(v_g.genre, 'general');
    -- A club's room is for the club, so it is not in the public list.
    v_public := false;
  end if;
  if p_book_id is not null then
    -- Only a book the host can open. A public room shows its title to everyone, so there it must be a ready book.
    select * into v_b from public.books b
     where b.id = p_book_id and (b.owner_id is null or b.owner_id = reader or private.can_open_group_book(b.id));
    if not found then
      raise exception 'book_not_found' using errcode = 'P0002';
    end if;
    if v_public and v_b.owner_id is not null then
      raise exception 'private_book' using errcode = '42501';
    end if;
    v_genre := v_b.genre;
  end if;

  perform pg_advisory_xact_lock(hashtext('create_room_' || reader::text));
  if (select count(*) from public.reading_rooms where owner_id = reader and closed_at is null) >= 10 then
    raise exception 'too_many_rooms' using errcode = 'P0001';
  end if;

  insert into public.reading_rooms (owner_id, name, about, is_public, capacity, book_id, group_id, genre)
  values (reader, v_name, v_about, v_public, v_capacity, p_book_id, p_group_id, v_genre)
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

  if not r.is_public and r.group_id is null and r.owner_id <> reader and not private.is_room_member(p_room_id) then
    if p_invite_code is null or btrim(p_invite_code) <> r.invite_code then
      raise exception 'invalid_invite_code' using errcode = '42501';
    end if;
  end if;

  perform pg_advisory_xact_lock(hashtext('room_join_' || p_room_id::text));
  if (select count(*) from public.room_members where room_id = p_room_id and user_id <> reader and private.is_here(last_seen_at)) >= r.capacity then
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

-- Joins with an invite code alone. A reader can't look a private room up before they are in it.
create or replace function public.join_room_by_code(p_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  found_room uuid;
begin
  if not private.is_full_reader() then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  select r.id into found_room from public.reading_rooms r where r.invite_code = lower(btrim(p_code)) and r.closed_at is null;
  if found_room is null then
    raise exception 'room_not_found' using errcode = 'P0002';
  end if;
  perform public.join_reading_room(found_room, lower(btrim(p_code)));
  return found_room;
end;
$$;

-- The host, or an admin of the room's club, closes it for everyone.
create or replace function public.close_reading_room(p_room_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_full_reader() or not private.is_room_host(p_room_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  update public.reading_rooms set closed_at = now() where id = p_room_id and closed_at is null;
  return found;
end;
$$;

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
  from (
    select x.* from public.reading_rooms x
     where x.closed_at is null
       and (x.is_public or x.owner_id = (select auth.uid()) or private.is_room_member(x.id) or (x.group_id is not null and private.is_member(x.group_id)))
       and (p_genre is null or p_genre = '' or x.genre = p_genre)
     order by (select count(*) from public.room_members n where n.room_id = x.id and private.is_here(n.last_seen_at)) desc, x.created_at desc
     limit least(greatest(coalesce(p_limit, 20), 1), 50)
    offset greatest(coalesce(p_offset, 0), 0)
  ) r
  left join public.books b on b.id = r.book_id
  left join public.groups g on g.id = r.group_id
  left join lateral (
    select count(*) as cnt from public.room_members n where n.room_id = r.id and private.is_here(n.last_seen_at)
  ) m on true
  left join lateral (
    select * from public.room_sessions where room_id = r.id order by created_at desc limit 1
  ) s on true;
$$;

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
  where rm.room_id = p_room_id and (rm.user_id = reader or private.is_here(rm.last_seen_at));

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
   where room_id = p_room_id and user_id = reader
     and exists (select 1 from public.reading_rooms r where r.id = p_room_id and r.closed_at is null);
  if not found then
    -- The room was closed, or this reader never joined it, so no reading time is counted.
    return jsonb_build_object('ok', false, 'secondsPresent', 0,
      'closed', not exists (select 1 from public.reading_rooms r where r.id = p_room_id and r.closed_at is null));
  end if;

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

revoke all on function public.join_room_by_code(text), public.close_reading_room(uuid) from public, anon;
grant execute on function public.join_room_by_code(text), public.close_reading_room(uuid) to authenticated;

-- 3. One chat for each club, book and room --------------------------------------------
-- Two people opening a chat at the same moment could each make one, and the conversation split in two.
create unique index if not exists chat_channels_one_group_idx on public.chat_channels (group_id) where kind = 'group';
create unique index if not exists chat_channels_one_book_idx on public.chat_channels (book_id) where kind = 'book';
create unique index if not exists chat_channels_one_room_idx on public.chat_channels (room_id) where kind = 'room';

create or replace function public.get_or_create_group_channel(p_group_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_member(p_group_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  insert into public.chat_channels (kind, group_id) values ('group', p_group_id) on conflict do nothing;
  return (select id from public.chat_channels where kind = 'group' and group_id = p_group_id);
end;
$$;

create or replace function public.get_or_create_book_channel(p_book_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_full_reader() or not exists (select 1 from public.books b where b.id = p_book_id and b.owner_id is null) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  insert into public.chat_channels (kind, book_id) values ('book', p_book_id) on conflict do nothing;
  return (select id from public.chat_channels where kind = 'book' and book_id = p_book_id);
end;
$$;

create or replace function public.open_dm_channel(p_target_user uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
begin
  if not private.is_full_reader() or reader = p_target_user then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if private.is_blocked_between(reader, p_target_user) then
    raise exception 'user_blocked' using errcode = '42501';
  end if;
  insert into public.chat_channels (kind, user1_id, user2_id)
  values ('dm', least(reader, p_target_user), greatest(reader, p_target_user)) on conflict do nothing;
  return (select id from public.chat_channels
           where kind = 'dm' and least(user1_id, user2_id) = least(reader, p_target_user) and greatest(user1_id, user2_id) = greatest(reader, p_target_user));
end;
$$;

create or replace function public.react_chat_message(p_message_id bigint, p_emoji text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  m public.chat_messages;
begin
  select * into m from public.chat_messages where id = p_message_id;
  if not found or not private.can_access_channel(m.channel_id) or not private.chat_can_see(m) or m.deleted_at is not null then
    raise exception 'message_not_found' using errcode = 'P0002';
  end if;

  insert into public.chat_reactions (message_id, user_id, emoji)
  values (p_message_id, reader, p_emoji)
  on conflict do nothing;

  return true;
end;
$$;

-- 4. Quiz battles ---------------------------------------------------------------------
create or replace function public.competition_create_battle(
  p_owner uuid, p_title text, p_about text, p_visibility text, p_genre text, p_starts timestamptz, p_ends timestamptz,
  p_scoring jsonb, p_book uuid, p_chapter integer, p_questions jsonb, p_keys jsonb
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  new_id uuid;
  n integer := jsonb_array_length(p_questions);
  i integer;
begin
  if n not between 3 and 5 or jsonb_array_length(p_keys) <> n or p_visibility not in ('public', 'private') then
    raise exception 'bad_competition' using errcode = '22023';
  end if;
  -- Questions show what a book says, so everyone may only be asked about a ready book.
  if p_visibility = 'public' and exists (select 1 from public.books b where b.id = p_book and b.owner_id is not null) then
    raise exception 'private_book' using errcode = '42501';
  end if;
  new_id := private.competition_make(p_owner, p_title, p_about, 'quiz_battle', p_visibility, p_genre, p_starts, p_ends, p_scoring, null);
  update public.competitions set battle_book_id = p_book, battle_chapter = p_chapter where id = new_id;
  for i in 0 .. n - 1 loop
    insert into private.battle_questions (competition_id, idx, type, question, options, answer, why)
    values (new_id, i, p_questions -> i ->> 'type', p_questions -> i ->> 'question', coalesce(p_questions -> i -> 'options', '[]'::jsonb),
            (p_keys -> i ->> 'answer')::integer, coalesce(p_keys -> i ->> 'why', ''));
  end loop;
  return new_id;
end;
$$;

-- A battle's questions give a chapter away, so readers join once they have reached it.
create or replace function private.battle_needs_reading() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1 from public.competitions c join public.books b on b.id = c.battle_book_id
     where c.id = new.competition_id and c.type = 'quiz_battle' and b.owner_id is null
       and not exists (select 1 from public.library_entries e where e.user_id = new.user_id and e.book_id = b.id and e.furthest_chapter >= c.battle_chapter)
  ) then
    raise exception 'read_first' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke execute on function private.battle_needs_reading() from public, anon, authenticated;
drop trigger if exists battle_needs_reading on public.competition_members;
create trigger battle_needs_reading before insert on public.competition_members
  for each row execute function private.battle_needs_reading();
