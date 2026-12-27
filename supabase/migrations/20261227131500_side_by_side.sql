-- Side by side: a paragraph in the other language, or Tamil in English letters. Each one is paid for once.
-- A row with no reader is shared. Only the team can make one.
insert into private.daily_limits values ('side_by_side', 5000, 20000);

create table public.side_texts (
  user_id uuid default auth.uid() references auth.users (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete cascade,
  chapter_position integer not null check (chapter_position between 0 and 599),
  paragraph integer not null check (paragraph >= 0),
  side text not null check (side in ('ta', 'en', 'letters')),
  -- Changes with the paragraph's words or the translator, so old text is never shown beside new.
  version text not null check (version ~ '^[0-9a-f]{16}$'),
  content text not null check (char_length(content) between 1 and 12000),
  constraint side_texts_reader_paragraph_key unique nulls not distinct (user_id, book_id, chapter_position, side, paragraph, version)
);
create index side_texts_book_id_idx on public.side_texts (book_id);
alter table public.side_texts enable row level security;
create policy "Readers see their own and shared side texts" on public.side_texts
  for select to authenticated using (user_id = (select auth.uid()) or user_id is null);
create policy "Readers save side texts of chapters they reached" on public.side_texts
  for insert to authenticated with check (
    user_id = (select auth.uid()) and exists (
      select 1 from public.library_entries e
      where e.user_id = (select auth.uid()) and e.book_id = side_texts.book_id and side_texts.chapter_position <= e.furthest_chapter
    )
  );
revoke all on public.side_texts from anon, authenticated;
grant select on public.side_texts to authenticated;
grant insert (book_id, chapter_position, paragraph, side, version, content) on public.side_texts to authenticated;

-- Counts the characters of one paragraph. False when today's limit is used up.
create function private.claim_side(characters integer) returns boolean
language sql security definer set search_path = '' as $$ select private.spend('side_by_side', characters); $$;
create function public.claim_side(characters integer) returns boolean
language sql security invoker set search_path = '' as $$ select private.claim_side(characters); $$;
revoke execute on function private.claim_side(integer) from public;
revoke execute on function public.claim_side(integer) from public, anon;
grant execute on function private.claim_side(integer), public.claim_side(integer) to authenticated;
