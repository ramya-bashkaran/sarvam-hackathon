-- Mental model cards. BookieBee drafts one from a conversation, and the reader decides what is kept.

-- A draft waits here until the reader keeps or discards it. Saved so each is paid for once.
create table public.card_drafts (
  talk_id uuid primary key references public.talks (id) on delete cascade,
  content jsonb not null check (jsonb_typeof(content) = 'object' and octet_length(content::text) <= 40000),
  created_at timestamptz not null default now()
);

create table public.cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- One card for each conversation. Cards stay when the book or the conversation is deleted.
  talk_id uuid unique references public.talks (id) on delete set null,
  book_id uuid references public.books (id) on delete set null,
  book_title text not null check (char_length(book_title) <= 300),
  chapter_position integer not null check (chapter_position between 0 and 599),
  chapter_title text not null default '' check (char_length(chapter_title) <= 300),
  language text not null check (language in ('en', 'ta')),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  idea text not null check (char_length(btrim(idea)) between 1 and 1000),
  use_when text not null default '' check (char_length(use_when) <= 1000),
  fails_when text not null default '' check (char_length(fails_when) <= 1000),
  my_example text not null default '' check (char_length(my_example) <= 1000),
  next_step text not null default '' check (char_length(next_step) <= 1000),
  source_paragraph integer check (source_paragraph >= 0),
  source_quote text not null default '' check (char_length(source_quote) <= 600),
  created_at timestamptz not null default now()
);
create index cards_reader_idx on public.cards (user_id, created_at desc);
create index cards_book_id_idx on public.cards (book_id);

create table public.card_links (
  card_id uuid not null references public.cards (id) on delete cascade,
  linked_id uuid not null references public.cards (id) on delete cascade,
  reason text not null default '' check (char_length(reason) <= 300),
  primary key (card_id, linked_id),
  check (card_id <> linked_id)
);
create index card_links_linked_id_idx on public.card_links (linked_id);

alter table public.card_drafts enable row level security;
alter table public.cards enable row level security;
alter table public.card_links enable row level security;

create policy "Readers see their own drafts" on public.card_drafts
  for select to authenticated using (exists (select 1 from public.talks t where t.id = talk_id and t.user_id = (select auth.uid())));
create policy "Readers save drafts of their own talks" on public.card_drafts
  for insert to authenticated with check (exists (select 1 from public.talks t where t.id = talk_id and t.user_id = (select auth.uid())));
create policy "Readers discard their own drafts" on public.card_drafts
  for delete to authenticated using (exists (select 1 from public.talks t where t.id = talk_id and t.user_id = (select auth.uid())));

create policy "Readers see their own cards" on public.cards
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Readers keep cards from their own talks" on public.cards
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.talks t where t.id = talk_id and t.user_id = (select auth.uid()))
    and exists (select 1 from public.books b where b.id = book_id)
  );
create policy "Readers edit their own cards" on public.cards
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Readers delete their own cards" on public.cards
  for delete to authenticated using (user_id = (select auth.uid()));

-- Both ends of a link must belong to the reader.
create policy "Readers see their own links" on public.card_links
  for select to authenticated using (exists (select 1 from public.cards c where c.id = card_id and c.user_id = (select auth.uid())));
create policy "Readers link their own cards" on public.card_links
  for insert to authenticated with check (
    exists (select 1 from public.cards c where c.id = card_id and c.user_id = (select auth.uid()))
    and exists (select 1 from public.cards c where c.id = linked_id and c.user_id = (select auth.uid()))
  );
create policy "Readers remove their own links" on public.card_links
  for delete to authenticated using (exists (select 1 from public.cards c where c.id = card_id and c.user_id = (select auth.uid())));

revoke all on public.card_drafts, public.cards, public.card_links from anon, authenticated;
grant select, insert, delete on public.card_drafts, public.card_links to authenticated;
grant select, insert, delete on public.cards to authenticated;
grant update (name, idea, use_when, fails_when, my_example, next_step) on public.cards to authenticated;

-- Saves a card the reader approved, with its links, and clears the draft. All or nothing.
-- The book, chapter and quoted passage are looked up here, so they always match the conversation.
create function public.keep_card(talk uuid, card jsonb, source integer default null, links jsonb default '[]') returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  said public.talks;
  kept uuid;
begin
  select * into said from public.talks t where t.id = talk and t.user_id = (select auth.uid());
  if not found then
    raise exception 'talk_not_found' using errcode = 'P0002';
  end if;

  insert into public.cards (talk_id, book_id, book_title, chapter_position, chapter_title, language,
    name, idea, use_when, fails_when, my_example, next_step, source_paragraph, source_quote)
  select said.id, b.id, b.title, c.position, left(c.title, 300), said.language,
    btrim(card ->> 'name'), btrim(card ->> 'idea'), btrim(coalesce(card ->> 'use_when', '')), btrim(coalesce(card ->> 'fails_when', '')),
    btrim(coalesce(card ->> 'my_example', '')), btrim(coalesce(card ->> 'next_step', '')),
    case when source between 0 and cardinality(c.paragraphs) - 1 then source end,
    coalesce(case when source between 0 and cardinality(c.paragraphs) - 1 then left(c.paragraphs[source + 1], 600) end, '')
  from public.books b join public.chapters c on c.book_id = b.id
  where b.id = said.book_id and c.position = said.chapter_position
  returning id into kept;
  if kept is null then
    raise exception 'chapter_not_found' using errcode = 'P0002';
  end if;

  insert into public.card_links (card_id, linked_id, reason)
  select distinct on (l.id) kept, l.id, left(coalesce(l.reason, ''), 300)
  from jsonb_to_recordset(links) as l (id uuid, reason text)
  limit 5;

  delete from public.card_drafts d where d.talk_id = talk;
  return kept;
end;
$$;
revoke execute on function public.keep_card(uuid, jsonb, integer, jsonb) from public, anon;
grant execute on function public.keep_card(uuid, jsonb, integer, jsonb) to authenticated;
