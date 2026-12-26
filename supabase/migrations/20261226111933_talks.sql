-- Talking about a chapter with BookieBee, by voice or typing.

-- The opening question and notes, saved for each reader so each set is paid for once.
create table public.chapter_guides (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete cascade,
  chapter_position integer not null check (chapter_position between 0 and 599),
  language text not null check (language in ('en', 'ta')),
  level text not null check (level in ('beginner', 'experienced')),
  question text not null check (char_length(question) between 1 and 400),
  notes text not null check (char_length(notes) between 1 and 6000),
  -- The chapter's main ideas, each with the paragraph it comes from.
  ideas jsonb not null default '[]' check (jsonb_typeof(ideas) = 'array' and octet_length(ideas::text) <= 20000),
  created_at timestamptz not null default now(),
  primary key (user_id, book_id, chapter_position, language, level)
);
create index chapter_guides_book_id_idx on public.chapter_guides (book_id);

create table public.talks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete cascade,
  chapter_position integer not null check (chapter_position between 0 and 599),
  language text not null check (language in ('en', 'ta')),
  created_at timestamptz not null default now(),
  -- When the voice call began. Only claim_voice_call can set this.
  voice_at timestamptz,
  finished_at timestamptz
);
create index talks_reader_idx on public.talks (user_id, book_id, chapter_position, created_at desc);
create index talks_book_id_idx on public.talks (book_id);

create table public.talk_lines (
  talk_id uuid not null references public.talks (id) on delete cascade,
  position integer not null check (position between 0 and 199),
  role text not null check (role in ('reader', 'bee')),
  content text not null check (char_length(content) between 1 and 4000),
  created_at timestamptz not null default now(),
  primary key (talk_id, position)
);

alter table public.chapter_guides enable row level security;
alter table public.talks enable row level security;
alter table public.talk_lines enable row level security;

create policy "Readers see their own guides" on public.chapter_guides
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Readers save guides for books they can open" on public.chapter_guides
  for insert to authenticated with check (
    user_id = (select auth.uid()) and exists (select 1 from public.books b where b.id = book_id)
  );

create policy "Readers see their own talks" on public.talks
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Readers talk about books they can open" on public.talks
  for insert to authenticated with check (
    user_id = (select auth.uid()) and exists (select 1 from public.books b where b.id = book_id)
  );
create policy "Readers finish their own talks" on public.talks
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Readers delete their own talks" on public.talks
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "Readers see their own lines" on public.talk_lines
  for select to authenticated using (exists (select 1 from public.talks t where t.id = talk_id and t.user_id = (select auth.uid())));
create policy "Readers add lines to their own talks" on public.talk_lines
  for insert to authenticated with check (exists (select 1 from public.talks t where t.id = talk_id and t.user_id = (select auth.uid())));
create policy "Readers complete lines in their own talks" on public.talk_lines
  for update to authenticated
  using (exists (select 1 from public.talks t where t.id = talk_id and t.user_id = (select auth.uid())))
  with check (exists (select 1 from public.talks t where t.id = talk_id and t.user_id = (select auth.uid())));

revoke all on public.chapter_guides, public.talks, public.talk_lines from anon, authenticated;
grant select, insert on public.chapter_guides to authenticated;
grant select, delete on public.talks to authenticated;
grant insert (book_id, chapter_position, language), update (finished_at) on public.talks to authenticated;
grant select, insert, update on public.talk_lines to authenticated;

-- Voice allowance ------------------------------------------------------------
-- Voice costs the most, so it has its own daily limits, counted where readers can't reach.
create table private.voice_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  calls integer not null default 0,
  primary key (user_id, day)
);
create index voice_usage_day_idx on private.voice_usage (day);
alter table private.voice_usage enable row level security;

-- Allows one voice call for each talk. Returns ok, missing, used, reader_limit or shared_limit.
create function private.claim_voice_call(talk uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  today date := (now() at time zone 'Asia/Kolkata')::date;
  per_reader constant integer := 3;
  everyone constant integer := 20;
  started timestamptz;
begin
  if reader is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  -- One claim at a time, so two calls can't both take the last place.
  perform pg_advisory_xact_lock(hashtext('readora_voice_calls'));

  select t.voice_at into started from public.talks t where t.id = talk and t.user_id = reader and t.finished_at is null;
  if not found then return 'missing'; end if;
  if started is not null then return 'used'; end if;
  if (select coalesce(sum(v.calls), 0) from private.voice_usage v where v.day = today) >= everyone then
    return 'shared_limit';
  end if;
  if (select v.calls from private.voice_usage v where v.user_id = reader and v.day = today) >= per_reader then
    return 'reader_limit';
  end if;

  insert into private.voice_usage as v (user_id, day, calls) values (reader, today, 1)
  on conflict (user_id, day) do update set calls = v.calls + 1;
  update public.talks set voice_at = now() where id = talk;
  return 'ok';
end;
$$;
revoke execute on function private.claim_voice_call(uuid) from public;
grant execute on function private.claim_voice_call(uuid) to authenticated;

create function public.claim_voice_call(talk uuid) returns text
language sql security invoker set search_path = '' as $$ select private.claim_voice_call(talk); $$;
revoke execute on function public.claim_voice_call(uuid) from public, anon;
grant execute on function public.claim_voice_call(uuid) to authenticated;
