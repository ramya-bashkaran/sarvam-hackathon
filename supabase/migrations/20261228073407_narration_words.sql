-- When each word of a clip is said, so the page can light it up while the book is read aloud.
-- Kept by the server just after a clip is voiced, and gone with the narration.
create table public.narration_words (
  narration_id uuid not null references public.narrations (id) on delete cascade,
  clip integer not null check (clip between 0 and 4999),
  -- A list of [seconds, first letter, last letter].
  places jsonb not null check (jsonb_typeof(places) = 'array' and pg_column_size(places) < 100000),
  primary key (narration_id, clip)
);
alter table public.narration_words enable row level security;
-- Whoever can see a narration can see its times: the reader who made it, or everyone once the team has shared it.
create policy "Readers see the word times of narrations they can hear" on public.narration_words
  for select to authenticated using (exists (select 1 from public.narrations n where n.id = narration_words.narration_id));
revoke all on public.narration_words from anon, authenticated;
grant select on public.narration_words to authenticated;
grant select, insert, update, delete on public.narration_words to service_role;
