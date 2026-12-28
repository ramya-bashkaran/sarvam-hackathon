-- Community Foundations: full reader guard, reward ledger and caps, community profiles,
-- BookieBee costumes and community badges, blocking and reporting, and community AI daily limits.

-- 1. Full reader check (must be signed in and not anonymous) ---------------------
create or replace function private.is_full_reader() returns boolean
language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false;
$$;

-- 2. Costumes catalog & user ownership ------------------------------------------
create table if not exists public.costumes (
  id text primary key,
  name text not null check (char_length(name) between 1 and 60),
  description text not null check (char_length(description) <= 300),
  unlock_hint text not null check (char_length(unlock_hint) <= 300),
  created_at timestamptz not null default now()
);
alter table public.costumes enable row level security;
drop policy if exists "Anyone can see costumes" on public.costumes;
create policy "Anyone can see costumes" on public.costumes for select to authenticated using (true);
revoke all on public.costumes from anon, authenticated;
grant select on public.costumes to authenticated;
grant all on public.costumes to service_role;

create table if not exists public.user_costumes (
  user_id uuid not null references auth.users (id) on delete cascade,
  costume_id text not null references public.costumes (id) on delete cascade,
  unlocked_at timestamptz not null default now(),
  primary key (user_id, costume_id)
);
alter table public.user_costumes enable row level security;
drop policy if exists "Readers see their own costumes" on public.user_costumes;
create policy "Readers see their own costumes" on public.user_costumes for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.user_costumes from anon, authenticated;
grant select on public.user_costumes to authenticated;
grant all on public.user_costumes to service_role;

insert into public.costumes (id, name, description, unlock_hint) values
  ('wizard', 'Wizard Hat', 'A starry hat for curious minds and magic moments.', 'Finishing a first daily quest'),
  ('scholar', 'Scholar''s Cap', 'A sleek cap for dedicated study and sprint streaks.', 'A two-week reading room attendance streak'),
  ('detective', 'Detective Hat', 'A deerstalker for keen puzzle and mystery solvers.', 'Solving 10 mystery challenges'),
  ('crown', 'Little Crown', 'A golden crown for reading champions and tournament winners.', 'Winning a competition'),
  ('cape', 'Moonlight Cape', 'A shimmering cape for cooperative team readers.', 'Finishing a first team quest')
on conflict (id) do update set
  name = excluded.name,
  description = excluded.description,
  unlock_hint = excluded.unlock_hint;

-- 3. Community Badges -----------------------------------------------------------
create table if not exists public.community_badges (
  id text primary key,
  name text not null check (char_length(name) between 1 and 60),
  description text not null check (char_length(description) <= 300),
  icon text not null default 'award' check (char_length(icon) <= 40),
  created_at timestamptz not null default now()
);
alter table public.community_badges enable row level security;
drop policy if exists "Anyone can see community badges" on public.community_badges;
create policy "Anyone can see community badges" on public.community_badges for select to authenticated using (true);
revoke all on public.community_badges from anon, authenticated;
grant select on public.community_badges to authenticated;
grant all on public.community_badges to service_role;

create table if not exists public.user_community_badges (
  user_id uuid not null references auth.users (id) on delete cascade,
  badge_id text not null references public.community_badges (id) on delete cascade,
  awarded_at timestamptz not null default now(),
  primary key (user_id, badge_id)
);
alter table public.user_community_badges enable row level security;
drop policy if exists "Readers see community badges" on public.user_community_badges;
create policy "Readers see community badges" on public.user_community_badges for select to authenticated using (true);
revoke all on public.user_community_badges from anon, authenticated;
grant select on public.user_community_badges to authenticated;
grant all on public.user_community_badges to service_role;

insert into public.community_badges (id, name, description, icon) values
  ('quest_champion', 'Quest Champion', 'Completed five weekly reading quests.', 'sparkle'),
  ('room_regular', 'Room Regular', 'Attended reading rooms across consecutive weeks.', 'clock'),
  ('mystery_master', 'Mystery Master', 'Solved ten daily mystery challenges.', 'compass'),
  ('debate_spark', 'Discussion Spark', 'Shared helpful discussion posts celebrated by fellow readers.', 'message'),
  ('podium_finisher', 'Podium Finisher', 'Reached the top tier in a reading competition.', 'trophy')
