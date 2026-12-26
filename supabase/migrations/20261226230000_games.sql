-- Mini-games that win lives back. The server keeps each game's solution here and decides if it was won.
-- Readers can't read or write this table. These functions have no grant for readers and run only from the
-- server with the service role, after it has checked who is asking and checked the reader's result.

create table private.game_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  game text not null check (game in ('memory', 'guess', 'ladder')),
  -- What the server needs to check a result. It never goes to the browser.
  solution jsonb not null check (octet_length(solution::text) <= 20000),
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index game_sessions_user_id_idx on private.game_sessions (user_id, created_at);
alter table private.game_sessions enable row level security;

-- Starts a game and keeps its solution. A reader may start only so many games an hour.
create function public.game_start(reader uuid, kind text, answer jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  made uuid;
begin
  if kind not in ('memory', 'guess', 'ladder') then
    raise exception 'invalid_game' using errcode = 'P0001';
  end if;
  delete from private.game_sessions s where s.user_id = reader and s.created_at < now() - interval '1 day';
  if (select count(*) from private.game_sessions s where s.user_id = reader and s.created_at > now() - interval '1 hour') >= 30 then
    raise exception 'too_many_games' using errcode = 'P0001';
  end if;
  insert into private.game_sessions (user_id, game, solution) values (reader, kind, answer) returning id into made;
  return made;
end;
$$;

-- The solution of a reader's own game that is still open, for checking a move or a result.
create function public.game_key(reader uuid, sid uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  found_key jsonb;
begin
  select jsonb_build_object('game', s.game, 'solution', s.solution) into found_key
  from private.game_sessions s
  where s.id = sid and s.user_id = reader and s.finished_at is null and s.created_at > now() - interval '2 hours';
  if found_key is null then
    raise exception 'game_not_found' using errcode = 'P0002';
  end if;
  return found_key;
end;
$$;

-- Ends a game the server has checked and found won. A game ends once, and not sooner than it can be played.
-- Returns what the reward gave: a life, XP, or nothing when the day's limit is used up.
create function public.game_finish(reader uuid, sid uuid, min_seconds integer, xp integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s private.game_sessions;
begin
  if xp not between 0 and 50 or min_seconds not between 0 and 600 then
    raise exception 'invalid_result' using errcode = 'P0001';
  end if;
  select * into s from private.game_sessions g where g.id = sid and g.user_id = reader for update;
  if not found or s.created_at <= now() - interval '2 hours' then
    raise exception 'game_not_found' using errcode = 'P0002';
  end if;
  if s.finished_at is not null then
    raise exception 'game_done' using errcode = 'P0001';
  end if;
  if s.created_at > now() - make_interval(secs => min_seconds) then
    raise exception 'too_fast' using errcode = 'P0001';
  end if;
  update private.game_sessions g set finished_at = now() where g.id = sid;
  return private.reward_game(reader, xp);
end;
$$;

revoke execute on function
  public.game_start(uuid, text, jsonb), public.game_key(uuid, uuid), public.game_finish(uuid, uuid, integer, integer)
from public, anon, authenticated;
grant execute on function
  public.game_start(uuid, text, jsonb), public.game_key(uuid, uuid), public.game_finish(uuid, uuid, integer, integer)
to service_role;
