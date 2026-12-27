-- Search by meaning. Each part of a chapter, note and card is saved as 256 numbers that stand for what it says,
-- so "the part where he forgives his friend" can be found without those words.
create extension if not exists vector with schema extensions;

-- Counted in thousands of characters read. A search counts as one.
insert into private.daily_limits values ('meaning', 2000, 10000);

create table public.chapter_meanings (
  -- A row with no reader is shared. Only the team can make one.
  user_id uuid default auth.uid() references auth.users (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete cascade,
  chapter_position integer not null check (chapter_position between 0 and 599),
  -- Pages read from photos can add to a chapter. It is then read again.
  paragraphs integer not null check (paragraphs > 0),
  -- The first paragraph of each part, and what that part means.
  starts integer[] not null,
  meanings extensions.vector(256)[] not null,
  check (cardinality(starts) = cardinality(meanings) and cardinality(starts) between 1 and 2000),
  constraint chapter_meanings_reader_chapter_key unique nulls not distinct (user_id, book_id, chapter_position, paragraphs)
);
create index chapter_meanings_book_id_idx on public.chapter_meanings (book_id);

create table public.saved_meanings (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  annotation_id uuid unique references public.annotations (id) on delete cascade,
  card_id uuid unique references public.cards (id) on delete cascade,
  meaning extensions.vector(256) not null,
  check (num_nonnulls(annotation_id, card_id) = 1)
);
create index saved_meanings_user_id_idx on public.saved_meanings (user_id);

alter table public.chapter_meanings enable row level security;
alter table public.saved_meanings enable row level security;
create policy "Readers see their own and shared meanings" on public.chapter_meanings
  for select to authenticated using (user_id = (select auth.uid()) or user_id is null);
create policy "Readers save meanings of chapters they reached" on public.chapter_meanings
  for insert to authenticated with check (
    user_id = (select auth.uid()) and exists (
      select 1 from public.library_entries e
      where e.user_id = (select auth.uid()) and e.book_id = chapter_meanings.book_id and chapter_meanings.chapter_position <= e.furthest_chapter
    )
  );
create policy "Readers see the meanings of their notes and cards" on public.saved_meanings
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Readers save the meanings of their notes and cards" on public.saved_meanings
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and (annotation_id is null or exists (select 1 from public.annotations a where a.id = annotation_id and a.user_id = (select auth.uid())))
    and (card_id is null or exists (select 1 from public.cards c where c.id = card_id and c.user_id = (select auth.uid())))
  );
revoke all on public.chapter_meanings, public.saved_meanings from anon, authenticated;
grant select on public.chapter_meanings, public.saved_meanings to authenticated;
grant insert (book_id, chapter_position, paragraphs, starts, meanings) on public.chapter_meanings to authenticated;
grant insert (annotation_id, card_id, meaning) on public.saved_meanings to authenticated;

-- An edited card means something else, so it is read again.
create function private.forget_card_meaning() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.saved_meanings s where s.card_id = new.id;
  return null;
end;
$$;
revoke execute on function private.forget_card_meaning() from public;
create trigger forget_card_meaning after update of name, idea, use_when, my_example on public.cards
  for each row execute function private.forget_card_meaning();

create function private.claim_meaning(amount integer) returns boolean
language sql security definer set search_path = '' as $$ select private.spend('meaning', amount); $$;
create function public.claim_meaning(amount integer) returns boolean
language sql security invoker set search_path = '' as $$ select private.claim_meaning(amount); $$;

-- Chapters the reader has reached that aren't ready to search, newest first, and how many there are in all.
create function public.meaning_gaps(book uuid, most integer) returns table (book_id uuid, chapter_position integer, waiting bigint)
language sql stable security invoker set search_path = '' as $$
  select e.book_id, c.position, count(*) over ()
  from public.library_entries e join public.chapters c on c.book_id = e.book_id and c.position <= e.furthest_chapter
  where e.user_id = (select auth.uid()) and e.last_opened_at is not null and (book is null or e.book_id = book) and cardinality(c.paragraphs) > 0
    and not exists (
      select 1 from public.chapter_meanings m
      where m.book_id = c.book_id and m.chapter_position = c.position and m.paragraphs = cardinality(c.paragraphs)
    )
  order by e.last_opened_at desc, c.position desc
  limit least(greatest(most, 1), 50);
