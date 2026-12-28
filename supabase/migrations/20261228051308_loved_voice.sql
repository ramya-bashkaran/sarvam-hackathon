-- "A voice you love": an adult reads a short passage aloud, and books can then be read to this reader in that voice.
-- Sarvam keeps the voice. We keep only its id there, which no reader can see.
create table public.reader_voices (
  id uuid primary key default gen_random_uuid(),
  -- One voice for each reader.
  user_id uuid not null unique references auth.users (id) on delete cascade,
  -- What the reader calls it, such as "Amma". It is never sent to Sarvam.
  name text not null check (char_length(name) between 1 and 40 and name = btrim(name)),
  sarvam_id text not null unique check (char_length(sarvam_id) between 1 and 200),
  created_at timestamptz not null default now()
);
alter table public.reader_voices enable row level security;
create policy "Readers see their own voice" on public.reader_voices
  for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.reader_voices from anon, authenticated;
-- Only our server adds or removes a voice, after it has checked the consent.
grant select (id, user_id, name, created_at) on public.reader_voices to authenticated;
grant select, insert, delete on public.reader_voices to service_role;

-- Four words chosen by our server, to be spoken with the consent. They work once, for ten minutes, so an old recording can't be used.
create table private.voice_words (
  user_id uuid primary key references auth.users (id) on delete cascade,
  words text[] not null check (cardinality(words) = 4),
  expires_at timestamptz not null
);
alter table private.voice_words enable row level security;

create function private.set_voice_words(reader uuid, chosen text[]) returns void
language sql security definer set search_path = '' as $$
  insert into private.voice_words (user_id, words, expires_at) values (reader, chosen, now() + interval '10 minutes')
  on conflict (user_id) do update set words = excluded.words, expires_at = excluded.expires_at;
$$;
create function private.take_voice_words(reader uuid) returns text[]
language sql security definer set search_path = '' as $$
  with taken as (delete from private.voice_words w where w.user_id = reader returning w.words, w.expires_at)
  select t.words from taken t where t.expires_at > now();
$$;

insert into private.daily_limits values ('voice_copy', 4, 30);

-- Asks to copy a voice: 'ok', 'have' when there is one already, 'limit' for today's tries, or 'full' when Sarvam has no room for more.
-- Sarvam keeps 50 voices on our plan. We stop a little before that.
create function private.claim_voice_copy() returns text
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
begin
  if reader is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if exists (select 1 from public.reader_voices v where v.user_id = reader) then return 'have'; end if;
  if (select count(*) from public.reader_voices) >= 45 then return 'full'; end if;
  if not private.spend('voice_copy', 1) then return 'limit'; end if;
  return 'ok';
end;
$$;

create function public.set_voice_words(reader uuid, chosen text[]) returns void
language sql security invoker set search_path = '' as $$ select private.set_voice_words(reader, chosen); $$;
create function public.take_voice_words(reader uuid) returns text[]
language sql security invoker set search_path = '' as $$ select private.take_voice_words(reader); $$;
create function public.claim_voice_copy() returns text
language sql security invoker set search_path = '' as $$ select private.claim_voice_copy(); $$;

revoke execute on function private.set_voice_words(uuid, text[]), private.take_voice_words(uuid), private.claim_voice_copy() from public;
revoke execute on function public.set_voice_words(uuid, text[]), public.take_voice_words(uuid), public.claim_voice_copy() from public, anon, authenticated;
grant execute on function private.set_voice_words(uuid, text[]), private.take_voice_words(uuid), public.set_voice_words(uuid, text[]), public.take_voice_words(uuid) to service_role;
grant execute on function private.claim_voice_copy(), public.claim_voice_copy() to authenticated;

-- A chapter read in a loved voice belongs to that voice. It goes when the voice goes, and it can never be shared.
alter table public.narrations add column voice_id uuid references public.reader_voices (id) on delete cascade;
alter table public.narrations add constraint loved_voices_stay_private check (voice_id is null or user_id is not null);
create index narrations_voice_id_idx on public.narrations (voice_id);
grant insert (voice_id) on public.narrations to authenticated;
drop policy "Readers start narrations of chapters they reached" on public.narrations;
create policy "Readers start narrations of chapters they reached" on public.narrations
  for insert to authenticated with check (
    user_id = (select auth.uid()) and exists (
      select 1 from public.library_entries e
      where e.user_id = (select auth.uid()) and e.book_id = narrations.book_id and narrations.chapter_position <= e.furthest_chapter
    ) and (voice_id is null or exists (
      select 1 from public.reader_voices v where v.id = narrations.voice_id and v.user_id = (select auth.uid())
    ))
  );
