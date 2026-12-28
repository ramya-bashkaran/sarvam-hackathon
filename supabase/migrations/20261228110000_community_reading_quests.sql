-- Reading Quest: daily and weekly quests, for one reader or for a club.
-- Progress comes only from real events (a chapter reached, a quiz finished, a counted reading room session,
-- a discussion post other readers found helpful). The browser never sends a number.
-- Rewards go through private.community_grant, so each one is paid once.

-- 1. Quest templates (the config table: targets and rewards can change without code) -----------

insert into public.community_badges (id, name, description, icon) values
  ('chapter_chaser', 'Chapter Chaser', 'Read five chapters in one week.', 'book')
on conflict (id) do update set
  name = excluded.name,
  description = excluded.description,
  icon = excluded.icon;

create table if not exists public.quest_templates (
  id text primary key,
  scope text not null check (scope in ('daily', 'weekly')),
  audience text not null check (audience in ('individual', 'team')),
  title text not null check (char_length(title) between 1 and 80),
  description text not null default '' check (char_length(description) <= 300),
  event_type text not null check (event_type in ('chapter_completed', 'quiz_completed', 'room_session', 'helpful_discussion')),
  goal integer not null check (goal between 1 and 1000),
  -- Team quests only: the most one member can add.
  member_cap integer check (member_cap between 1 and 1000),
  reward_xp integer not null default 0 check (reward_xp between 0 and 200),
  reward_points integer not null default 0 check (reward_points between 0 and 100),
  reward_badge text references public.community_badges (id) on delete set null,
  reward_costume text references public.costumes (id) on delete set null,
  sort integer not null default 0,
  active boolean not null default true,
  check ((audience = 'team') = (member_cap is not null))
);

insert into public.quest_templates
  (id, scope, audience, title, description, event_type, goal, member_cap, reward_xp, reward_points, reward_badge, reward_costume, sort)
values
  ('daily_chapter', 'daily', 'individual', 'Finish a chapter', 'Read on to the next chapter of any book.', 'chapter_completed', 1, null, 20, 10, null, 'wizard', 1),
  ('daily_quiz', 'daily', 'individual', 'Take a quiz', 'Finish a quiz on a chapter you have read.', 'quiz_completed', 1, null, 20, 10, null, 'wizard', 2),
  ('daily_room', 'daily', 'individual', 'Read together', 'Stay for a reading room sprint.', 'room_session', 1, null, 30, 15, null, 'wizard', 3),
  ('weekly_chapters', 'weekly', 'individual', 'Five chapters this week', 'Read on through five chapters before the week ends.', 'chapter_completed', 5, null, 100, 50, 'chapter_chaser', null, 4),
  ('weekly_helpful', 'weekly', 'individual', 'Three helpful thoughts', 'Write discussion posts that other readers react to.', 'helpful_discussion', 3, null, 80, 40, null, null, 5),
  ('team_chapters', 'weekly', 'team', 'The club reads 15 chapters', 'Every member can add up to 5 chapters.', 'chapter_completed', 15, 5, 150, 75, null, 'cape', 6)
on conflict (id) do update set
  scope = excluded.scope,
  audience = excluded.audience,
  title = excluded.title,
  description = excluded.description,
  event_type = excluded.event_type,
  goal = excluded.goal,
  member_cap = excluded.member_cap,
  reward_xp = excluded.reward_xp,
  reward_points = excluded.reward_points,
  reward_badge = excluded.reward_badge,
  reward_costume = excluded.reward_costume,
  sort = excluded.sort;

-- 2. Instances (one per reader or club and period), each member's part, and the raw events -----

create table if not exists public.quest_instances (
  id uuid primary key default gen_random_uuid(),
  template_id text not null references public.quest_templates (id) on delete cascade,
  user_id uuid references auth.users (id) on delete cascade,
  group_id uuid references public.groups (id) on delete cascade,
  -- The day (daily quests) or the Monday (weekly quests), India time.
  period_key text not null,
  starts_on date not null,
  ends_on date not null,
  progress integer not null default 0 check (progress >= 0),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  check ((user_id is null) <> (group_id is null)),
  check (ends_on >= starts_on)
);
create unique index if not exists quest_instances_user_period_idx
  on public.quest_instances (template_id, user_id, period_key) where user_id is not null;