$$;

-- The reader's highlights, notes and cards that aren't ready to search.
create function public.saved_gaps(most integer) returns table (kind text, id uuid, content text)
language sql stable security invoker set search_path = '' as $$
  (select a.kind, a.id, left(concat_ws(E'\n', nullif(a.note, ''), nullif(a.quote, '')), 3000)
   from public.annotations a
   where a.user_id = (select auth.uid()) and a.kind in ('note', 'highlight') and a.note || a.quote ~ '\S'
     and not exists (select 1 from public.saved_meanings s where s.annotation_id = a.id)
   order by a.created_at desc limit least(greatest(most, 1), 100))
  union all
  (select 'card', c.id, left(concat_ws(E'\n', c.name, c.idea, nullif(c.use_when, ''), nullif(c.my_example, '')), 3000)
   from public.cards c
   where c.user_id = (select auth.uid()) and not exists (select 1 from public.saved_meanings s where s.card_id = c.id)
   order by c.created_at desc limit least(greatest(most, 1), 100));
$$;

-- The parts of the reader's books closest to a question. Never past the furthest chapter they reached.
create function public.search_books(query extensions.vector, book uuid, most integer)
returns table (book_id uuid, book_title text, language text, chapter_position integer, chapter_title text, paragraph integer, last_paragraph integer, content text, distance double precision)
language sql stable security invoker set search_path = '' as $$
  with ready as (
    select distinct on (m.book_id, m.chapter_position) m.book_id, m.chapter_position, m.paragraphs, m.starts, m.meanings
    from public.chapter_meanings m join public.library_entries e on e.book_id = m.book_id
    where e.user_id = (select auth.uid()) and m.chapter_position <= e.furthest_chapter and (book is null or m.book_id = book)
    order by m.book_id, m.chapter_position, m.paragraphs desc
  ),
  near as (
    select r.book_id, r.chapter_position, v.start, coalesce(r.starts[v.i + 1], r.paragraphs) as next, v.meaning operator(extensions.<=>) query as distance
    from ready r cross join lateral unnest(r.starts, r.meanings) with ordinality as v(start, meaning, i)
    order by 5 limit least(greatest(most, 1), 20)
  )
  select n.book_id, b.title, b.language, n.chapter_position, c.title, n.start, n.next - 1,
    left(array_to_string(c.paragraphs[n.start + 1 : n.next], ' '), 1200), n.distance
  from near n join public.books b on b.id = n.book_id join public.chapters c on c.book_id = n.book_id and c.position = n.chapter_position
  order by n.distance;
$$;

-- The reader's highlights, notes and cards closest to a question.
create function public.search_saved(query extensions.vector, book uuid, most integer)
returns table (kind text, id uuid, book_id uuid, book_title text, chapter_position integer, paragraph integer, label text, content text, distance double precision)
language sql stable security invoker set search_path = '' as $$
  select coalesce(a.kind, 'card'), coalesce(a.id, c.id), coalesce(a.book_id, c.book_id), coalesce(b.title, c.book_title),
    coalesce(a.chapter_position, c.chapter_position), coalesce(a.paragraph, c.source_paragraph), coalesce(a.note, c.name), coalesce(a.quote, c.idea),
    s.meaning operator(extensions.<=>) query
  from public.saved_meanings s
    left join public.annotations a on a.id = s.annotation_id
    left join public.cards c on c.id = s.card_id
    left join public.books b on b.id = a.book_id
  where s.user_id = (select auth.uid()) and (book is null or coalesce(a.book_id, c.book_id) = book)
  order by 9 limit least(greatest(most, 1), 20);
$$;

revoke execute on function private.claim_meaning(integer) from public;
revoke execute on function public.claim_meaning(integer), public.meaning_gaps(uuid, integer), public.saved_gaps(integer),
  public.search_books(extensions.vector, uuid, integer), public.search_saved(extensions.vector, uuid, integer) from public, anon;
grant execute on function private.claim_meaning(integer), public.claim_meaning(integer), public.meaning_gaps(uuid, integer), public.saved_gaps(integer),
  public.search_books(extensions.vector, uuid, integer), public.search_saved(extensions.vector, uuid, integer) to authenticated;
