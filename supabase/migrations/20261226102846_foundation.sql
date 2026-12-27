-- Readora foundation: profiles, books, library, annotations and AI allowance.
-- Every reader (guests included) has the `authenticated` role, so each policy
-- also checks who owns the row.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- Profiles -------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default 'Reader' check (char_length(display_name) between 1 and 40),
  level text not null default 'beginner' check (level in ('beginner', 'experienced')),
  language text not null default 'en' check (language in ('en', 'ta')),
  daily_minutes smallint not null default 10 check (daily_minutes between 5 and 180),
  created_at timestamptz not null default now()
);

-- Books ----------------------------------------------------------------------
-- owner_id is null for ready books, which every reader can open.

create table public.books (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 300),
  author text not null default '' check (char_length(author) <= 300),
  language text not null default 'en' check (language in ('en', 'ta', 'other')),
  format text not null check (format in ('pdf', 'epub', 'txt', 'docx')),
  genre text not null default 'general' check (genre in (
    'general', 'scifi', 'fantasy', 'romance', 'horror', 'children', 'study', 'mystery', 'history'
  )),
  topics text[] not null default '{}' check (cardinality(topics) <= 12),
  reading_level text not null default '' check (char_length(reading_level) <= 40),
  description text not null default '' check (char_length(description) <= 1000),
  analysis_status text not null default 'pending' check (analysis_status in ('pending', 'done', 'failed')),
  chapter_count integer not null default 0 check (chapter_count between 0 and 600),
  word_count integer not null default 0 check (word_count >= 0),
  created_at timestamptz not null default now()
);

create index books_owner_id_idx on public.books (owner_id);

create table public.chapters (
  book_id uuid not null references public.books (id) on delete cascade,
  position integer not null check (position between 0 and 599),
  title text not null check (char_length(title) between 1 and 300),
  paragraphs text[] not null check (cardinality(paragraphs) between 1 and 20000),
  primary key (book_id, position)
);

-- One reader's relationship with one book ------------------------------------

create table public.library_entries (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete cascade,
  shelf text not null default 'want' check (shelf in ('want', 'reading', 'finished')),
  chapter_position integer not null default 0 check (chapter_position >= 0),
  paragraph integer not null default 0 check (paragraph >= 0),
  -- The furthest chapter reached. Spoiler limits use this, not the current page.
  furthest_chapter integer not null default 0 check (furthest_chapter >= 0),
  percent smallint not null default 0 check (percent between 0 and 100),
  theme_override text check (theme_override in (
    'general', 'scifi', 'fantasy', 'romance', 'horror', 'children', 'study', 'mystery', 'history'
  )),
  added_at timestamptz not null default now(),
  last_opened_at timestamptz,
  primary key (user_id, book_id)
);

create index library_entries_book_id_idx on public.library_entries (book_id);

create table public.annotations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete cascade,
  kind text not null check (kind in ('bookmark', 'highlight', 'note')),
  chapter_position integer not null check (chapter_position >= 0),
  paragraph integer not null check (paragraph >= 0),
  start_offset integer not null default 0 check (start_offset >= 0),
  end_offset integer not null default 0 check (end_offset >= start_offset),
  quote text not null default '' check (char_length(quote) <= 5000),
  note text not null default '' check (char_length(note) <= 5000),
  created_at timestamptz not null default now()
);

create index annotations_user_book_idx on public.annotations (user_id, book_id, chapter_position);
create index annotations_book_id_idx on public.annotations (book_id);

-- Row level security ---------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.books enable row level security;
alter table public.chapters enable row level security;
alter table public.library_entries enable row level security;
alter table public.annotations enable row level security;

create policy "Readers see their own profile" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);
create policy "Readers create their own profile" on public.profiles
  for insert to authenticated with check ((select auth.uid()) = id);
create policy "Readers update their own profile" on public.profiles
  for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

create policy "Readers see their own and ready books" on public.books
  for select to authenticated using (owner_id = (select auth.uid()) or owner_id is null);
create policy "Readers add their own books" on public.books
  for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "Readers update their own books" on public.books
  for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "Readers remove their own books" on public.books
  for delete to authenticated using (owner_id = (select auth.uid()));

create policy "Readers see chapters of books they can open" on public.chapters
  for select to authenticated using (
    exists (select 1 from public.books b where b.id = book_id
            and (b.owner_id = (select auth.uid()) or b.owner_id is null))
  );
