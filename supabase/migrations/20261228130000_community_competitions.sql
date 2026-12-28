-- Community competitions: individual, club vs club, quiz battle, weekly league, reading marathon and
-- mystery tournament. Every point comes from a real event recorded by the database. The browser never
-- sends a score. Points are written by private.competition_add, which checks the window, the member,
-- the daily caps and the minimum gap, and which never counts the same source key twice.
-- Competitions end lazily: the first reader to look after the end time closes them (no scheduler).

-- 1. Tables -----------------------------------------------------------------------

create table if not exists public.competitions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 3 and 80),
  about text not null default '' check (char_length(about) <= 400),
  type text not null check (type in ('individual', 'club', 'quiz_battle', 'weekly_league', 'marathon', 'mystery_tournament')),
  visibility text not null default 'public' check (visibility in ('public', 'private')),
  genre text not null default 'general' check (genre in ('general', 'scifi', 'fantasy', 'romance', 'horror', 'children', 'study', 'mystery', 'history')),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  scoring jsonb not null,
  status text not null default 'open' check (status in ('open', 'finished')),
  finalised_at timestamptz,
  battle_book_id uuid references public.books (id) on delete set null,
  battle_chapter integer check (battle_chapter >= 0),
  created_at timestamptz not null default now(),
  check (ends_at > starts_at + interval '59 minutes' and ends_at <= starts_at + interval '31 days')
);
create index if not exists competitions_open_end_idx on public.competitions (ends_at) where status = 'open';
create index if not exists competitions_browse_idx on public.competitions (visibility, status, ends_at);
create index if not exists competitions_genre_idx on public.competitions (genre) where visibility = 'public';
create index if not exists competitions_owner_idx on public.competitions (owner_id);

