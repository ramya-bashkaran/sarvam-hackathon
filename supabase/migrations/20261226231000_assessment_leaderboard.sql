-- The final assessment, and the leaderboard.
-- An assessment follows the pattern of the chapter quiz: readers read their own questions and progress, the
-- answer key is private, and saving, grading and recording have no grant for readers (service role only).
-- The leaderboard shows a display name, avatar and XP, and only for readers who switched it on.

alter table public.profiles add column show_on_leaderboard boolean not null default false;

create table public.assessments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete cascade,
  language text not null check (language in ('en', 'ta')),
  questions jsonb not null check (
    jsonb_typeof(questions) = 'array' and jsonb_array_length(questions) between 5 and 12 and octet_length(questions::text) <= 40000
  ),
  created_at timestamptz not null default now(),
  unique (user_id, book_id, language)
);
create index assessments_book_id_idx on public.assessments (book_id);

create table private.assessment_keys (
  assessment_id uuid primary key references public.assessments (id) on delete cascade,
  answers jsonb not null check (jsonb_typeof(answers) = 'array')
);
alter table private.assessment_keys enable row level security;

-- One row for each book a reader has taken the assessment for.
create table public.assessment_progress (
  user_id uuid not null references auth.users (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete cascade,
  attempts integer not null default 0 check (attempts >= 0),
  best_correct integer not null default 0 check (best_correct >= 0),
  total integer,
  last_attempt_at timestamptz,
  primary key (user_id, book_id)
);
create index assessment_progress_book_id_idx on public.assessment_progress (book_id);

alter table public.assessments enable row level security;
alter table public.assessment_progress enable row level security;
create policy "Readers see their own assessments" on public.assessments
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Readers see their own assessment progress" on public.assessment_progress
  for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.assessments, public.assessment_progress from anon, authenticated;
grant select on public.assessments, public.assessment_progress to authenticated;

-- Saves an assessment once for each reader, book and language. Only for a book the reader has read to its last chapter.
create function public.assessment_save(reader uuid, book uuid, lang text, items jsonb, answers jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  made uuid;
begin
  perform pg_advisory_xact_lock(hashtext('readora_assessments'));
  select a.id into made from public.assessments a where a.user_id = reader and a.book_id = book and a.language = lang;
  if found then return made; end if;

  if not exists (
    select 1 from public.library_entries e join public.books b on b.id = e.book_id
    where e.user_id = reader and e.book_id = book and b.chapter_count > 0 and e.furthest_chapter >= b.chapter_count - 1
  ) then
    raise exception 'book_not_finished' using errcode = 'P0002';
  end if;
  if jsonb_typeof(items) <> 'array' or jsonb_typeof(answers) <> 'array'
    or jsonb_array_length(items) not between 5 and 12 or jsonb_array_length(answers) <> jsonb_array_length(items)
    or exists (select 1 from jsonb_array_elements(answers) a where a::text !~ '^[0-4]$') then
    raise exception 'invalid_quiz' using errcode = 'P0001';
  end if;

  insert into public.assessments (user_id, book_id, language, questions) values (reader, book, lang, items) returning id into made;
  insert into private.assessment_keys (assessment_id, answers) values (made, answers);
  return made;
end;
$$;

-- The answer key of a reader's own assessment, for grading.
create function public.assessment_key(reader uuid, assessment uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  found_key jsonb;
begin
  select jsonb_build_object('answers', k.answers, 'book', a.book_id) into found_key
  from public.assessments a join private.assessment_keys k on k.assessment_id = a.id
  where a.id = assessment and a.user_id = reader;
  if found_key is null then
    raise exception 'quiz_not_found' using errcode = 'P0002';
  end if;
  return found_key;
end;
$$;

-- Records one graded attempt. XP is paid only for correct answers beyond the reader's best so far, in one step
-- under a lock. An assessment never costs a life, and it can't be taken while locked.
create function public.assessment_record(reader uuid, assessment uuid, correct integer, total integer, per_correct integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  a public.assessments;
  st private.play_state;
  prog public.assessment_progress;
  before_best integer;
  award integer;
begin
  if total not between 5 and 12 or correct not between 0 and total or per_correct not between 1 and 50 then
    raise exception 'invalid_result' using errcode = 'P0001';
  end if;
  select * into a from public.assessments z where z.id = assessment and z.user_id = reader;
  if not found then
    raise exception 'quiz_not_found' using errcode = 'P0002';
  end if;
  st := private.settle_play_state(reader);
  if st.lives = 0 then
    raise exception 'locked' using errcode = 'P0001';
  end if;

  insert into public.assessment_progress (user_id, book_id) values (reader, a.book_id) on conflict do nothing;
  select * into prog from public.assessment_progress p where p.user_id = reader and p.book_id = a.book_id for update;
  before_best := prog.best_correct;
  award := greatest(0, correct - before_best) * per_correct;
  update public.assessment_progress p
  set attempts = p.attempts + 1, best_correct = greatest(p.best_correct, correct), total = assessment_record.total, last_attempt_at = now()
  where p.user_id = reader and p.book_id = a.book_id;
  perform private.add_xp(reader, 'assessment', award);
  return jsonb_build_object('xp', award, 'best_before', before_best, 'first', prog.attempts = 0);
end;
$$;

revoke execute on function
  public.assessment_save(uuid, uuid, text, jsonb, jsonb), public.assessment_key(uuid, uuid),
  public.assessment_record(uuid, uuid, integer, integer, integer)
from public, anon, authenticated;
grant execute on function
  public.assessment_save(uuid, uuid, text, jsonb, jsonb), public.assessment_key(uuid, uuid),
  public.assessment_record(uuid, uuid, integer, integer, integer)
to service_role;

-- Leaderboard ------------------------------------------------------------------------------------------------
-- Total XP for a period, for readers who switched the board on. Weeks start on Monday and months on the 1st,
-- by the clock in India like the daily limits.
create function private.board_since(period text) returns timestamptz
language sql stable set search_path = '' as $$
  select case period
    when 'week' then date_trunc('week', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'
    when 'month' then date_trunc('month', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'
    else '-infinity'::timestamptz
  end;
$$;

-- The top of the board. Only the name, avatar and XP of readers who opted in, and whether the row is the caller's.
create function private.leaderboard_top(period text, max_rows integer) returns table (
  place bigint, name text, picture jsonb, points bigint, mine boolean
)
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  since timestamptz := private.board_since(period);
begin
  if reader is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if period not in ('all', 'week', 'month') then
    raise exception 'invalid_period' using errcode = 'P0001';
  end if;
  return query
  with totals as (
    select p.id, p.display_name, p.avatar, sum(x.amount)::bigint as total
    from public.profiles p join private.xp_ledger x on x.user_id = p.id
    where p.show_on_leaderboard and x.created_at >= since
    group by p.id, p.display_name, p.avatar
  )
  select rank() over (order by t.total desc), t.display_name, t.avatar, t.total, t.id = reader
  from totals t
  order by t.total desc, t.display_name
  limit least(greatest(max_rows, 1), 50);
end;
$$;

-- The caller's own place, whether or not they are on the board. The place counts only readers who are on it.
create function private.leaderboard_me(period text) returns table (place bigint, points bigint, listed boolean)
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  since timestamptz := private.board_since(period);
  mine bigint;
begin
  if reader is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if period not in ('all', 'week', 'month') then
    raise exception 'invalid_period' using errcode = 'P0001';
  end if;
  select coalesce(sum(x.amount), 0)::bigint into mine from private.xp_ledger x where x.user_id = reader and x.created_at >= since;
  return query select
    1 + (
      select count(*) from (
        select x.user_id from public.profiles p join private.xp_ledger x on x.user_id = p.id
        where p.show_on_leaderboard and x.created_at >= since
        group by x.user_id having sum(x.amount) > mine
      ) above
    ),
    mine,
    coalesce((select p.show_on_leaderboard from public.profiles p where p.id = reader), false);
end;
$$;

revoke execute on function private.board_since(text), private.leaderboard_top(text, integer), private.leaderboard_me(text) from public;
grant execute on function private.leaderboard_top(text, integer), private.leaderboard_me(text) to authenticated;

create function public.leaderboard_top(period text, max_rows integer) returns table (
  place bigint, name text, picture jsonb, points bigint, mine boolean
)
language sql security invoker set search_path = '' as $$ select * from private.leaderboard_top(period, max_rows); $$;
create function public.leaderboard_me(period text) returns table (place bigint, points bigint, listed boolean)
language sql security invoker set search_path = '' as $$ select * from private.leaderboard_me(period); $$;
revoke execute on function public.leaderboard_top(text, integer), public.leaderboard_me(text) from public, anon;
grant execute on function public.leaderboard_top(text, integer), public.leaderboard_me(text) to authenticated;
