-- XP, lives, streaks and quizzes. Everything here is changed only by functions, never by the browser.

create function private.today() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'Asia/Kolkata')::date; $$;

-- One row for each day a reader does something. All five lives come back with a new day.
create table public.reader_days (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  seconds integer not null default 0 check (seconds between 0 and 90000),
  active boolean not null default false,
  xp integer not null default 0 check (xp between 0 and 300),
  lives smallint not null default 5 check (lives between 0 and 5),
  lives_won smallint not null default 0 check (lives_won between 0 and 3),
  read_at timestamptz,
  primary key (user_id, day)
);

create table public.xp_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('answer', 'quiz', 'talk', 'card', 'game', 'recall')),
  -- What earned it. Each thing earns XP once.
  about text not null check (char_length(about) between 1 and 200),
  amount integer not null check (amount between 0 and 100),
  day date not null default private.today(),
  created_at timestamptz not null default now(),
  unique (user_id, kind, about)
);
create index xp_events_reader_day_idx on public.xp_events (user_id, day);

-- Questions for a chapter. A set with no owner is shared, and only the team can make one.
create table public.quiz_sets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete cascade,
  chapter_position integer not null check (chapter_position between 0 and 599),
  language text not null check (language in ('en', 'ta')),
  difficulty smallint not null check (difficulty between 1 and 3),
  -- [{"type": "choice", "question": "...", "options": ["...", "..."]}]. The answers are kept apart.
  questions jsonb not null check (jsonb_typeof(questions) = 'array' and jsonb_array_length(questions) between 3 and 5),
  created_at timestamptz not null default now()
);
create index quiz_sets_chapter_idx on public.quiz_sets (book_id, chapter_position, language);
create index quiz_sets_owner_idx on public.quiz_sets (owner_id);

-- [{"answer": 2, "why": "...", "paragraph": 14}], out of the reader's reach until each question is answered.
create table private.quiz_keys (
  set_id uuid primary key references public.quiz_sets (id) on delete cascade,
  keys jsonb not null check (jsonb_typeof(keys) = 'array')
);

create table public.quizzes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  set_id uuid not null references public.quiz_sets (id) on delete cascade,
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  score smallint not null default 0 check (score between 0 and 5),
  unique (user_id, set_id)
);
create index quizzes_reader_idx on public.quizzes (user_id, finished_at desc);
create index quizzes_set_id_idx on public.quizzes (set_id);

create table public.quiz_answers (
  quiz_id uuid not null references public.quizzes (id) on delete cascade,
  question smallint not null check (question between 0 and 4),
  choice smallint not null check (choice between 0 and 9),
  answer smallint not null,
  correct boolean not null,
  why text not null default '',
  paragraph integer,
  created_at timestamptz not null default now(),
  primary key (quiz_id, question)
);

alter table public.reader_days enable row level security;
alter table public.xp_events enable row level security;
alter table public.quiz_sets enable row level security;
alter table private.quiz_keys enable row level security;
alter table public.quizzes enable row level security;
alter table public.quiz_answers enable row level security;

create policy "Readers see their own days" on public.reader_days for select to authenticated using (user_id = (select auth.uid()));
create policy "Readers see their own XP" on public.xp_events for select to authenticated using (user_id = (select auth.uid()));
create policy "Readers see their own and shared questions" on public.quiz_sets
  for select to authenticated using (owner_id = (select auth.uid()) or owner_id is null);
create policy "Readers see their own quizzes" on public.quizzes for select to authenticated using (user_id = (select auth.uid()));
create policy "Readers see their own answers" on public.quiz_answers
  for select to authenticated using (exists (select 1 from public.quizzes q where q.id = quiz_id and q.user_id = (select auth.uid())));

revoke all on public.reader_days, public.xp_events, public.quiz_sets, public.quizzes, public.quiz_answers from anon, authenticated;
grant select on public.reader_days, public.xp_events, public.quiz_sets, public.quizzes, public.quiz_answers to authenticated;

-- Rules ------------------------------------------------------------------------

-- Gives XP once for each thing, up to 300 a day. Returns how much was given.
create function private.award(reader uuid, what text, thing text, points integer, counts boolean) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  so_far integer;
  given integer;
begin
  insert into public.reader_days (user_id, day) values (reader, private.today()) on conflict do nothing;
  select d.xp into so_far from public.reader_days d where d.user_id = reader and d.day = private.today() for update;
  insert into public.xp_events (user_id, kind, about, amount) values (reader, what, thing, least(points, 300 - so_far))
  on conflict on constraint xp_events_user_id_kind_about_key do nothing returning amount into given;
  update public.reader_days d set xp = d.xp + coalesce(given, 0), active = d.active or counts
  where d.user_id = reader and d.day = private.today();
  return coalesce(given, 0);
end;
$$;

