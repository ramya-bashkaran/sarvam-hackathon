-- Explain it back: the reader's latest go at each chapter, in their own words, with how clear each idea was.
alter table public.xp_events drop constraint xp_events_kind_check;
alter table public.xp_events add constraint xp_events_kind_check check (kind in ('answer', 'quiz', 'talk', 'card', 'game', 'recall', 'explain'));

create table public.explanations (
  user_id uuid not null references auth.users (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete cascade,
  chapter_position integer not null check (chapter_position between 0 and 599),
  language text not null check (language in ('en', 'ta')),
  said text not null check (char_length(said) between 20 and 2000),
  ideas jsonb not null check (jsonb_typeof(ideas) = 'array' and char_length(ideas::text) < 12000),
  feedback text not null default '' check (char_length(feedback) <= 1500),
  updated_at timestamptz not null default now(),
  primary key (user_id, book_id, chapter_position)
);
create index explanations_book_id_idx on public.explanations (book_id);
alter table public.explanations enable row level security;
create policy "Readers see their own explanations" on public.explanations for select to authenticated using (user_id = (select auth.uid()));
create policy "Readers delete their own explanations" on public.explanations for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.explanations from anon, authenticated;
grant select, delete on public.explanations to authenticated;

-- Saves an attempt and answers with the XP it earned: 15 for taking part, once a chapter, however clear it was.
create function private.save_explanation(book uuid, chapter integer, lang text, said text, ideas jsonb, feedback text) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
begin
  if reader is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if not exists (select 1 from public.library_entries e where e.user_id = reader and e.book_id = book and chapter <= e.furthest_chapter) then
    raise exception 'not_reached' using errcode = '42501';
  end if;
  insert into public.explanations as x (user_id, book_id, chapter_position, language, said, ideas, feedback)
  values (reader, book, chapter, lang, save_explanation.said, save_explanation.ideas, coalesce(save_explanation.feedback, ''))
  on conflict (user_id, book_id, chapter_position) do update
    set language = excluded.language, said = excluded.said, ideas = excluded.ideas, feedback = excluded.feedback, updated_at = now();
  return private.award(reader, 'explain', book || ':' || chapter, 15, true);
end;
$$;
create function public.save_explanation(book uuid, chapter integer, lang text, said text, ideas jsonb, feedback text) returns integer
language sql security invoker set search_path = '' as $$ select private.save_explanation(book, chapter, lang, said, ideas, feedback); $$;
revoke execute on function private.save_explanation(uuid, integer, text, text, jsonb, text) from public;
revoke execute on function public.save_explanation(uuid, integer, text, text, jsonb, text) from public, anon;
grant execute on function private.save_explanation(uuid, integer, text, text, jsonb, text), public.save_explanation(uuid, integer, text, text, jsonb, text) to authenticated;