-- The scoring config is a small object of whole numbers: points per event kind, plus the quiz battle's speed bonus.
create or replace function private.scoring_ok(s jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(s) = 'object' and not exists (
    select 1 from jsonb_each(s) e
     where e.key not in ('chapter', 'quiz', 'mystery', 'room', 'battle', 'speed')
        or jsonb_typeof(e.value) <> 'number'
        or e.value::text !~ '^[0-9]{1,3}$'
        or e.value::text::integer > 200
  );
$$;
alter table public.competitions drop constraint if exists competitions_scoring_ok;
alter table public.competitions add constraint competitions_scoring_ok check (private.scoring_ok(scoring));

create table if not exists public.competition_teams (
  competition_id uuid not null references public.competitions (id) on delete cascade,
  group_id uuid not null references public.groups (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (competition_id, group_id)
);

create table if not exists public.competition_members (
  competition_id uuid not null references public.competitions (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  group_id uuid references public.groups (id) on delete cascade,
  joined_at timestamptz not null default now(),
  disqualified_at timestamptz,
  primary key (competition_id, user_id)
);
create index if not exists competition_members_user_idx on public.competition_members (user_id);

create table if not exists public.competition_invites (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions (id) on delete cascade,
  inviter_id uuid not null references auth.users (id) on delete cascade,
  invitee_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  unique (competition_id, invitee_id),
  check (inviter_id <> invitee_id)
);
create index if not exists competition_invites_invitee_idx on public.competition_invites (invitee_id) where status = 'pending';

-- Each real event, once. The source key says which one it was.
create table if not exists public.competition_events (
  id bigint generated always as identity primary key,
  competition_id uuid not null references public.competitions (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('chapter', 'quiz', 'mystery', 'room', 'battle')),
  source_key text not null check (char_length(source_key) between 1 and 200),
  points integer not null check (points > 0),
  day date not null default private.today(),
  created_at timestamptz not null default now(),
  unique (competition_id, user_id, source_key)
);
create index if not exists competition_events_day_idx on public.competition_events (competition_id, user_id, kind, day);

create table if not exists public.competition_scores (
  competition_id uuid not null references public.competitions (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  points integer not null default 0 check (points >= 0),
  events integer not null default 0 check (events >= 0),
  last_event_at timestamptz,
  primary key (competition_id, user_id)
);

-- Events that were refused, for the owner to review.
create table if not exists public.competition_flags (
  id bigint generated always as identity primary key,
  competition_id uuid not null references public.competitions (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  reason text not null check (reason in ('daily_cap', 'too_fast')),
  day date not null default private.today(),
  created_at timestamptz not null default now(),
  unique (competition_id, user_id, reason, day)
);

-- One row for each reader (or, in a club competition, each club) when it ends.
create table if not exists public.competition_results (
  id bigint generated always as identity primary key,
  competition_id uuid not null references public.competitions (id) on delete cascade,
  user_id uuid references auth.users (id) on delete cascade,
  group_id uuid references public.groups (id) on delete cascade,
  rank integer not null check (rank >= 1),
  points integer not null check (points >= 0),
  reward_xp integer not null default 0,
  reward_points integer not null default 0,
  created_at timestamptz not null default now(),
  check ((user_id is null) <> (group_id is null))
);
create unique index if not exists competition_results_user_idx on public.competition_results (competition_id, user_id) where user_id is not null;
create unique index if not exists competition_results_group_idx on public.competition_results (competition_id, group_id) where group_id is not null;

-- Quiz battle questions, with their answers. They stay in the private schema and are served one at a time.
create table if not exists private.battle_questions (
  competition_id uuid not null references public.competitions (id) on delete cascade,
  idx integer not null check (idx >= 0),
  type text not null,
  question text not null,
  options jsonb not null,
  answer integer not null,
  why text not null default '',
  primary key (competition_id, idx)
);
create table if not exists private.battle_answers (
  competition_id uuid not null references public.competitions (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  idx integer not null,
  served_at timestamptz not null default now(),
  answered_at timestamptz,
  choice integer,
  correct boolean,
  points integer not null default 0,
  primary key (competition_id, user_id, idx)
);

-- 2. Competition channel: the results announcement and a chat for the people in it ---------------

alter table public.chat_channels add column if not exists competition_id uuid references public.competitions (id) on delete cascade;
alter table public.chat_channels drop constraint if exists chat_channels_kind_check;
alter table public.chat_channels add constraint chat_channels_kind_check check (kind in ('group', 'book', 'room', 'dm', 'competition'));
alter table public.chat_channels drop constraint if exists chat_channels_check;
alter table public.chat_channels add constraint chat_channels_check check (
  (kind = 'group' and group_id is not null) or
  (kind = 'book' and book_id is not null) or
  (kind = 'room' and room_id is not null) or
  (kind = 'competition' and competition_id is not null) or
  (kind = 'dm' and user1_id is not null and user2_id is not null and user1_id <> user2_id)
);
create unique index if not exists chat_channels_competition_idx on public.chat_channels (competition_id) where kind = 'competition';

-- 3. Access --------------------------------------------------------------------------

create or replace function private.can_see_competition(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_full_reader() and exists (
    select 1 from public.competitions c
     where c.id = p_id and (
       c.visibility = 'public'
       or c.owner_id = (select auth.uid())
       or exists (select 1 from public.competition_members m where m.competition_id = c.id and m.user_id = (select auth.uid()))
       or exists (select 1 from public.competition_invites i where i.competition_id = c.id and i.invitee_id = (select auth.uid()) and i.status = 'pending')
     )
  );
$$;

create or replace function private.can_access_channel(this_channel uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.chat_channels c
    where c.id = this_channel and (
      (c.kind = 'group' and private.is_member(c.group_id)) or
      (c.kind = 'book' and private.is_full_reader()) or
      (c.kind = 'room' and private.is_full_reader() and private.can_access_room(c.room_id)) or
      (c.kind = 'competition' and private.can_see_competition(c.competition_id)) or
      (c.kind = 'dm' and (c.user1_id = (select auth.uid()) or c.user2_id = (select auth.uid()))
        and not private.is_blocked_between(c.user1_id, c.user2_id))
    )
  );
$$;

alter table public.competitions enable row level security;
alter table public.competition_teams enable row level security;
alter table public.competition_members enable row level security;
alter table public.competition_invites enable row level security;
alter table public.competition_events enable row level security;
alter table public.competition_scores enable row level security;
alter table public.competition_flags enable row level security;
alter table public.competition_results enable row level security;

drop policy if exists "Readers see competitions they can open" on public.competitions;
create policy "Readers see competitions they can open" on public.competitions for select to authenticated using (private.can_see_competition(id));
drop policy if exists "Readers see teams" on public.competition_teams;
create policy "Readers see teams" on public.competition_teams for select to authenticated using (private.can_see_competition(competition_id));
drop policy if exists "Readers see entrants" on public.competition_members;
create policy "Readers see entrants" on public.competition_members for select to authenticated using (private.can_see_competition(competition_id));
drop policy if exists "Inviter and invitee see invites" on public.competition_invites;
create policy "Inviter and invitee see invites" on public.competition_invites for select to authenticated
  using (inviter_id = (select auth.uid()) or invitee_id = (select auth.uid()));
drop policy if exists "Readers see their own events" on public.competition_events;
create policy "Readers see their own events" on public.competition_events for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "Readers see scores" on public.competition_scores;
create policy "Readers see scores" on public.competition_scores for select to authenticated using (private.can_see_competition(competition_id));
drop policy if exists "Owners see flags" on public.competition_flags;
create policy "Owners see flags" on public.competition_flags for select to authenticated
  using (exists (select 1 from public.competitions c where c.id = competition_id and c.owner_id = (select auth.uid())));
drop policy if exists "Readers see results" on public.competition_results;
create policy "Readers see results" on public.competition_results for select to authenticated using (private.can_see_competition(competition_id));

revoke all on public.competitions, public.competition_teams, public.competition_members, public.competition_invites,
  public.competition_events, public.competition_scores, public.competition_flags, public.competition_results from anon, authenticated;
grant select on public.competitions, public.competition_teams, public.competition_members, public.competition_invites,
  public.competition_events, public.competition_scores, public.competition_flags, public.competition_results to authenticated;
grant all on public.competitions, public.competition_teams, public.competition_members, public.competition_invites,
  public.competition_events, public.competition_scores, public.competition_flags, public.competition_results to service_role;
revoke all on private.battle_questions, private.battle_answers from anon, authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'competition_scores') then
    alter publication supabase_realtime add table public.competition_scores;
  end if;
end $$;

-- 4. Scoring ------------------------------------------------------------------------
-- These match lib/community/scoring.ts. Change both together.

create or replace function private.scoring_keys(p_type text) returns text[]
language sql immutable set search_path = '' as $$
  select case p_type
    when 'marathon' then array['chapter']
    when 'mystery_tournament' then array['mystery']
    when 'quiz_battle' then array['battle', 'speed']
    else array['chapter', 'quiz', 'mystery', 'room']
  end;
$$;

create or replace function private.default_scoring(p_type text) returns jsonb
language sql immutable set search_path = '' as $$
  select case p_type
    when 'marathon' then '{"chapter": 10}'::jsonb
    when 'mystery_tournament' then '{"mystery": 50}'::jsonb
    when 'quiz_battle' then '{"battle": 100, "speed": 50}'::jsonb
    else '{"chapter": 10, "quiz": 20, "mystery": 30, "room": 25}'::jsonb
  end;
$$;

create or replace function private.event_points(p_scoring jsonb, p_kind text) returns integer
language sql immutable set search_path = '' as $$
  select coalesce((p_scoring ->> p_kind)::integer, 0);
$$;

-- A right answer earns the base, plus a bonus that shrinks to nothing over 20 seconds. A wrong or late one earns nothing.
create or replace function private.battle_points(p_scoring jsonb, p_correct boolean, p_ms integer) returns integer
language sql immutable set search_path = '' as $$
  select case when not p_correct or p_ms > 30000 then 0
    else coalesce((p_scoring ->> 'battle')::integer, 0)
       + round(coalesce((p_scoring ->> 'speed')::integer, 0) * greatest(0, 20000 - greatest(p_ms, 0)) / 20000.0)::integer
  end;
$$;

-- Per day and per competition, the most one reader can earn from each kind of event.
create or replace function private.competition_cap(p_kind text) returns integer
language sql immutable set search_path = '' as $$
  select case p_kind when 'chapter' then 20 when 'quiz' then 5 when 'mystery' then 1 when 'room' then 4 else null end;
$$;

-- 5. Events -------------------------------------------------------------------------

create or replace function private.competition_flag(p_comp uuid, p_user uuid, p_reason text) returns void
language sql security definer set search_path = '' as $$
  insert into public.competition_flags (competition_id, user_id, reason) values (p_comp, p_user, p_reason) on conflict do nothing;
$$;

-- Counts one event for one reader in one competition, if all the rules agree. Returns whether it counted.
create or replace function private.competition_add(p_comp uuid, p_user uuid, p_kind text, p_source text, p_points integer) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  c public.competitions;
  m public.competition_members;
  cap integer := private.competition_cap(p_kind);
  used integer;
  last_one timestamptz;
  saved bigint;
begin
  if p_points is null or p_points <= 0 then
    return false;
  end if;
  select * into c from public.competitions where id = p_comp;
  if not found or c.status <> 'open' or now() < c.starts_at or now() >= c.ends_at then
    return false;
  end if;
  -- The member row is locked, so two events at once cannot slip past a cap.
  select * into m from public.competition_members where competition_id = p_comp and user_id = p_user for update;
  if not found or m.disqualified_at is not null or m.joined_at > now() then
    return false;
  end if;
  if cap is not null then
    select count(*) into used from public.competition_events e
     where e.competition_id = p_comp and e.user_id = p_user and e.kind = p_kind and e.day = private.today();
    if used >= cap then
      perform private.competition_flag(p_comp, p_user, 'daily_cap');
      return false;
    end if;
  end if;
  if p_kind = 'chapter' then
    select max(e.created_at) into last_one from public.competition_events e
     where e.competition_id = p_comp and e.user_id = p_user and e.kind = 'chapter';
    if last_one is not null and last_one > now() - interval '60 seconds' then
      perform private.competition_flag(p_comp, p_user, 'too_fast');
      return false;
    end if;
  end if;

  insert into public.competition_events (competition_id, user_id, kind, source_key, points)
  values (p_comp, p_user, p_kind, p_source, p_points)
  on conflict (competition_id, user_id, source_key) do nothing
  returning id into saved;
  if saved is null then
    return false;
  end if;
  insert into public.competition_scores as s (competition_id, user_id, points, events, last_event_at)
  values (p_comp, p_user, p_points, 1, now())
  on conflict (competition_id, user_id) do update set points = s.points + excluded.points, events = s.events + 1, last_event_at = now();
  return true;
end;
$$;

-- A real event from reading, a quiz, a mystery or a room. It counts in every competition the reader is in right now.
create or replace function private.competition_feed(p_user uuid, p_kind text, p_source text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c record;
begin
  if p_user is null or p_kind not in ('chapter', 'quiz', 'mystery', 'room') then
    return;
  end if;
  for c in
    select x.id, x.scoring
      from public.competitions x
      join public.competition_members m on m.competition_id = x.id and m.user_id = p_user and m.disqualified_at is null
     where x.status = 'open' and now() >= x.starts_at and now() < x.ends_at
     order by x.id
  loop
    perform private.competition_add(c.id, p_user, p_kind, p_source, private.event_points(c.scoring, p_kind));
  end loop;
end;
$$;

-- The single event sink for quests also feeds competitions. A competition problem never stops a quest.
create or replace function private.quest_event(p_user uuid, p_event text, p_source text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  today date := private.today();
  saved bigint;
  inst record;
  mine integer;
  total integer;
begin
  if p_user is null or p_event not in ('chapter_completed', 'quiz_completed', 'room_session', 'helpful_discussion') then
    return;
  end if;
  -- Guests earn nothing. (Server jobs have no signed-in reader, and only act for full readers.)
  if (select auth.uid()) = p_user and not private.is_full_reader() then
    return;
  end if;
  if p_event = 'helpful_discussion'
     and (select count(*) from public.quest_events e where e.user_id = p_user and e.event_type = p_event and e.day = today) >= 3 then
    return;
  end if;

  insert into public.quest_events (user_id, event_type, source_key)
  values (p_user, p_event, p_source)
  on conflict (user_id, source_key) do nothing
  returning id into saved;
  if saved is null then
    return;
  end if;

  begin
    perform private.competition_feed(
      p_user,
      case p_event when 'chapter_completed' then 'chapter' when 'quiz_completed' then 'quiz' when 'room_session' then 'room' end,
      p_source);
  exception when others then
    null;
  end;

  perform private.quest_ensure(p_user);

  for inst in
    select i.id, t.audience, t.goal, t.member_cap
      from public.quest_instances i
      join public.quest_templates t on t.id = i.template_id
     where t.active and t.event_type = p_event and i.completed_at is null
       and today between i.starts_on and i.ends_on
       and (i.user_id = p_user
            or exists (select 1 from public.group_members m where m.group_id = i.group_id and m.user_id = p_user and m.removed_at is null))
     order by i.id
       for update of i
  loop
    if inst.audience = 'team' then
      select p.contribution into mine from public.quest_progress p where p.instance_id = inst.id and p.user_id = p_user;
      if coalesce(mine, 0) >= inst.member_cap then
        continue;
      end if;
    end if;

    insert into public.quest_progress as p (instance_id, user_id, contribution)
    values (inst.id, p_user, 1)
    on conflict (instance_id, user_id) do update set contribution = p.contribution + 1;

    update public.quest_instances set progress = progress + 1 where id = inst.id returning progress into total;
    if total >= inst.goal then
      perform private.quest_complete(inst.id);
    end if;
  end loop;
end;
$$;

-- A solved mystery counts for mystery tournaments too.
create or replace function private.mystery_win(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  ch public.mystery_challenges;
  reward record;
  paid jsonb;
begin
  select * into ch from public.mystery_challenges where id = p_id;
  select * into reward from private.mystery_reward(ch.difficulty, ch.hints_used);
  paid := private.community_grant(ch.user_id, 'mystery', 'mystery:' || ch.id::text, reward.xp, reward.points);
  update public.mystery_challenges
     set status = 'solved', completed_at = now(),
         xp_granted = coalesce((paid ->> 'xp')::integer, 0),
         points_granted = coalesce((paid ->> 'points')::integer, 0)
   where id = p_id;
  if (select count(*) from public.mystery_challenges s where s.user_id = ch.user_id and s.status = 'solved') >= 10 then
    insert into public.user_costumes (user_id, costume_id) values (ch.user_id, 'detective') on conflict do nothing;
    insert into public.user_community_badges (user_id, badge_id) values (ch.user_id, 'mystery_master') on conflict do nothing;
  end if;
  begin
    perform private.competition_feed(ch.user_id, 'mystery', 'mystery:' || ch.id::text);
  exception when others then
    null;
  end;
end;
$$;

-- 6. Boards and finishing -------------------------------------------------------------
-- Ties share a rank (1, 1, 3). A club competition ranks clubs by the sum of their members' points.

create or replace function private.competition_board(p_id uuid) returns table (user_id uuid, group_id uuid, points integer, last_at timestamptz, rank integer)
language sql stable security definer set search_path = '' as $$
  select null::uuid, tm.group_id, coalesce(sum(s.points), 0)::integer, max(s.last_event_at),
         (rank() over (order by coalesce(sum(s.points), 0) desc))::integer
    from public.competition_teams tm
    left join public.competition_members m on m.competition_id = tm.competition_id and m.group_id = tm.group_id and m.disqualified_at is null
    left join public.competition_scores s on s.competition_id = m.competition_id and s.user_id = m.user_id
   where tm.competition_id = p_id and (select type from public.competitions where id = p_id) = 'club'
   group by tm.group_id
  union all
  select m.user_id, null::uuid, coalesce(s.points, 0), s.last_event_at,
         (rank() over (order by coalesce(s.points, 0) desc))::integer
    from public.competition_members m
    left join public.competition_scores s on s.competition_id = m.competition_id and s.user_id = m.user_id
   where m.competition_id = p_id and m.disqualified_at is null and (select type from public.competitions where id = p_id) <> 'club';
$$;

-- Closes one finished competition: writes the results, pays the rewards and posts the announcement. It runs once.
create or replace function private.competition_finalise(p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  c public.competitions;
  subject record;
  person record;
  entrants integer;
  r_xp integer;
  r_pts integer;
  paid jsonb;
  channel uuid;
  winners text;
  winner_names text[];
begin
  select * into c from public.competitions where id = p_id for update;
  if not found or c.status <> 'open' or c.ends_at > now() then
    return false;
  end if;
  select count(*) into entrants from private.competition_board(p_id);

  for subject in select * from private.competition_board(p_id) order by rank, last_at nulls last loop
    -- A competition of one has no winner, and nobody is paid for scoring nothing.
    if entrants >= 2 and subject.points > 0 then
      r_xp := case when subject.rank = 1 then 150 when subject.rank <= 3 then 80 else 20 end;
      r_pts := case when subject.rank = 1 then 75 when subject.rank <= 3 then 40 else 10 end;
    else
      r_xp := 0;
      r_pts := 0;
    end if;
    insert into public.competition_results (competition_id, user_id, group_id, rank, points, reward_xp, reward_points)
    values (p_id, subject.user_id, subject.group_id, subject.rank, subject.points, r_xp, r_pts);

    if r_xp > 0 then
      for person in
        select m.user_id from public.competition_members m
          left join public.competition_scores s on s.competition_id = m.competition_id and s.user_id = m.user_id
         where m.competition_id = p_id and m.disqualified_at is null
           and ((subject.user_id is not null and m.user_id = subject.user_id)
             or (subject.group_id is not null and m.group_id = subject.group_id and coalesce(s.points, 0) > 0))
      loop
        paid := private.community_grant(person.user_id, 'competition', 'competition:' || p_id::text, r_xp, r_pts);
        if subject.rank = 1 then
          insert into public.user_costumes (user_id, costume_id) values (person.user_id, 'crown') on conflict do nothing;
        end if;
        if subject.rank <= 3 then
          insert into public.user_community_badges (user_id, badge_id) values (person.user_id, 'podium_finisher') on conflict do nothing;
        end if;
      end loop;
    end if;
  end loop;

  update public.competitions set status = 'finished', finalised_at = now() where id = p_id;

  select coalesce(array_agg(coalesce(pr.display_name, g.name) order by r.id), '{}') into winner_names
    from public.competition_results r
    left join public.profiles pr on pr.id = r.user_id
    left join public.groups g on g.id = r.group_id
   where r.competition_id = p_id and r.rank = 1 and r.reward_xp > 0;
  winners := case when cardinality(winner_names) = 0 then 'No winner this time.'
                  else 'Winner: ' || array_to_string(winner_names, ', ') || '.' end;
  insert into public.chat_channels (kind, competition_id) values ('competition', p_id)
  on conflict (competition_id) where kind = 'competition' do nothing returning id into channel;
  if channel is not null then
    insert into public.chat_messages (channel_id, user_id, body)
    values (channel, c.owner_id, left('Results are in for "' || c.title || '". ' || winners, 2000));
  end if;
  return true;
end;
$$;

-- The first reader to look after the end time closes finished competitions, a few at a time.
create or replace function private.competitions_settle() returns void
language plpgsql security definer set search_path = '' as $$
declare
  due record;
begin
  for due in
    select id from public.competitions where status = 'open' and ends_at <= now() order by ends_at limit 5 for update skip locked
  loop
    perform private.competition_finalise(due.id);
  end loop;
end;
$$;

-- 7. Entering ---------------------------------------------------------------------------

create or replace function private.competition_enter(p_id uuid, p_user uuid, p_group uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c public.competitions;
  v_group uuid := null;
begin
  select * into c from public.competitions where id = p_id for update;
  if not found then
    raise exception 'competition_not_found' using errcode = 'P0002';
  end if;
  if c.status <> 'open' or c.ends_at <= now() then
    raise exception 'competition_closed' using errcode = '22023';
  end if;
  if exists (select 1 from public.competition_members where competition_id = p_id and user_id = p_user) then
    return;
  end if;
  if (select count(*) from public.competition_members where competition_id = p_id) >= 200 then
    raise exception 'competition_full' using errcode = '22023';
  end if;

  if c.type = 'club' then
    if p_group is null or not exists (select 1 from public.group_members gm where gm.group_id = p_group and gm.user_id = p_user and gm.removed_at is null) then
      raise exception 'not_in_club' using errcode = '42501';
    end if;
    if not exists (select 1 from public.competition_teams where competition_id = p_id and group_id = p_group) then
      if not exists (
        select 1 from public.group_members gm join public.groups g on g.id = gm.group_id
         where gm.group_id = p_group and gm.user_id = p_user and gm.removed_at is null and (gm.role = 'admin' or g.owner_id = p_user)
      ) then
        raise exception 'club_not_entered' using errcode = '42501';
      end if;
      if (select count(*) from public.competition_teams where competition_id = p_id) >= 8 then
        raise exception 'too_many_teams' using errcode = '22023';
      end if;
      insert into public.competition_teams (competition_id, group_id) values (p_id, p_group);
    end if;
    v_group := p_group;
  end if;
  insert into public.competition_members (competition_id, user_id, group_id) values (p_id, p_user, v_group);
end;
$$;

-- Makes a competition and enters its owner. Both the reader's and the quiz battle's route end up here.
create or replace function private.competition_make(
  p_owner uuid, p_title text, p_about text, p_type text, p_visibility text, p_genre text,
  p_starts timestamptz, p_ends timestamptz, p_scoring jsonb, p_group uuid
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_start timestamptz := coalesce(p_starts, now());
  v_end timestamptz := p_ends;
  v_scoring jsonb;
  new_id uuid;
begin
  if p_type not in ('individual', 'club', 'quiz_battle', 'weekly_league', 'marathon', 'mystery_tournament') then
    raise exception 'bad_competition' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_title, ''))) not between 3 and 80 or char_length(coalesce(p_about, '')) > 400 then
    raise exception 'bad_competition' using errcode = '22023';
  end if;
  if p_type = 'weekly_league' then
    -- Always a whole week, Monday to Monday in India, starting this week or the next.
    v_start := (date_trunc('week', (v_start at time zone 'Asia/Kolkata')) at time zone 'Asia/Kolkata');
    if v_start + interval '7 days' <= now() then
      v_start := v_start + interval '7 days';
    end if;
    v_end := v_start + interval '7 days';
  end if;
  if v_end is null or (p_type <> 'weekly_league' and v_start < now() - interval '5 minutes') or v_start > now() + interval '60 days'
     or v_end < v_start + interval '1 hour' or v_end > v_start + interval '31 days' then
    raise exception 'bad_dates' using errcode = '22023';
  end if;
  if (select count(*) from public.competitions where owner_id = p_owner and status = 'open') >= 5 then
    raise exception 'too_many_competitions' using errcode = '22023';
  end if;
  if p_type = 'club' and (p_group is null or not exists (
    select 1 from public.group_members gm join public.groups g on g.id = gm.group_id
     where gm.group_id = p_group and gm.user_id = p_owner and gm.removed_at is null and (gm.role = 'admin' or g.owner_id = p_owner)
  )) then
    raise exception 'club_not_entered' using errcode = '42501';
  end if;

  -- Only the points that fit the type are kept, and at least one has to be worth something.
  select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) into v_scoring
    from jsonb_each(coalesce(p_scoring, private.default_scoring(p_type))) e
   where e.key = any (private.scoring_keys(p_type));
  if not private.scoring_ok(v_scoring)
     or (select coalesce(sum((e.value::text)::integer), 0) from jsonb_each(v_scoring) e where e.key <> 'speed') <= 0 then
    raise exception 'bad_scoring' using errcode = '22023';
  end if;

  insert into public.competitions (owner_id, title, about, type, visibility, genre, starts_at, ends_at, scoring)
  values (p_owner, btrim(p_title), coalesce(p_about, ''), p_type, p_visibility, coalesce(p_genre, 'general'), v_start, v_end, v_scoring)
  returning id into new_id;
  perform private.competition_enter(new_id, p_owner, p_group);
  return new_id;
end;
$$;

-- 8. Reader RPCs -----------------------------------------------------------------------

create or replace function public.competition_create(
  p_title text, p_about text, p_type text, p_visibility text, p_genre text,
  p_starts timestamptz, p_ends timestamptz, p_scoring jsonb, p_group uuid
) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_full_reader() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_type = 'quiz_battle' then
    raise exception 'use_battle' using errcode = '22023';
  end if;
  if p_visibility not in ('public', 'private') then
    raise exception 'bad_competition' using errcode = '22023';
  end if;
  return private.competition_make((select auth.uid()), p_title, p_about, p_type, p_visibility, p_genre, p_starts, p_ends, p_scoring, p_group);
end;
$$;

-- Server only: a quiz battle with its questions, made in one step so a battle never exists without them.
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

create or replace function public.competition_join(p_id uuid, p_group uuid default null) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  c public.competitions;
begin
  if not private.is_full_reader() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  perform private.competitions_settle();
  select * into c from public.competitions where id = p_id;
  if not found or not private.can_see_competition(p_id) then
    raise exception 'competition_not_found' using errcode = 'P0002';
  end if;
  -- A private competition is joined only by accepting an invitation.
  if c.visibility = 'private' and c.owner_id <> (select auth.uid()) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  perform private.competition_enter(p_id, (select auth.uid()), p_group);
  return true;
end;
$$;

create or replace function public.competition_invite(p_id uuid, p_user uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  c public.competitions;
begin
  if not private.is_full_reader() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into c from public.competitions where id = p_id;
  if not found or c.owner_id <> reader then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if c.status <> 'open' or c.ends_at <= now() then
    raise exception 'competition_closed' using errcode = '22023';
  end if;
  if p_user is null or p_user = reader or private.is_blocked_between(reader, p_user)
     or not exists (
       select 1 from public.group_members mine
         join public.group_members other on other.group_id = mine.group_id and other.user_id = p_user and other.removed_at is null
        where mine.user_id = reader and mine.removed_at is null
     ) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if exists (select 1 from public.competition_members where competition_id = p_id and user_id = p_user) then
    return false;
  end if;
  insert into public.competition_invites (competition_id, inviter_id, invitee_id)
  values (p_id, reader, p_user)
  on conflict (competition_id, invitee_id) do update set status = 'pending', created_at = now(), responded_at = null
    where public.competition_invites.status = 'declined';
  return true;
end;
$$;

create or replace function public.competition_respond(p_invite uuid, p_accept boolean, p_group uuid default null) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  inv public.competition_invites;
begin
  if not private.is_full_reader() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into inv from public.competition_invites where id = p_invite and invitee_id = reader for update;
  if not found or inv.status <> 'pending' then
    raise exception 'invite_not_found' using errcode = 'P0002';
  end if;
  if p_accept then
    perform private.competition_enter(inv.competition_id, reader, p_group);
  end if;
  update public.competition_invites set status = case when p_accept then 'accepted' else 'declined' end, responded_at = now() where id = p_invite;
  return p_accept;
end;
$$;

-- The owner removes a reader from the standings. Their points stop counting, and they earn no reward.
create or replace function public.competition_disqualify(p_id uuid, p_user uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
begin
  if not private.is_full_reader() or not exists (select 1 from public.competitions c where c.id = p_id and c.owner_id = reader and c.status = 'open') then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_user = reader then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  update public.competition_members set disqualified_at = now() where competition_id = p_id and user_id = p_user and disqualified_at is null;
  return found;
end;
$$;

create or replace function private.competition_card(c public.competitions, reader uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', c.id, 'title', c.title, 'type', c.type, 'genre', c.genre, 'visibility', c.visibility,
    'startsAt', c.starts_at, 'endsAt', c.ends_at, 'status', c.status,
    'phase', case when c.status = 'finished' or c.ends_at <= now() then 'ended' when c.starts_at > now() then 'upcoming' else 'live' end,
    'members', (select count(*) from public.competition_members m where m.competition_id = c.id),
    'teams', (select count(*) from public.competition_teams t where t.competition_id = c.id),
    'joined', exists (select 1 from public.competition_members m where m.competition_id = c.id and m.user_id = reader),
    'ownerName', (select pr.display_name from public.profiles pr where pr.id = c.owner_id),
    'myRank', (select r.rank from public.competition_results r where r.competition_id = c.id
                and (r.user_id = reader or r.group_id = (select m.group_id from public.competition_members m where m.competition_id = c.id and m.user_id = reader))
                limit 1)
  );
$$;

-- p_scope: 'browse' (public, not over), 'mine' (I am in them, not over) or 'history' (over, and I was in them).
create or replace function public.competition_list(p_scope text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  out jsonb;
begin
  if not private.is_full_reader() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_scope not in ('browse', 'mine', 'history') then
    raise exception 'bad_scope' using errcode = '22023';
  end if;
  perform private.competitions_settle();
  select coalesce(jsonb_agg(private.competition_card(x.c, reader) order by x.o), '[]'::jsonb) into out
    from (
      select c, case when p_scope = 'history' then -extract(epoch from c.ends_at) else extract(epoch from c.starts_at) end as o
        from public.competitions c
       where case p_scope
               when 'browse' then c.visibility = 'public' and c.status = 'open' and c.ends_at > now()
               when 'mine' then c.status = 'open' and exists (select 1 from public.competition_members m where m.competition_id = c.id and m.user_id = reader)
               else c.status = 'finished' and exists (select 1 from public.competition_members m where m.competition_id = c.id and m.user_id = reader)
             end
       order by 2
       limit 30
    ) x;
  return out;
end;
$$;

create or replace function public.competition_inbox() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
begin
  if not private.is_full_reader() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  perform private.competitions_settle();
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', i.id, 'competitionId', c.id, 'title', c.title, 'type', c.type, 'endsAt', c.ends_at, 'createdAt', i.created_at,
             'inviterName', (select pr.display_name from public.profiles pr where pr.id = i.inviter_id),
             'myClubs', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name)), '[]'::jsonb)
                           from public.group_members gm join public.groups g on g.id = gm.group_id
                          where gm.user_id = reader and gm.removed_at is null)
           ) order by i.created_at desc), '[]'::jsonb)
      from public.competition_invites i
      join public.competitions c on c.id = i.competition_id
     where i.invitee_id = reader and i.status = 'pending' and c.status = 'open' and c.ends_at > now()
  );
end;
$$;

-- People the owner can invite: readers who share a club, except anyone blocked either way.
create or replace function public.competition_people() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
begin
  if not private.is_full_reader() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.display_name) order by p.display_name), '[]'::jsonb)
      from (
        select distinct pr.id, pr.display_name
          from public.group_members mine
          join public.group_members other on other.group_id = mine.group_id and other.user_id <> reader and other.removed_at is null
          join public.profiles pr on pr.id = other.user_id
         where mine.user_id = reader and mine.removed_at is null
           and not private.is_blocked_between(reader, other.user_id)
         limit 100
      ) p
  );
