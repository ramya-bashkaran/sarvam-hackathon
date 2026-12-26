-- Lives, the 30-minute lock and XP.
-- Every function that changes them takes the reader as an argument and has no grant for readers. Only
-- the server's own functions (quizzes and games, which run with the service role after checking who is
-- asking) call them. A reader can call one function here, and it only reads their own state.

create table private.play_state (
  user_id uuid primary key references auth.users (id) on delete cascade,
  lives smallint not null default 3 check (lives between 0 and 3),
  -- Set exactly when there are no lives left, with the chapter the reader may keep reading.
  locked_until timestamptz,
  locked_book uuid references public.books (id) on delete set null,
  locked_chapter integer check (locked_chapter between 0 and 599),
  check ((lives = 0) = (locked_until is not null))
);
alter table private.play_state enable row level security;

-- Every XP award, one row each. Nothing here is removed except with the reader's account.
create table private.xp_ledger (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  source text not null check (source in ('quiz', 'assessment', 'game')),
  amount integer not null check (amount between 1 and 1000),
  created_at timestamptz not null default now()
);
create index xp_ledger_user_id_idx on private.xp_ledger (user_id, created_at);
alter table private.xp_ledger enable row level security;

-- Games that gave a life or XP today. Kept apart from the games, so removing one gives nothing back.
insert into private.daily_limits values ('game', 6, 200);
create table private.game_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  rewards integer not null default 0,
  primary key (user_id, day)
);
create index game_usage_day_idx on private.game_usage (day);
alter table private.game_usage enable row level security;

-- The reader's state. A lock that has run out is cleared here, and the lives come back.
create function private.settle_play_state(reader uuid) returns private.play_state
language plpgsql security definer set search_path = '' as $$
declare
  st private.play_state;
begin
  insert into private.play_state (user_id) values (reader) on conflict (user_id) do nothing;
  update private.play_state s
  set lives = 3, locked_until = null, locked_book = null, locked_chapter = null
  where s.user_id = reader and s.locked_until <= now();
  select * into st from private.play_state s where s.user_id = reader for update;
  return st;
end;
$$;

-- Takes one life. The last one starts a 30-minute lock. Returns the lives left.
create function private.lose_life(reader uuid, book uuid, chapter integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  st private.play_state := private.settle_play_state(reader);
begin
  if st.lives = 0 then return 0; end if;
  if st.lives = 1 then
    update private.play_state s
    set lives = 0, locked_until = now() + interval '30 minutes', locked_book = book, locked_chapter = chapter
    where s.user_id = reader;
    return 0;
  end if;
  update private.play_state s set lives = s.lives - 1 where s.user_id = reader;
  return st.lives - 1;
end;
$$;

-- Gives one life back, and lifts the lock. False when the reader already has them all.
create function private.restore_life(reader uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  st private.play_state := private.settle_play_state(reader);
begin
  if st.lives >= 3 then return false; end if;
  update private.play_state s
  set lives = s.lives + 1, locked_until = null, locked_book = null, locked_chapter = null
  where s.user_id = reader;
  return true;
end;
$$;

create function private.add_xp(reader uuid, source text, amount integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if amount > 0 then
    insert into private.xp_ledger (user_id, source, amount) values (reader, source, amount);
  end if;
end;
$$;

-- A finished game: one reward, while today's cap allows. Gives a life if one is missing, and XP.
create function private.reward_game(reader uuid, xp integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'Asia/Kolkata')::date;
  most private.daily_limits;
  mine integer;
  everyone integer;
  gave boolean;
begin
  perform pg_advisory_xact_lock(hashtext('readora_games'));
  select * into strict most from private.daily_limits l where l.name = 'game';
  select coalesce(sum(u.rewards) filter (where u.user_id = reader), 0), coalesce(sum(u.rewards), 0)
  into mine, everyone from private.game_usage u where u.day = today;
  if mine >= most.per_reader or everyone >= most.everyone then
    return jsonb_build_object('life', false, 'xp', 0, 'capped', true);
  end if;
  insert into private.game_usage as u (user_id, day, rewards) values (reader, today, 1)
  on conflict (user_id, day) do update set rewards = u.rewards + 1;
  gave := private.restore_life(reader);
  perform private.add_xp(reader, 'game', xp);
  return jsonb_build_object('life', gave, 'xp', xp, 'capped', false);
end;
$$;

-- What a reader may see: their own lives, how long the lock has left, and their XP.
create function private.read_play_state() returns table (
  lives_left integer, is_locked boolean, seconds_left integer, locked_book uuid, locked_chapter integer, total_xp bigint
)
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  st private.play_state;
begin
  if reader is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  st := private.settle_play_state(reader);
  return query select
    st.lives::integer, st.locked_until is not null,
    coalesce(ceil(extract(epoch from st.locked_until - now()))::integer, 0),
    st.locked_book, st.locked_chapter,
    (select coalesce(sum(x.amount), 0)::bigint from private.xp_ledger x where x.user_id = reader);
end;
$$;

revoke execute on function
  private.settle_play_state(uuid), private.lose_life(uuid, uuid, integer), private.restore_life(uuid),
  private.add_xp(uuid, text, integer), private.reward_game(uuid, integer), private.read_play_state()
from public;
grant execute on function private.read_play_state() to authenticated;

create function public.read_play_state() returns table (
  lives_left integer, is_locked boolean, seconds_left integer, locked_book uuid, locked_chapter integer, total_xp bigint
)
language sql security invoker set search_path = '' as $$ select * from private.read_play_state(); $$;
revoke execute on function public.read_play_state() from public, anon;
grant execute on function public.read_play_state() to authenticated;
