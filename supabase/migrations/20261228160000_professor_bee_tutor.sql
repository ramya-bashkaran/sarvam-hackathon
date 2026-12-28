-- Professor Bee, the AI tutor: sessions, the lines of each lesson, and what each reader has learned.
-- Everything here belongs to one reader. Nobody else can read or change it.

create table public.tutor_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- The four ways to learn: teach anything, teach from a book, research a topic, voice classroom.
  mode text not null check (mode in ('teach', 'book', 'research', 'voice')),
  subject text not null check (char_length(subject) between 1 and 200),
  book_id uuid references public.books (id) on delete cascade,
  chapter_position integer check (chapter_position between 0 and 599),
  language text not null default 'en' check (language in ('en', 'ta')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- A lesson from a book needs the book. Other lessons don't have one.
  check ((mode = 'book') = (book_id is not null)),
  check (book_id is not null or chapter_position is null)
);
create index tutor_sessions_reader_idx on public.tutor_sessions (user_id, updated_at desc);
create index tutor_sessions_book_id_idx on public.tutor_sessions (book_id) where book_id is not null;

create table public.tutor_messages (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.tutor_sessions (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  role text not null check (role in ('reader', 'bee')),
  -- The step of the lesson a line belongs to. Reader lines have none.
  stage text check (stage in ('intro', 'analogy', 'depth', 'example', 'check', 'quiz', 'sources')),
  content text not null check (char_length(content) between 1 and 8000),
  -- The web pages and book passages the line draws on.
  sources jsonb not null default '[]' check (jsonb_typeof(sources) = 'array' and octet_length(sources::text) <= 20000),
  created_at timestamptz not null default now()
);
create index tutor_messages_session_idx on public.tutor_messages (session_id, created_at);
create index tutor_messages_user_id_idx on public.tutor_messages (user_id);

create table public.tutor_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  topic text not null check (char_length(topic) between 1 and 200),
  level text not null default 'beginner' check (level in ('beginner', 'intermediate', 'advanced')),
  mastery_score integer not null default 0 check (mastery_score between 0 and 100),
  quizzes_taken integer not null default 0 check (quizzes_taken between 0 and 10000),
  updated_at timestamptz not null default now(),
  unique (user_id, topic)
);

-- Keeps updated_at honest, since readers can't write it.
create function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
create trigger tutor_sessions_touch before update on public.tutor_sessions
  for each row execute function private.touch_updated_at();
create trigger tutor_progress_touch before update on public.tutor_progress
  for each row execute function private.touch_updated_at();

alter table public.tutor_sessions enable row level security;
alter table public.tutor_messages enable row level security;
alter table public.tutor_progress enable row level security;

create policy "Readers see their own tutor sessions" on public.tutor_sessions
  for select to authenticated using (auth.uid() = user_id);
create policy "Readers start tutor sessions for books they can open" on public.tutor_sessions
  for insert to authenticated with check (
    auth.uid() = user_id and (book_id is null or exists (select 1 from public.books b where b.id = book_id))
  );
create policy "Readers change their own tutor sessions" on public.tutor_sessions
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Readers delete their own tutor sessions" on public.tutor_sessions
  for delete to authenticated using (auth.uid() = user_id);

create policy "Readers see their own tutor messages" on public.tutor_messages
  for select to authenticated using (auth.uid() = user_id);
create policy "Readers add messages to their own tutor sessions" on public.tutor_messages
  for insert to authenticated with check (
    auth.uid() = user_id
    and exists (select 1 from public.tutor_sessions s where s.id = session_id and s.user_id = auth.uid())
  );
create policy "Readers delete their own tutor messages" on public.tutor_messages
  for delete to authenticated using (auth.uid() = user_id);

create policy "Readers see their own tutor progress" on public.tutor_progress
  for select to authenticated using (auth.uid() = user_id);
create policy "Readers add their own tutor progress" on public.tutor_progress
  for insert to authenticated with check (auth.uid() = user_id);
create policy "Readers change their own tutor progress" on public.tutor_progress
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Readers delete their own tutor progress" on public.tutor_progress
  for delete to authenticated using (auth.uid() = user_id);

revoke all on public.tutor_sessions, public.tutor_messages, public.tutor_progress from anon, authenticated;
grant select, delete on public.tutor_sessions to authenticated;
grant insert (mode, subject, book_id, chapter_position, language), update (subject, chapter_position, language)
  on public.tutor_sessions to authenticated;
grant select, delete on public.tutor_messages to authenticated;
grant insert (session_id, role, stage, content, sources) on public.tutor_messages to authenticated;
grant select, delete on public.tutor_progress to authenticated;
grant insert (topic, level, mastery_score, quizzes_taken), update (level, mastery_score, quizzes_taken)
  on public.tutor_progress to authenticated;

-- Daily limit for tutor turns: 50 for each reader, 1,500 for everyone.
insert into private.daily_limits (name, per_reader, everyone) values ('tutor', 50, 1500)
on conflict (name) do update set per_reader = excluded.per_reader, everyone = excluded.everyone;