create unique index if not exists quest_instances_group_period_idx
  on public.quest_instances (template_id, group_id, period_key) where group_id is not null;
create index if not exists quest_instances_user_idx on public.quest_instances (user_id, starts_on desc) where user_id is not null;
create index if not exists quest_instances_group_idx on public.quest_instances (group_id, starts_on desc) where group_id is not null;

create table if not exists public.quest_progress (
  instance_id uuid not null references public.quest_instances (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  contribution integer not null default 0 check (contribution >= 0),
  xp_granted integer check (xp_granted >= 0),
  points_granted integer check (points_granted >= 0),
  claimed_at timestamptz,
  primary key (instance_id, user_id)
);
create index if not exists quest_progress_user_idx on public.quest_progress (user_id, claimed_at desc);

create table if not exists public.quest_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  event_type text not null check (event_type in ('chapter_completed', 'quiz_completed', 'room_session', 'helpful_discussion')),
  source_key text not null check (char_length(source_key) between 1 and 200),
  day date not null default private.today(),
  created_at timestamptz not null default now(),
  unique (user_id, source_key)
);
create index if not exists quest_events_user_type_idx on public.quest_events (user_id, event_type, created_at desc);

alter table public.quest_templates enable row level security;
alter table public.quest_instances enable row level security;
alter table public.quest_progress enable row level security;
alter table public.quest_events enable row level security;

drop policy if exists "Full readers see quest templates" on public.quest_templates;
create policy "Full readers see quest templates" on public.quest_templates
  for select to authenticated using (private.is_full_reader());

drop policy if exists "Readers see their own and their clubs' quests" on public.quest_instances;
create policy "Readers see their own and their clubs' quests" on public.quest_instances
  for select to authenticated using (
    private.is_full_reader()
    and (user_id = (select auth.uid()) or (group_id is not null and private.is_member(group_id)))
  );

drop policy if exists "Readers see their own quest progress" on public.quest_progress;
create policy "Readers see their own quest progress" on public.quest_progress
  for select to authenticated using (private.is_full_reader() and user_id = (select auth.uid()));

drop policy if exists "Readers see their own quest events" on public.quest_events;
create policy "Readers see their own quest events" on public.quest_events
  for select to authenticated using (private.is_full_reader() and user_id = (select auth.uid()));

revoke all on public.quest_templates, public.quest_instances, public.quest_progress, public.quest_events from anon, authenticated;
grant select on public.quest_templates, public.quest_instances, public.quest_progress, public.quest_events to authenticated;
grant all on public.quest_templates, public.quest_instances, public.quest_progress, public.quest_events to service_role;

-- 3. Rules ----------------------------------------------------------------------------------

