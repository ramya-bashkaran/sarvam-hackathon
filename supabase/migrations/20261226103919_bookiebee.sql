-- BookieBee by text: saved conversations, saved summaries and passage search.

create table public.bee_messages (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete cascade,
  chapter_position integer not null check (chapter_position between 0 and 599),
  role text not null check (role in ('reader', 'bee')),
  action text not null check (action in ('ask', 'explain', 'simplify', 'summarise', 'translate')),
  content text not null check (char_length(content) <= 12000),
  quote text not null default '' check (char_length(quote) <= 2000),
  -- Which passage each numbered link in the answer opens.
  sources jsonb not null default '[]' check (jsonb_typeof(sources) = 'array' and octet_length(sources::text) <= 60000),
  created_at timestamptz not null default now()
);

create index bee_messages_reader_idx on public.bee_messages (user_id, book_id, chapter_position, id);
create index bee_messages_book_id_idx on public.bee_messages (book_id);

-- Saved for each reader, so nobody can change what someone else reads.
create table public.chapter_summaries (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete cascade,
  chapter_position integer not null check (chapter_position between 0 and 599),
  language text not null check (language in ('en', 'ta')),
  level text not null check (level in ('beginner', 'experienced')),
  content text not null check (char_length(content) between 1 and 12000),
  sources jsonb not null default '[]' check (jsonb_typeof(sources) = 'array' and octet_length(sources::text) <= 60000),
  created_at timestamptz not null default now(),
  primary key (user_id, book_id, chapter_position, language, level)
);

create index chapter_summaries_book_id_idx on public.chapter_summaries (book_id);

alter table public.bee_messages enable row level security;
alter table public.chapter_summaries enable row level security;

create policy "Readers see their own conversations" on public.bee_messages
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Readers talk about books they can open" on public.bee_messages
  for insert to authenticated with check (
    user_id = (select auth.uid()) and exists (select 1 from public.books b where b.id = book_id)
  );
create policy "Readers delete their own conversations" on public.bee_messages
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "Readers see their own summaries" on public.chapter_summaries
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Readers save summaries of books they can open" on public.chapter_summaries
  for insert to authenticated with check (
    user_id = (select auth.uid()) and exists (select 1 from public.books b where b.id = book_id)
  );

revoke all on public.bee_messages, public.chapter_summaries from anon, authenticated;
grant select, insert, delete on public.bee_messages to authenticated;
grant select, insert on public.chapter_summaries to authenticated;

-- Finds the paragraphs that best match some words, up to and including one chapter.
-- Matches parts of words, because Tamil words change their endings and Postgres's
-- built-in word splitting breaks Tamil at vowel signs. Rare words count for more.
create function public.find_passages(book uuid, words text[], last_chapter integer, max_results integer default 8)
returns table (chapter_position integer, paragraph integer, content text)
language sql stable security invoker set search_path = '' as $$
  with places as (
    select c.position as chapter, (p.n - 1)::integer as para, p.t as body, lower(p.t) as low
    from public.chapters c cross join lateral unnest(c.paragraphs) with ordinality as p(t, n)
    where c.book_id = book and c.position <= last_chapter
  ),
  hits as (
    select pl.chapter, pl.para, w.word
    from places pl cross join (select distinct lower(u) as word from unnest(words[1:12]) as u where char_length(u) >= 2) w
    where strpos(pl.low, w.word) > 0
  ),
  common as (select h.word, count(*) as n from hits h group by h.word)
  select pl.chapter, pl.para, left(pl.body, 1200)
  from hits h join common c using (word) join places pl using (chapter, para)
  group by pl.chapter, pl.para, pl.body
  order by sum(1 / ln(1.5 + c.n)) desc, pl.chapter, pl.para
  limit least(greatest(max_results, 1), 12);
$$;

revoke execute on function public.find_passages(uuid, text[], integer, integer) from public, anon;
grant execute on function public.find_passages(uuid, text[], integer, integer) to authenticated;
