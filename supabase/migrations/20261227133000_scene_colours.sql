-- Scene colours: the mood of each part of a chapter, asked of Sarvam once.
-- A row with no reader is shared. Only the team can make one.
insert into private.daily_limits values ('decisions', 40, 1000);

create table public.chapter_moods (
  user_id uuid default auth.uid() references auth.users (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete cascade,
  chapter_position integer not null check (chapter_position between 0 and 599),
  -- Pages read from photos can add to a chapter. Its moods are then asked again.
  paragraphs integer not null check (paragraphs > 0),
  scenes jsonb not null check (jsonb_typeof(scenes) = 'array' and length(scenes::text) < 5000),
  constraint chapter_moods_reader_chapter_key unique nulls not distinct (user_id, book_id, chapter_position, paragraphs)
);
create index chapter_moods_book_id_idx on public.chapter_moods (book_id);
alter table public.chapter_moods enable row level security;
create policy "Readers see their own and shared moods" on public.chapter_moods
  for select to authenticated using (user_id = (select auth.uid()) or user_id is null);
create policy "Readers save moods of chapters they reached" on public.chapter_moods
  for insert to authenticated with check (
    user_id = (select auth.uid()) and exists (
      select 1 from public.library_entries e
      where e.user_id = (select auth.uid()) and e.book_id = chapter_moods.book_id and chapter_moods.chapter_position <= e.furthest_chapter
    )
  );
revoke all on public.chapter_moods from anon, authenticated;
grant select on public.chapter_moods to authenticated;
grant insert (book_id, chapter_position, paragraphs, scenes) on public.chapter_moods to authenticated;

-- Counts one request to Sarvam Prism. False when today's limit is used up.
create function private.claim_decision() returns boolean
language sql security definer set search_path = '' as $$ select private.spend('decisions', 1); $$;
create function public.claim_decision() returns boolean
language sql security invoker set search_path = '' as $$ select private.claim_decision(); $$;
revoke execute on function private.claim_decision() from public;
revoke execute on function public.claim_decision() from public, anon;
grant execute on function private.claim_decision(), public.claim_decision() to authenticated;