create policy "Readers add chapters to their own books" on public.chapters
  for insert to authenticated with check (
    exists (select 1 from public.books b where b.id = book_id and b.owner_id = (select auth.uid()))
  );

create policy "Readers see their own library" on public.library_entries
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Readers add books they can open" on public.library_entries
  for insert to authenticated with check (
    user_id = (select auth.uid()) and exists (select 1 from public.books b where b.id = book_id)
  );
create policy "Readers update their own library" on public.library_entries
  for update to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and exists (select 1 from public.books b where b.id = book_id));
create policy "Readers remove from their own library" on public.library_entries
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "Readers see their own annotations" on public.annotations
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Readers annotate books they can open" on public.annotations
  for insert to authenticated with check (
    user_id = (select auth.uid()) and exists (select 1 from public.books b where b.id = book_id)
  );
create policy "Readers update their own annotations" on public.annotations
  for update to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and exists (select 1 from public.books b where b.id = book_id));
create policy "Readers delete their own annotations" on public.annotations
  for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.profiles, public.books, public.chapters, public.library_entries, public.annotations
  from anon, authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.books, public.library_entries, public.annotations to authenticated;
grant select, insert on public.chapters to authenticated;

-- Keep one account from filling the database ---------------------------------

create function private.limit_books_per_reader() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if new.owner_id is not null
     and (select count(*) from public.books where owner_id = new.owner_id) >= 40 then
    raise exception 'book_limit_reached' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger limit_books_per_reader before insert on public.books
  for each row execute function private.limit_books_per_reader();

-- Saves a book, its chapters and the library entry together, or not at all ----

create function public.create_book(book jsonb, chapters jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  new_id uuid;
begin
  if jsonb_typeof(chapters) <> 'array' or jsonb_array_length(chapters) not between 1 and 600 then
    raise exception 'invalid_chapters' using errcode = 'P0001';
  end if;
  if octet_length(chapters::text) > 20000000 then
    raise exception 'book_too_long' using errcode = 'P0001';
  end if;

  insert into public.books (title, author, language, format, chapter_count, word_count)
  values (
    book ->> 'title', coalesce(book ->> 'author', ''), book ->> 'language', book ->> 'format',
    jsonb_array_length(chapters), coalesce((book ->> 'wordCount')::integer, 0)
  )
  returning id into new_id;

  insert into public.chapters (book_id, position, title, paragraphs)
  select new_id, (c.ord - 1)::integer, c.item ->> 'title',
         array(select p.value from jsonb_array_elements_text(c.item -> 'paragraphs') with ordinality as p(value, n) order by p.n)
  from jsonb_array_elements(chapters) with ordinality as c(item, ord);

  insert into public.library_entries (book_id) values (new_id);
  return new_id;
end;
$$;

revoke execute on function public.create_book(jsonb, jsonb) from public, anon;
grant execute on function public.create_book(jsonb, jsonb) to authenticated;

-- Daily AI allowance ---------------------------------------------------------
-- Kept out of the public schema so readers can't reset their own count.

create table private.ai_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  uses integer not null default 0,
  primary key (user_id, day)
);
create index ai_usage_day_idx on private.ai_usage (day);
alter table private.ai_usage enable row level security;

-- Counts one AI request. Returns how many are left today, or -1 when there are none.
create function private.use_ai_allowance() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  today date := (now() at time zone 'Asia/Kolkata')::date;
  per_reader constant integer := 60;
  everyone constant integer := 2000;
  used integer;
begin
  if reader is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if (select coalesce(sum(u.uses), 0) from private.ai_usage u where u.day = today) >= everyone then
    return -1;
  end if;
  insert into private.ai_usage as u (user_id, day, uses) values (reader, today, 1)
  on conflict (user_id, day) do update set uses = u.uses + 1 where u.uses < per_reader
  returning u.uses into used;
  return case when used is null then -1 else per_reader - used end;
end;
$$;

revoke execute on function private.use_ai_allowance() from public;
grant execute on function private.use_ai_allowance() to authenticated;

create function public.use_ai_allowance() returns integer
language sql security invoker set search_path = '' as $$ select private.use_ai_allowance(); $$;

revoke execute on function public.use_ai_allowance() from public, anon;
grant execute on function public.use_ai_allowance() to authenticated;