on conflict (id) do update set
  name = excluded.name,
  description = excluded.description,
  icon = excluded.icon;

-- 4. Community Profiles & Reward Ledger & Caps ----------------------------------
create table if not exists public.community_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  xp integer not null default 0 check (xp >= 0),
  points integer not null default 0 check (points >= 0),
  level integer not null default 1 check (level >= 1),
  week_xp integer not null default 0 check (week_xp >= 0),
  week_points integer not null default 0 check (week_points >= 0),
  week_start date not null default private.today(),
  equipped_costume text references public.costumes (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.community_profiles enable row level security;
drop policy if exists "Full readers see community profiles" on public.community_profiles;
create policy "Full readers see community profiles" on public.community_profiles
  for select to authenticated using (private.is_full_reader());
revoke all on public.community_profiles from anon, authenticated;
grant select on public.community_profiles to authenticated;
grant all on public.community_profiles to service_role;

create table if not exists private.community_caps (
  kind text primary key,
  daily_cap_xp integer not null default 500,
  daily_cap_points integer not null default 250,
  per_grant_max_xp integer not null default 200,
  per_grant_max_points integer not null default 100
);

insert into private.community_caps (kind, daily_cap_xp, daily_cap_points, per_grant_max_xp, per_grant_max_points) values
  ('quest', 600, 300, 200, 100),
  ('mystery', 300, 150, 100, 50),
  ('room', 400, 200, 100, 50),
  ('competition', 1000, 500, 300, 150),
  ('discussion', 200, 100, 50, 25),
  ('general', 300, 150, 100, 50)
on conflict (kind) do update set
  daily_cap_xp = excluded.daily_cap_xp,
  daily_cap_points = excluded.daily_cap_points,
  per_grant_max_xp = excluded.per_grant_max_xp,
  per_grant_max_points = excluded.per_grant_max_points;

create table if not exists public.community_ledger (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null,
  source_key text not null,
  xp integer not null default 0 check (xp >= 0),
  points integer not null default 0 check (points >= 0),
  day date not null default private.today(),
  created_at timestamptz not null default now(),
  unique (user_id, source_key)
);
create index if not exists community_ledger_user_day_idx on public.community_ledger (user_id, day);
create index if not exists community_ledger_user_kind_day_idx on public.community_ledger (user_id, kind, day);

alter table public.community_ledger enable row level security;
drop policy if exists "Readers see their own community ledger" on public.community_ledger;
create policy "Readers see their own community ledger" on public.community_ledger
  for select to authenticated using (user_id = (select auth.uid()) and private.is_full_reader());
revoke all on public.community_ledger from anon, authenticated;
grant select on public.community_ledger to authenticated;
grant all on public.community_ledger to service_role;

-- Grant engine: idempotent, capped, insert-only into ledger, updating community_profiles
create or replace function private.community_grant(
  target_user uuid,
  grant_kind text,
  grant_source_key text,
  raw_xp integer,
  raw_points integer
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  today date := private.today();
  cap_record record;
  spent_xp integer := 0;
  spent_points integer := 0;
  allowed_xp integer := 0;
  allowed_points integer := 0;
  inserted_id bigint;
  cur_xp integer := 0;
  cur_points integer := 0;
  new_xp integer := 0;
  new_points integer := 0;
  new_level integer := 1;
  this_week_start date := (date_trunc('week', today))::date;
  cur_week_xp integer := 0;
  cur_week_points integer := 0;
  cur_week_start date;
begin
  if target_user is null then
    return jsonb_build_object('ok', false, 'reason', 'no_user');
  end if;

  perform pg_advisory_xact_lock(hashtext('community_grant_' || target_user::text));

  if exists (select 1 from public.community_ledger where user_id = target_user and source_key = grant_source_key) then
    return jsonb_build_object('ok', true, 'duplicate', true, 'xp', 0, 'points', 0);
  end if;

  select * into cap_record from private.community_caps where kind = grant_kind;
  if not found then
    select * into cap_record from private.community_caps where kind = 'general';
  end if;

  select coalesce(sum(xp), 0), coalesce(sum(points), 0)
    into spent_xp, spent_points
    from public.community_ledger
   where user_id = target_user and kind = grant_kind and day = today;

  allowed_xp := least(greatest(raw_xp, 0), coalesce(cap_record.per_grant_max_xp, 200));
  allowed_points := least(greatest(raw_points, 0), coalesce(cap_record.per_grant_max_points, 100));

  allowed_xp := least(allowed_xp, greatest(0, coalesce(cap_record.daily_cap_xp, 500) - spent_xp));
  allowed_points := least(allowed_points, greatest(0, coalesce(cap_record.daily_cap_points, 250) - spent_points));

  insert into public.community_ledger (user_id, kind, source_key, xp, points, day)
  values (target_user, grant_kind, grant_source_key, allowed_xp, allowed_points, today)
  on conflict (user_id, source_key) do nothing
  returning id into inserted_id;

  if inserted_id is null then
    return jsonb_build_object('ok', true, 'duplicate', true, 'xp', 0, 'points', 0);
  end if;

  select xp, points, week_xp, week_points, week_start
    into cur_xp, cur_points, cur_week_xp, cur_week_points, cur_week_start
    from public.community_profiles
   where user_id = target_user;

  if not found then
    new_xp := allowed_xp;
    new_points := allowed_points;
    new_level := 1 + floor(new_xp / 150)::integer;
    insert into public.community_profiles (user_id, xp, points, level, week_xp, week_points, week_start, updated_at)
    values (target_user, new_xp, new_points, new_level, allowed_xp, allowed_points, this_week_start, now());
  else
    new_xp := cur_xp + allowed_xp;
    new_points := cur_points + allowed_points;
    new_level := 1 + floor(new_xp / 150)::integer;
    if cur_week_start is null or cur_week_start <> this_week_start then
      cur_week_xp := allowed_xp;
      cur_week_points := allowed_points;
    else
      cur_week_xp := cur_week_xp + allowed_xp;
      cur_week_points := cur_week_points + allowed_points;
    end if;

    update public.community_profiles
       set xp = new_xp,
           points = new_points,
           level = new_level,
           week_xp = cur_week_xp,
           week_points = cur_week_points,
           week_start = this_week_start,
           updated_at = now()
     where user_id = target_user;
  end if;

  return jsonb_build_object(
    'ok', true,
    'duplicate', false,
    'xp', allowed_xp,
    'points', allowed_points,
    'total_xp', new_xp,
    'total_points', new_points,
    'level', new_level
  );
end;
$$;

-- 5. User Blocks & Community Reports --------------------------------------------
create table if not exists public.user_blocks (
  blocker_id uuid not null references auth.users (id) on delete cascade,
  blocked_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index if not exists user_blocks_blocked_id_idx on public.user_blocks (blocked_id);

alter table public.user_blocks enable row level security;
drop policy if exists "Readers manage their blocks" on public.user_blocks;
create policy "Readers manage their blocks" on public.user_blocks
  for all to authenticated using (blocker_id = (select auth.uid())) with check (blocker_id = (select auth.uid()));
revoke all on public.user_blocks from anon, authenticated;
grant select, insert, delete on public.user_blocks to authenticated;
grant all on public.user_blocks to service_role;

create table if not exists public.community_reports (
  id bigint generated always as identity primary key,
  reporter_id uuid not null references auth.users (id) on delete cascade,
  target_type text not null check (target_type in ('post', 'message', 'user', 'room', 'club')),
  target_id text not null check (char_length(target_id) between 1 and 100),
  reason text not null default '' check (char_length(reason) <= 500),
  status text not null default 'pending' check (status in ('pending', 'resolved', 'dismissed')),
  created_at timestamptz not null default now()
);
create index if not exists community_reports_reporter_idx on public.community_reports (reporter_id);
create index if not exists community_reports_target_idx on public.community_reports (target_type, target_id);

alter table public.community_reports enable row level security;
drop policy if exists "Reporters see their own reports" on public.community_reports;
create policy "Reporters see their own reports" on public.community_reports
  for select to authenticated using (reporter_id = (select auth.uid()));
drop policy if exists "Reporters can insert reports" on public.community_reports;
create policy "Reporters can insert reports" on public.community_reports
  for insert to authenticated with check (reporter_id = (select auth.uid()) and private.is_full_reader());
revoke all on public.community_reports from anon, authenticated;
grant select, insert on public.community_reports to authenticated;
grant all on public.community_reports to service_role;

create or replace function private.is_blocked_between(u1 uuid, u2 uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.user_blocks
     where (blocker_id = u1 and blocked_id = u2)
        or (blocker_id = u2 and blocked_id = u1)
  );
$$;

create or replace function public.block_user(p_blocked_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
begin
  if not private.is_full_reader() then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
  if reader = p_blocked_id then
    return false;
  end if;
  insert into public.user_blocks (blocker_id, blocked_id)
  values (reader, p_blocked_id)
  on conflict do nothing;
  return true;
end;
$$;

create or replace function public.unblock_user(p_blocked_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
begin
  if not private.is_full_reader() then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
  delete from public.user_blocks where blocker_id = reader and blocked_id = p_blocked_id;
  return true;
end;
$$;

create or replace function public.report_content(p_target_type text, p_target_id text, p_reason text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  report_id bigint;
begin
  if not private.is_full_reader() then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
  insert into public.community_reports (reporter_id, target_type, target_id, reason)
  values (reader, p_target_type, p_target_id, coalesce(p_reason, ''))
  returning id into report_id;
  return report_id;
end;
$$;

create or replace function public.equip_costume(p_costume_id text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
begin
  if not private.is_full_reader() then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
  if p_costume_id is not null and not exists (
    select 1 from public.user_costumes where user_id = reader and costume_id = p_costume_id
  ) then
    raise exception 'costume_not_owned' using errcode = '42501';
  end if;

  insert into public.community_profiles (user_id, equipped_costume)
  values (reader, p_costume_id)
  on conflict (user_id) do update set equipped_costume = p_costume_id, updated_at = now();

  return true;
end;
$$;

create or replace function public.community_profile_get(p_user_id uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  target uuid := coalesce(p_user_id, (select auth.uid()));
  profile_rec record;
  costumes_arr jsonb;
  badges_arr jsonb;
begin
  if not private.is_full_reader() then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  select cp.*, p.display_name, p.avatar
    into profile_rec
    from public.community_profiles cp
    left join public.profiles p on p.id = cp.user_id
   where cp.user_id = target;

  if profile_rec is null then
    select p.display_name, p.avatar into profile_rec from public.profiles p where p.id = target;
    return jsonb_build_object(
      'user_id', target,
      'xp', 0,
      'points', 0,
      'level', 1,
      'week_xp', 0,
      'week_points', 0,
      'equipped_costume', null,
      'display_name', coalesce(profile_rec.display_name, 'Reader'),
      'costumes', '[]'::jsonb,
      'badges', '[]'::jsonb
    );
  end if;

  select coalesce(jsonb_agg(c.costume_id), '[]'::jsonb)
    into costumes_arr
    from public.user_costumes c
   where c.user_id = target;

  select coalesce(jsonb_agg(jsonb_build_object('id', b.badge_id, 'awarded_at', b.awarded_at)), '[]'::jsonb)
    into badges_arr
    from public.user_community_badges b
   where b.user_id = target;

  return jsonb_build_object(
    'user_id', profile_rec.user_id,
    'xp', profile_rec.xp,
    'points', profile_rec.points,
    'level', profile_rec.level,
    'week_xp', profile_rec.week_xp,
    'week_points', profile_rec.week_points,
    'equipped_costume', profile_rec.equipped_costume,
    'display_name', coalesce(profile_rec.display_name, 'Reader'),
    'costumes', costumes_arr,
    'badges', badges_arr
  );
end;
$$;

revoke execute on function public.block_user(uuid), public.unblock_user(uuid), public.report_content(text, text, text), public.equip_costume(text), public.community_profile_get(uuid) from public, anon;
grant execute on function public.block_user(uuid), public.unblock_user(uuid), public.report_content(text, text, text), public.equip_costume(text), public.community_profile_get(uuid) to authenticated;

-- 6. Daily limits for community AI features -------------------------------------
insert into private.daily_limits (name, per_reader, everyone) values
  ('community_ai_moderate', 60, 2000),
  ('community_ai_helper', 30, 1000),
  ('community_ai_mystery', 15, 500),
  ('community_ai_search', 30, 1000)
on conflict (name) do update set
  per_reader = excluded.per_reader,
  everyone = excluded.everyone;