end;
$$;

create or replace function public.competition_view(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  c public.competitions;
  mine public.competition_members;
  card jsonb;
  total integer;
  answered integer;
begin
  if not private.is_full_reader() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  perform private.competitions_settle();
  select * into c from public.competitions where id = p_id;
  if not found or not private.can_see_competition(p_id) then
    raise exception 'competition_not_found' using errcode = 'P0002';
  end if;
  select * into mine from public.competition_members where competition_id = p_id and user_id = reader;
  card := private.competition_card(c, reader);
  select count(*) into total from private.battle_questions where competition_id = p_id;
  select count(*) into answered from private.battle_answers where competition_id = p_id and user_id = reader and answered_at is not null;

  return card || jsonb_build_object(
    'about', c.about,
    'scoring', c.scoring,
    'isOwner', c.owner_id = reader,
    'myGroupId', mine.group_id,
    'disqualified', mine.disqualified_at is not null,
    'canJoin', c.status = 'open' and c.ends_at > now() and mine.user_id is null and (c.visibility = 'public' or c.owner_id = reader),
    'invited', exists (select 1 from public.competition_invites i where i.competition_id = p_id and i.invitee_id = reader and i.status = 'pending'),
    'channelId', (select ch.id from public.chat_channels ch where ch.kind = 'competition' and ch.competition_id = p_id),
    'battle', case when c.type = 'quiz_battle' then jsonb_build_object('total', total, 'answered', answered) else null end,
    'teams', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'groupId', b.group_id, 'name', g.name, 'points', b.points, 'rank', b.rank,
               'members', (select count(*) from public.competition_members m where m.competition_id = p_id and m.group_id = b.group_id and m.disqualified_at is null)
             ) order by b.rank, b.last_at nulls last, g.name), '[]'::jsonb)
        from private.competition_board(p_id) b join public.groups g on g.id = b.group_id
       where c.type = 'club'
    ),
    'leaders', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'userId', l.user_id, 'name', l.name, 'points', l.points, 'events', l.events, 'rank', l.rank, 'isMe', l.user_id = reader, 'clubName', l.club
             ) order by l.rank, l.last_at nulls last, l.name), '[]'::jsonb)
        from (
          select m.user_id, pr.display_name as name, coalesce(s.points, 0) as points, coalesce(s.events, 0) as events, s.last_event_at as last_at,
                 g.name as club,
                 (rank() over (order by coalesce(s.points, 0) desc))::integer as rank
            from public.competition_members m
            join public.profiles pr on pr.id = m.user_id
            left join public.competition_scores s on s.competition_id = m.competition_id and s.user_id = m.user_id
            left join public.groups g on g.id = m.group_id
           where m.competition_id = p_id and m.disqualified_at is null
           order by coalesce(s.points, 0) desc, s.last_event_at nulls last, pr.display_name
           limit 50
        ) l
    ),
    'results', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'rank', r.rank, 'name', coalesce(pr.display_name, g.name), 'isClub', r.group_id is not null, 'points', r.points,
               'xp', r.reward_xp, 'rewardPoints', r.reward_points
             ) order by r.rank, r.id), '[]'::jsonb)
        from public.competition_results r
        left join public.profiles pr on pr.id = r.user_id
        left join public.groups g on g.id = r.group_id
       where r.competition_id = p_id
    ),
    'flags', case when c.owner_id = reader then (
      select coalesce(jsonb_agg(jsonb_build_object('userId', f.user_id, 'name', pr.display_name, 'reason', f.reason, 'day', f.day) order by f.created_at desc), '[]'::jsonb)
        from (select * from public.competition_flags x where x.competition_id = p_id order by x.created_at desc limit 20) f
        join public.profiles pr on pr.id = f.user_id
    ) else '[]'::jsonb end
  );