-- Days in a row with real reading. Today isn't over yet, and one missed day a week is forgiven.
create function private.streak(reader uuid, today date) returns integer
language plpgsql stable security definer set search_path = '' as $$
declare
  d date := today;
  days integer := 0;
  missed date;
begin
  if not exists (select 1 from public.reader_days r where r.user_id = reader and r.day = d and r.active) then d := d - 1; end if;
  loop
    if exists (select 1 from public.reader_days r where r.user_id = reader and r.day = d and r.active) then
      days := days + 1;
    elsif (missed is null or missed - d >= 7) and exists (select 1 from public.reader_days r where r.user_id = reader and r.day = d - 1 and r.active) then
      missed := d;
    else
      return days;
    end if;
    d := d - 1;
  end loop;
end;
$$;

-- Everything the header and home page show.
create function private.play_status() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'xp', (select coalesce(sum(e.amount), 0) from public.xp_events e where e.user_id = me.id),
    'xpToday', coalesce(d.xp, 0), 'lives', coalesce(d.lives, 5), 'livesWon', coalesce(d.lives_won, 0),
    'secondsToday', coalesce(d.seconds, 0), 'activeToday', coalesce(d.active, false),
    'streak', private.streak(me.id, private.today()))
  from (select (select auth.uid()) as id) me
  left join public.reader_days d on d.user_id = me.id and d.day = private.today()
  where me.id is not null;
$$;

-- The reader is still on the page. The time counted is the gap since the last signal, measured here.
create function private.keep_reading() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  insert into public.reader_days as d (user_id, day, read_at) values ((select auth.uid()), private.today(), now())
  on conflict (user_id, day) do update set
    seconds = d.seconds + case when now() - d.read_at <= interval '75 seconds' then extract(epoch from now() - d.read_at)::integer else 0 end,
    active = d.active or d.seconds + case when now() - d.read_at <= interval '75 seconds' then extract(epoch from now() - d.read_at)::integer else 0 end >= 300,
    read_at = now();
end;
$$;

-- A conversation counts once the reader has said something twice.
create function private.talk_earns_xp() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.talk_lines l where l.talk_id = new.id and l.role = 'reader') >= 2 then
    perform private.award(new.user_id, 'talk', new.book_id || ':' || new.chapter_position, 20, true);
  end if;
  return new;
end;
$$;
create trigger talk_earns_xp after update of finished_at on public.talks
  for each row when (old.finished_at is null and new.finished_at is not null) execute function private.talk_earns_xp();

create function private.card_earns_xp() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.award(new.user_id, 'card', coalesce(new.talk_id, new.id)::text, 30, true);
  return new;
end;
$$;
create trigger card_earns_xp after insert on public.cards for each row execute function private.card_earns_xp();

-- Quizzes ------------------------------------------------------------------------

-- Saves questions the server has checked. Three sets for each chapter and language.
create function private.create_quiz_set(book uuid, chapter integer, lang text, level integer, questions jsonb, keys jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  made uuid;
begin
  if reader is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('readora_quiz_' || reader));
  if not exists (
    select 1 from public.library_entries e join public.chapters c on c.book_id = e.book_id
    where e.user_id = reader and e.book_id = book and c.position = chapter and chapter <= e.furthest_chapter
  ) then
    raise exception 'chapter_not_found' using errcode = 'P0002';
  end if;
  if (select count(*) from public.quiz_sets s where s.owner_id = reader and s.book_id = book and s.chapter_position = chapter and s.language = lang) >= 3 then
    return null;
  end if;
  if jsonb_typeof(questions) <> 'array' or jsonb_typeof(keys) <> 'array' or jsonb_array_length(questions) <> jsonb_array_length(keys)
    or octet_length(questions::text) > 20000 or octet_length(keys::text) > 20000
    or exists (
      select 1 from jsonb_array_elements(questions) with ordinality q (item, n) join jsonb_array_elements(keys) with ordinality k (item, n) using (n)
      where coalesce(q.item ->> 'type', '') not in ('choice', 'truth', 'blank')
        or coalesce(jsonb_typeof(q.item -> 'options'), '') <> 'array' or jsonb_array_length(q.item -> 'options') not between 2 and 4
        or coalesce((k.item ->> 'answer')::integer, -1) not between 0 and jsonb_array_length(q.item -> 'options') - 1
    ) then
    raise exception 'invalid_quiz' using errcode = 'P0001';
  end if;
  insert into public.quiz_sets (owner_id, book_id, chapter_position, language, difficulty, questions)
  values (reader, book, chapter, lang, level, questions) returning id into made;
  insert into private.quiz_keys values (made, keys);
  return made;
end;
$$;