-- Makes this period's quests for the reader and for each club they are in. Safe to call again.
create or replace function private.quest_ensure(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  today date := private.today();
  week date := private.today() - (extract(isodow from private.today())::integer - 1);
begin
  insert into public.quest_instances (template_id, user_id, period_key, starts_on, ends_on)
  select t.id, p_user,
         case t.scope when 'daily' then today::text else week::text end,
         case t.scope when 'daily' then today else week end,
         case t.scope when 'daily' then today else week + 6 end
    from public.quest_templates t
   where t.active and t.audience = 'individual'
  on conflict do nothing;

  insert into public.quest_instances (template_id, group_id, period_key, starts_on, ends_on)
  select t.id, m.group_id,
         case t.scope when 'daily' then today::text else week::text end,
         case t.scope when 'daily' then today else week end,
         case t.scope when 'daily' then today else week + 6 end
    from public.quest_templates t
    cross join public.group_members m
   where t.active and t.audience = 'team' and m.user_id = p_user and m.removed_at is null
  on conflict do nothing;
end;
$$;

-- A quest reached its goal: pay each member who helped, once. The ledger key is fixed per quest and member.
create or replace function private.quest_complete(p_instance uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  tpl public.quest_templates;
  member record;
  paid jsonb;
begin
  update public.quest_instances set completed_at = now()
   where id = p_instance and completed_at is null;
  if not found then
    return;
  end if;

  select t.* into tpl
    from public.quest_templates t join public.quest_instances i on i.template_id = t.id
   where i.id = p_instance;

  for member in
    select p.user_id from public.quest_progress p
     where p.instance_id = p_instance and p.contribution > 0 and p.claimed_at is null
     order by p.user_id
  loop
    paid := private.community_grant(member.user_id, 'quest', 'quest:' || p_instance::text || ':' || member.user_id::text, tpl.reward_xp, tpl.reward_points);
    if tpl.reward_costume is not null then
      insert into public.user_costumes (user_id, costume_id) values (member.user_id, tpl.reward_costume) on conflict do nothing;
    end if;
    if tpl.reward_badge is not null then
      insert into public.user_community_badges (user_id, badge_id) values (member.user_id, tpl.reward_badge) on conflict do nothing;
    end if;
    update public.quest_progress
       set claimed_at = now(),
           xp_granted = coalesce((paid ->> 'xp')::integer, 0),
           points_granted = coalesce((paid ->> 'points')::integer, 0)
     where instance_id = p_instance and user_id = member.user_id;
  end loop;
end;
$$;

-- One real event. The same source_key never counts twice, and helpful discussion counts at most three a day.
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

revoke all on function private.quest_ensure(uuid), private.quest_complete(uuid), private.quest_event(uuid, text, text) from public, anon, authenticated;

-- 4. Event sources ----------------------------------------------------------------------------
-- A failure here must never stop the reader from saving their place or finishing a quiz.

-- The furthest chapter moved on by one. Skipping ahead counts for nothing, and at most one chapter
-- a minute counts, so flicking through pages earns nothing.
create or replace function private.quest_chapter_reached() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    if not exists (
      select 1 from public.quest_events e
       where e.user_id = new.user_id and e.event_type = 'chapter_completed' and e.created_at > now() - interval '60 seconds'
    ) then
      perform private.quest_event(new.user_id, 'chapter_completed', 'chapter:' || new.book_id::text || ':' || old.furthest_chapter::text);
    end if;
  exception when others then
    raise warning 'quest event failed: %', sqlerrm;
  end;
  return new;
end;
$$;
drop trigger if exists quest_chapter_reached on public.library_entries;
create trigger quest_chapter_reached after update of furthest_chapter on public.library_entries
  for each row when (new.furthest_chapter = old.furthest_chapter + 1) execute function private.quest_chapter_reached();

create or replace function private.quest_quiz_finished() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    perform private.quest_event(new.user_id, 'quiz_completed', 'quiz:' || new.id::text);
  exception when others then
    raise warning 'quest event failed: %', sqlerrm;
  end;
  return new;
end;
$$;
drop trigger if exists quest_quiz_finished on public.quizzes;
create trigger quest_quiz_finished after update of finished_at on public.quizzes
  for each row when (old.finished_at is null and new.finished_at is not null) execute function private.quest_quiz_finished();

-- A post becomes "helpful" once two other readers have reacted to it. Short posts never count.
create or replace function private.quest_post_reacted() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  post public.group_posts;
begin
  begin
    select * into post from public.group_posts where id = new.post_id;
    if found and post.user_id <> new.user_id and char_length(btrim(post.body)) >= 40
       and (select count(distinct r.user_id) from public.post_reactions r where r.post_id = post.id and r.user_id <> post.user_id) >= 2 then
      perform private.quest_event(post.user_id, 'helpful_discussion', 'helpful:post:' || post.id::text);
    end if;
  exception when others then
    raise warning 'quest event failed: %', sqlerrm;
  end;
  return new;
end;
$$;
drop trigger if exists quest_post_reacted on public.post_reactions;
create trigger quest_post_reacted after insert on public.post_reactions
  for each row execute function private.quest_post_reacted();

-- The same for chat messages in club, book and room chats (direct messages never count).
create or replace function private.quest_message_reacted() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  msg public.chat_messages;
begin
  begin
    select * into msg from public.chat_messages where id = new.message_id;
    if found and msg.user_id <> new.user_id and msg.deleted_at is null and not msg.is_toxic
       and char_length(btrim(msg.body)) >= 40
       and exists (select 1 from public.chat_channels c where c.id = msg.channel_id and c.kind <> 'dm')
       and (select count(distinct r.user_id) from public.chat_reactions r where r.message_id = msg.id and r.user_id <> msg.user_id) >= 2 then
      perform private.quest_event(msg.user_id, 'helpful_discussion', 'helpful:message:' || msg.id::text);
    end if;
  exception when others then
    raise warning 'quest event failed: %', sqlerrm;
  end;
  return new;
end;
$$;
drop trigger if exists quest_message_reacted on public.chat_reactions;
create trigger quest_message_reacted after insert on public.chat_reactions
  for each row execute function private.quest_message_reacted();

-- Completing a reading room sprint: the same as before, plus a quest event for each counted reader.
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
    select user_id from public.room_attendance where session_id = p_session_id and counted = true order by user_id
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

    perform private.quest_event(att.user_id, 'room_session', 'room_session:' || p_session_id::text || ':' || att.user_id::text);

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

-- 5. The quest board --------------------------------------------------------------------------

-- Everything the quest page shows: this period's quests (made on first look), club quests with each
-- member's part, the reader's totals, and their recent rewards.
create or replace function public.quest_board() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  today date := private.today();
  quests jsonb;
  history jsonb;
  totals jsonb;
begin
  if not private.is_full_reader() then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  perform private.quest_ensure(reader);

  select coalesce(jsonb_agg(x.item order by x.scope_rank, x.audience_rank, x.sort, x.id), '[]'::jsonb) into quests
    from (
      select i.id, t.sort,
             case t.scope when 'daily' then 0 else 1 end as scope_rank,
             case t.audience when 'individual' then 0 else 1 end as audience_rank,
             jsonb_build_object(
               'id', i.id,
               'templateId', t.id,
               'scope', t.scope,
               'audience', t.audience,
               'title', t.title,
               'description', t.description,
               'eventType', t.event_type,
               'goal', t.goal,
               'progress', least(i.progress, t.goal),
               'memberCap', t.member_cap,
               'startsOn', i.starts_on,
               'endsOn', i.ends_on,
               'completedAt', i.completed_at,
               'groupId', i.group_id,
               'groupName', g.name,
               'myContribution', coalesce(p.contribution, 0),
               'claimedAt', p.claimed_at,
               'xpGranted', p.xp_granted,
               'pointsGranted', p.points_granted,
               'reward', jsonb_build_object('xp', t.reward_xp, 'points', t.reward_points, 'badge', b.name, 'costume', c.name, 'costumeId', c.id),
               'contributors', case when i.group_id is null then '[]'::jsonb else (
                 select coalesce(jsonb_agg(jsonb_build_object('name', pr.display_name, 'contribution', p2.contribution, 'isMe', p2.user_id = reader)
                                           order by p2.contribution desc, pr.display_name), '[]'::jsonb)
                   from public.quest_progress p2
                   join public.profiles pr on pr.id = p2.user_id
                  where p2.instance_id = i.id and p2.contribution > 0
               ) end
             ) as item
        from public.quest_instances i
        join public.quest_templates t on t.id = i.template_id
        left join public.groups g on g.id = i.group_id
        left join public.quest_progress p on p.instance_id = i.id and p.user_id = reader
        left join public.community_badges b on b.id = t.reward_badge
        left join public.costumes c on c.id = t.reward_costume
       where t.active and today between i.starts_on and i.ends_on
         and (i.user_id = reader
              or exists (select 1 from public.group_members m where m.group_id = i.group_id and m.user_id = reader and m.removed_at is null))
    ) x;

  select coalesce(jsonb_agg(h.item order by h.claimed_at desc), '[]'::jsonb) into history
    from (
      select p.claimed_at,
             jsonb_build_object(
               'id', i.id,
               'title', t.title,
               'scope', t.scope,
               'audience', t.audience,
               'groupName', g.name,
               'periodKey', i.period_key,
               'claimedAt', p.claimed_at,
               'xpGranted', p.xp_granted,
               'pointsGranted', p.points_granted
             ) as item
        from public.quest_progress p
        join public.quest_instances i on i.id = p.instance_id
        join public.quest_templates t on t.id = i.template_id
        left join public.groups g on g.id = i.group_id
       where p.user_id = reader and p.claimed_at is not null
       order by p.claimed_at desc
       limit 30
    ) h;

  select jsonb_build_object('xp', cp.xp, 'points', cp.points, 'level', cp.level) into totals
    from public.community_profiles cp where cp.user_id = reader;

  return jsonb_build_object(
    'today', today,
    'quests', quests,
    'history', history,
    'totals', coalesce(totals, jsonb_build_object('xp', 0, 'points', 0, 'level', 1))
  );
end;
$$;

revoke all on function public.quest_board() from public, anon;
grant execute on function public.quest_board() to authenticated;