end;
$$;

-- 9. Quiz battle ------------------------------------------------------------------------
-- The server hands out one question at a time and keeps the time it handed it out. The answer is checked
-- here, with the time measured here, so a slow or tampered browser can't earn the speed bonus.

create or replace function private.battle_open(p_id uuid, p_user uuid) returns public.competitions
language plpgsql security definer set search_path = '' as $$
declare
  c public.competitions;
begin
  select * into c from public.competitions where id = p_id and type = 'quiz_battle';
  if not found or c.status <> 'open' or now() < c.starts_at or now() >= c.ends_at then
    raise exception 'battle_closed' using errcode = '22023';
  end if;
  if not exists (select 1 from public.competition_members m where m.competition_id = p_id and m.user_id = p_user and m.disqualified_at is null) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  return c;
end;
$$;

create or replace function public.battle_next(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  c public.competitions;
  total integer;
  pending private.battle_answers;
  nxt integer;
  q private.battle_questions;
begin
  if not private.is_full_reader() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  c := private.battle_open(p_id, reader);
  select count(*) into total from private.battle_questions where competition_id = p_id;
  perform pg_advisory_xact_lock(hashtext('battle_' || p_id::text || reader::text));

  select * into pending from private.battle_answers where competition_id = p_id and user_id = reader and answered_at is null;
  if not found then
    select min(bq.idx) into nxt from private.battle_questions bq
     where bq.competition_id = p_id
       and not exists (select 1 from private.battle_answers a where a.competition_id = p_id and a.user_id = reader and a.idx = bq.idx);
    if nxt is null then
      return jsonb_build_object('done', true, 'total', total, 'answered', total);
    end if;
    insert into private.battle_answers (competition_id, user_id, idx) values (p_id, reader, nxt) returning * into pending;
  end if;

  select * into q from private.battle_questions where competition_id = p_id and idx = pending.idx;
  return jsonb_build_object(
    'done', false, 'idx', pending.idx, 'total', total,
    'question', jsonb_build_object('type', q.type, 'question', q.question, 'options', q.options),
    'elapsedMs', (extract(epoch from now() - pending.served_at) * 1000)::integer,
    'limitMs', 30000
  );
end;
$$;

create or replace function public.battle_answer(p_id uuid, p_idx integer, p_choice integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  c public.competitions;
  pending private.battle_answers;
  q private.battle_questions;
  ms integer;
  ok boolean;
  pts integer;
  total integer;
  done_n integer;
begin
  if not private.is_full_reader() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  c := private.battle_open(p_id, reader);
  perform pg_advisory_xact_lock(hashtext('battle_' || p_id::text || reader::text));
  select * into pending from private.battle_answers
   where competition_id = p_id and user_id = reader and idx = p_idx and answered_at is null for update;
  if not found then
    raise exception 'question_not_open' using errcode = 'P0002';
  end if;
  select * into q from private.battle_questions where competition_id = p_id and idx = p_idx;
  ms := (extract(epoch from now() - pending.served_at) * 1000)::integer;
  ok := p_choice is not null and p_choice = q.answer and ms <= 30000;
  pts := private.battle_points(c.scoring, ok, ms);
  update private.battle_answers set answered_at = now(), choice = p_choice, correct = ok, points = pts
   where competition_id = p_id and user_id = reader and idx = p_idx;
  if pts > 0 then
    perform private.competition_add(p_id, reader, 'battle', 'battle:' || p_idx::text, pts);
  end if;
  select count(*) into total from private.battle_questions where competition_id = p_id;
  select count(*) into done_n from private.battle_answers where competition_id = p_id and user_id = reader and answered_at is not null;
  return jsonb_build_object('correct', ok, 'answer', q.answer, 'why', q.why, 'points', pts, 'timeMs', ms, 'done', done_n >= total, 'answered', done_n, 'total', total);
end;
$$;

-- 10. Grants -------------------------------------------------------------------------

revoke all on function private.scoring_ok(jsonb), private.scoring_keys(text), private.default_scoring(text), private.event_points(jsonb, text),
  private.battle_points(jsonb, boolean, integer), private.competition_cap(text), private.competition_flag(uuid, uuid, text),
  private.competition_add(uuid, uuid, text, text, integer), private.competition_feed(uuid, text, text), private.competition_board(uuid),
  private.competition_finalise(uuid), private.competitions_settle(), private.competition_enter(uuid, uuid, uuid),
  private.competition_make(uuid, text, text, text, text, text, timestamptz, timestamptz, jsonb, uuid),
  private.competition_card(public.competitions, uuid), private.battle_open(uuid, uuid), private.can_see_competition(uuid)
  from public, anon;
grant execute on function private.scoring_ok(jsonb), private.can_see_competition(uuid) to authenticated, service_role;

revoke all on function public.competition_create(text, text, text, text, text, timestamptz, timestamptz, jsonb, uuid),
  public.competition_join(uuid, uuid), public.competition_invite(uuid, uuid), public.competition_respond(uuid, boolean, uuid),
  public.competition_disqualify(uuid, uuid), public.competition_list(text), public.competition_inbox(), public.competition_people(),
  public.competition_view(uuid), public.battle_next(uuid), public.battle_answer(uuid, integer, integer) from public, anon;
grant execute on function public.competition_create(text, text, text, text, text, timestamptz, timestamptz, jsonb, uuid),
  public.competition_join(uuid, uuid), public.competition_invite(uuid, uuid), public.competition_respond(uuid, boolean, uuid),
  public.competition_disqualify(uuid, uuid), public.competition_list(text), public.competition_inbox(), public.competition_people(),
  public.competition_view(uuid), public.battle_next(uuid), public.battle_answer(uuid, integer, integer) to authenticated;

revoke all on function public.competition_create_battle(uuid, text, text, text, text, timestamptz, timestamptz, jsonb, uuid, integer, jsonb, jsonb)
  from public, anon, authenticated;
grant execute on function public.competition_create_battle(uuid, text, text, text, text, timestamptz, timestamptz, jsonb, uuid, integer, jsonb, jsonb) to service_role;