-- Opens a set of questions, or returns to it.
create function private.start_quiz(quiz_set uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  opened uuid;
begin
  if not exists (
    select 1 from public.quiz_sets s join public.library_entries e on e.book_id = s.book_id and e.user_id = reader
    where s.id = quiz_set and (s.owner_id = reader or s.owner_id is null) and s.chapter_position <= e.furthest_chapter
  ) then
    raise exception 'quiz_not_found' using errcode = 'P0002';
  end if;
  insert into public.quizzes (user_id, set_id) values (reader, quiz_set) on conflict do nothing;
  select q.id into opened from public.quizzes q where q.user_id = reader and q.set_id = quiz_set;
  return opened;
end;
$$;

-- Marks one answer. A wrong one costs a life. With no lives left, quizzes wait until a game or a new day.
create function private.answer_quiz(quiz uuid, question integer, choice integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  taking public.quizzes;
  about public.quiz_sets;
  key jsonb;
  past public.quiz_answers;
  lives_left integer;
  correct boolean;
  earned integer := 0;
  answered integer;
begin
  select * into taking from public.quizzes q where q.id = quiz and q.user_id = reader for update;
  if not found then
    raise exception 'quiz_not_found' using errcode = 'P0002';
  end if;
  select * into about from public.quiz_sets s where s.id = taking.set_id;
  select k.keys -> question into key from private.quiz_keys k where k.set_id = taking.set_id;
  if key is null or question < 0 or choice not between 0 and jsonb_array_length(about.questions -> question -> 'options') - 1 then
    raise exception 'question_not_found' using errcode = 'P0002';
  end if;

  insert into public.reader_days (user_id, day) values (reader, private.today()) on conflict do nothing;
  select d.lives into lives_left from public.reader_days d where d.user_id = reader and d.day = private.today() for update;

  select * into past from public.quiz_answers a where a.quiz_id = quiz and a.question = answer_quiz.question;
  if not found then
    if lives_left = 0 then
      return jsonb_build_object('status', 'no_lives', 'lives', 0);
    end if;
    correct := (key ->> 'answer')::integer = choice;
    insert into public.quiz_answers (quiz_id, question, choice, answer, correct, why, paragraph)
    values (quiz, question, choice, (key ->> 'answer')::integer, correct, left(coalesce(key ->> 'why', ''), 600), (key ->> 'paragraph')::integer)
    returning * into past;
    if correct then
      earned := private.award(reader, 'answer', quiz || ':' || question, 10, false);
    else
      lives_left := lives_left - 1;
      update public.reader_days d set lives = lives_left where d.user_id = reader and d.day = private.today();
    end if;
    select count(*) into answered from public.quiz_answers a where a.quiz_id = quiz;
    if answered = jsonb_array_length(about.questions) then
      update public.quizzes q set finished_at = now(), score = (select count(*) from public.quiz_answers a where a.quiz_id = quiz and a.correct)
      where q.id = quiz;
      earned := earned + private.award(reader, 'quiz', quiz::text, 20, true);
    end if;
  end if;
  return jsonb_build_object('status', 'answered', 'question', past.question, 'choice', past.choice, 'answer', past.answer, 'correct', past.correct,
    'why', past.why, 'paragraph', past.paragraph, 'lives', lives_left, 'xp', earned,
    'finished', (select q.finished_at is not null from public.quizzes q where q.id = quiz));
end;
$$;

revoke execute on function private.today(), private.award(uuid, text, text, integer, boolean), private.streak(uuid, date), private.play_status(),
  private.keep_reading(), private.talk_earns_xp(), private.card_earns_xp(), private.create_quiz_set(uuid, integer, text, integer, jsonb, jsonb),
  private.start_quiz(uuid), private.answer_quiz(uuid, integer, integer) from public;
grant execute on function private.play_status(), private.keep_reading(), private.create_quiz_set(uuid, integer, text, integer, jsonb, jsonb),
  private.start_quiz(uuid), private.answer_quiz(uuid, integer, integer) to authenticated;

create function public.play_status() returns jsonb
language sql stable security invoker set search_path = '' as $$ select private.play_status(); $$;
create function public.keep_reading() returns void
language sql security invoker set search_path = '' as $$ select private.keep_reading(); $$;
create function public.create_quiz_set(book uuid, chapter integer, lang text, level integer, questions jsonb, keys jsonb) returns uuid
language sql security invoker set search_path = '' as $$ select private.create_quiz_set(book, chapter, lang, level, questions, keys); $$;
create function public.start_quiz(quiz_set uuid) returns uuid
language sql security invoker set search_path = '' as $$ select private.start_quiz(quiz_set); $$;
create function public.answer_quiz(quiz uuid, question integer, choice integer) returns jsonb
language sql security invoker set search_path = '' as $$ select private.answer_quiz(quiz, question, choice); $$;
revoke execute on function public.play_status(), public.keep_reading(), public.create_quiz_set(uuid, integer, text, integer, jsonb, jsonb),
  public.start_quiz(uuid), public.answer_quiz(uuid, integer, integer) from public, anon;
grant execute on function public.play_status(), public.keep_reading(), public.create_quiz_set(uuid, integer, text, integer, jsonb, jsonb),
  public.start_quiz(uuid), public.answer_quiz(uuid, integer, integer) to authenticated;
