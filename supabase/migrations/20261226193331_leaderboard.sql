-- Badges and rankings. A badge is written down once and never taken away.

create table public.badges (
  user_id uuid not null references auth.users (id) on delete cascade,
  badge text not null check (badge in ('first_talk', 'first_card', 'connector', 'perfect_quiz', 'five_quizzes', 'sharp_memory', 'streak_3', 'streak_7')),
  earned_on date not null default private.today(),
  primary key (user_id, badge)
);
alter table public.badges enable row level security;
create policy "Readers see their own badges" on public.badges for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.badges from anon, authenticated;
grant select on public.badges to authenticated;

-- The rules. They reward understanding and coming back, and never reading speed.
create function private.check_badges(reader uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  days integer := private.streak(reader, private.today());
begin
  insert into public.badges (user_id, badge)
  select reader, b.name from (values
    ('first_talk', exists (select 1 from public.xp_events e where e.user_id = reader and e.kind = 'talk')),
    ('first_card', exists (select 1 from public.xp_events e where e.user_id = reader and e.kind = 'card')),
    -- Two ideas from different books.
    ('connector', exists (select 1 from public.card_links l join public.cards a on a.id = l.card_id join public.cards c on c.id = l.linked_id
      where a.user_id = reader and c.user_id = reader and a.book_id is distinct from c.book_id)),
    ('perfect_quiz', exists (select 1 from public.quizzes q where q.user_id = reader and q.finished_at is not null and q.score > 0
      and q.score = (select count(*) from public.quiz_answers a where a.quiz_id = q.id))),
    ('five_quizzes', (select count(*) >= 5 from public.quizzes q where q.user_id = reader and q.finished_at is not null
      and q.score * 5 >= 4 * (select count(*) from public.quiz_answers a where a.quiz_id = q.id))),
    ('sharp_memory', (select count(*) >= 5 from public.recalls r where r.user_id = reader and r.correct)),
    ('streak_3', days >= 3),
    ('streak_7', days >= 7)
  ) b (name, earned) where b.earned
  on conflict do nothing;
end;
$$;

-- Runs when a day starts to count, so a streak badge is kept even if nobody opens the page.
create function private.badges_after_day() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.check_badges(new.user_id);
  return null;
end;
$$;
create trigger badges_after_new_day after insert on public.reader_days for each row when (new.active) execute function private.badges_after_day();
create trigger badges_after_active_day after update on public.reader_days for each row when (new.active and not old.active) execute function private.badges_after_day();

create function private.my_badges() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  perform private.check_badges((select auth.uid()));
  return (select coalesce(jsonb_object_agg(b.badge, b.earned_on), '{}') from public.badges b where b.user_id = (select auth.uid()));
end;
$$;

-- XP this week (from Monday) or this month, in India's days. With a group: its members. Without one: people the reader
-- follows who still allow it. Streaks are only for followers. Null when the reader isn't in the group.
create function private.leaderboard(this_group uuid, whole_month boolean) returns jsonb
language sql stable security definer set search_path = '' as $$
  with me as (select (select auth.uid()) id),
  people as (
    select me.id from me where me.id is not null and this_group is null
    union select f.followed_id from me join public.follows f on f.follower_id = me.id join public.profiles p on p.id = f.followed_id and p.can_be_followed where this_group is null
    union select m.user_id from public.group_members m where m.group_id = this_group and m.removed_at is null and private.is_member(this_group)
  ),
  scores as (
    select p.id, coalesce((select sum(d.xp) from public.reader_days d where d.user_id = p.id
      and d.day >= date_trunc(case when whole_month then 'month' else 'week' end, private.today()::timestamp)::date), 0) xp
    from people p
  )
  select jsonb_agg(jsonb_build_object('id', s.id, 'rank', s.place, 'name', coalesce(r.display_name, 'Reader'), 'avatar', r.avatar, 'xp', s.xp,
    'streak', case when this_group is null then private.streak(s.id, private.today()) end, 'isMe', s.id = (select auth.uid())) order by s.place, r.display_name, s.id)
  from (select x.*, rank() over (order by x.xp desc) place from scores x) s left join public.profiles r on r.id = s.id;
$$;

create function public.my_badges() returns jsonb language sql security invoker set search_path = '' as $$ select private.my_badges(); $$;
create function public.leaderboard(this_group uuid default null, whole_month boolean default false) returns jsonb language sql stable security invoker set search_path = '' as $$ select private.leaderboard(this_group, whole_month); $$;

revoke execute on function private.check_badges(uuid), private.badges_after_day(), private.my_badges(), private.leaderboard(uuid, boolean), public.my_badges(), public.leaderboard(uuid, boolean) from public, anon, authenticated;
grant execute on function private.my_badges(), private.leaderboard(uuid, boolean), public.my_badges(), public.leaderboard(uuid, boolean) to authenticated;
