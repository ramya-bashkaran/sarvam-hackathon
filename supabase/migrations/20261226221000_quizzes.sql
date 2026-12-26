-- Chapter quizzes: the questions, a private answer key, and how each reader has done.
-- Readers can read their own questions and progress. They can't save a quiz, see an answer key or record a
-- result: those functions have no grant for readers, and run only from the server with the service role.

create table public.quizzes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete cascade,
  chapter_position integer not null check (chapter_position between 0 and 599),
  language text not null check (language in ('en', 'ta')),
  -- Questions and options only. The answers are in private.quiz_keys.
  questions jsonb not null check (
    jsonb_typeof(questions) = 'array' and jsonb_array_length(questions) between 3 and 5 and octet_length(questions::text) <= 20000
  ),
  created_at timestamptz not null default now(),
  unique (user_id, book_id, chapter_position, language)
);
create index quizzes_book_id_idx on public.quizzes (book_id);

create table private.quiz_keys (
  quiz_id uuid primary key references public.quizzes (id) on delete cascade,
  -- The right option for each question, by position.
  answers jsonb not null check (jsonb_typeof(answers) = 'array')
);
alter table private.quiz_keys enable row level security;

-- One row for each chapter a reader has skipped or tried.
create table public.quiz_progress (
  user_id uuid not null references auth.users (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete cascade,
  chapter_position integer not null check (chapter_position between 0 and 599),
  -- A skip is never given back, even if the reader takes the quiz later.
  skipped_at timestamptz,
  attempts integer not null default 0 check (attempts >= 0),
  best_correct integer,
  total integer,
  best_xp integer not null default 0 check (best_xp >= 0),
  last_attempt_at timestamptz,
  primary key (user_id, book_id, chapter_position)
);
create index quiz_progress_book_id_idx on public.quiz_progress (book_id);

alter table public.quizzes enable row level security;
alter table public.quiz_progress enable row level security;
create policy "Readers see their own quizzes" on public.quizzes
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Readers see their own quiz progress" on public.quiz_progress
  for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.quizzes, public.quiz_progress from anon, authenticated;
grant select on public.quizzes, public.quiz_progress to authenticated;

-- Saves a quiz once for each reader, chapter and language. Returns the saved one if there already is one.
create function public.quiz_save(reader uuid, book uuid, chapter integer, lang text, items jsonb, answers jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  made uuid;
begin
  perform pg_advisory_xact_lock(hashtext('readora_quizzes'));
  select q.id into made from public.quizzes q
  where q.user_id = reader and q.book_id = book and q.chapter_position = chapter and q.language = lang;
  if found then return made; end if;

  if not exists (
    select 1 from public.library_entries e join public.chapters c on c.book_id = e.book_id
    where e.user_id = reader and e.book_id = book and c.position = chapter and chapter <= e.furthest_chapter
  ) then
    raise exception 'chapter_not_found' using errcode = 'P0002';
  end if;
  if jsonb_typeof(items) <> 'array' or jsonb_typeof(answers) <> 'array'
    or jsonb_array_length(items) not between 3 and 5 or jsonb_array_length(answers) <> jsonb_array_length(items)
    or exists (select 1 from jsonb_array_elements(answers) a where a::text !~ '^[0-4]$') then
    raise exception 'invalid_quiz' using errcode = 'P0001';
  end if;

  insert into public.quizzes (user_id, book_id, chapter_position, language, questions)
  values (reader, book, chapter, lang, items) returning id into made;
  insert into private.quiz_keys (quiz_id, answers) values (made, answers);
  return made;
end;
$$;

-- The answer key and place of a reader's own quiz, for grading.
create function public.quiz_key(reader uuid, quiz uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  found_key jsonb;
begin
  select jsonb_build_object('answers', k.answers, 'book', q.book_id, 'chapter', q.chapter_position) into found_key
  from public.quizzes q join private.quiz_keys k on k.quiz_id = q.id
  where q.id = quiz and q.user_id = reader;
  if found_key is null then
    raise exception 'quiz_not_found' using errcode = 'P0002';
  end if;
  return found_key;
end;
$$;

-- Records one graded attempt. The score and XP come from the server. What depends on earlier attempts is
-- decided here, in one step: only the first attempt can cost a life, and a retake earns only the XP it adds.
create function public.quiz_record(reader uuid, quiz uuid, correct integer, total integer, low boolean, xp integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  q public.quizzes;
  st private.play_state;
  prog public.quiz_progress;
  first_try boolean;
  award integer;
  lives integer;
begin
  if total not between 3 and 5 or correct not between 0 and total or xp not between 0 and 500 then
    raise exception 'invalid_result' using errcode = 'P0001';
  end if;
  select * into q from public.quizzes z where z.id = quiz and z.user_id = reader;
  if not found then
    raise exception 'quiz_not_found' using errcode = 'P0002';
  end if;
  st := private.settle_play_state(reader);
  if st.lives = 0 then
    raise exception 'locked' using errcode = 'P0001';
  end if;

  insert into public.quiz_progress (user_id, book_id, chapter_position) values (reader, q.book_id, q.chapter_position)
  on conflict do nothing;
  select * into prog from public.quiz_progress p
  where p.user_id = reader and p.book_id = q.book_id and p.chapter_position = q.chapter_position for update;
  first_try := prog.attempts = 0;
  award := greatest(0, xp - prog.best_xp);
  update public.quiz_progress p
  set attempts = p.attempts + 1, best_correct = greatest(coalesce(p.best_correct, 0), correct), total = quiz_record.total,
      best_xp = greatest(p.best_xp, xp), last_attempt_at = now()
  where p.user_id = reader and p.book_id = q.book_id and p.chapter_position = q.chapter_position;
  perform private.add_xp(reader, 'quiz', award);

  lives := st.lives;
  if low and first_try then
    lives := private.lose_life(reader, q.book_id, q.chapter_position);
  end if;
  return jsonb_build_object('first', first_try, 'lives', lives, 'xp', award, 'locked', lives = 0);
end;
$$;

-- Skips a chapter's quiz, up to a number of skips in the whole book. Returns the skips left.
create function public.quiz_skip(reader uuid, book uuid, chapter integer, max_skips integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  used integer;
  prog public.quiz_progress;
begin
  if not exists (
    select 1 from public.library_entries e join public.chapters c on c.book_id = e.book_id
    where e.user_id = reader and e.book_id = book and c.position = chapter and chapter <= e.furthest_chapter
  ) then
    raise exception 'chapter_not_found' using errcode = 'P0002';
  end if;
  perform pg_advisory_xact_lock(hashtext('readora_skips_' || reader::text));
  select count(*) into used from public.quiz_progress p where p.user_id = reader and p.book_id = book and p.skipped_at is not null;
  select * into prog from public.quiz_progress p where p.user_id = reader and p.book_id = book and p.chapter_position = chapter;
  if found and (prog.skipped_at is not null or prog.attempts > 0) then
    return greatest(0, max_skips - used);
  end if;
  if used >= max_skips then
    raise exception 'no_skips_left' using errcode = 'P0001';
  end if;
  insert into public.quiz_progress (user_id, book_id, chapter_position, skipped_at) values (reader, book, chapter, now())
  on conflict (user_id, book_id, chapter_position) do update set skipped_at = now();
  return max_skips - used - 1;
end;
$$;

revoke execute on function
  public.quiz_save(uuid, uuid, integer, text, jsonb, jsonb), public.quiz_key(uuid, uuid),
  public.quiz_record(uuid, uuid, integer, integer, boolean, integer), public.quiz_skip(uuid, uuid, integer, integer)
from public, anon, authenticated;
grant execute on function
  public.quiz_save(uuid, uuid, integer, text, jsonb, jsonb), public.quiz_key(uuid, uuid),
  public.quiz_record(uuid, uuid, integer, integer, boolean, integer), public.quiz_skip(uuid, uuid, integer, integer)
to service_role;
