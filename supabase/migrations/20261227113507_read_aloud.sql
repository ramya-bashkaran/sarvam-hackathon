-- One count for every new kind of daily limit, so each feature doesn't need its own table.
create table private.usage (
  name text not null references private.daily_limits (name),
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  used integer not null check (used >= 0),
  primary key (name, user_id, day)
);
create index usage_name_day_idx on private.usage (name, day);
create index usage_user_id_idx on private.usage (user_id);
alter table private.usage enable row level security;

-- Uses up some of today's limit, or answers false and uses nothing. Only our own functions can call this.
create function private.spend(what text, amount integer) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  most private.daily_limits;
begin
  if reader is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if amount is null or amount < 1 then
    raise exception 'invalid_amount' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtext('readora_' || what));
  select * into strict most from private.daily_limits l where l.name = what;
  if (select coalesce(sum(u.used), 0) from private.usage u where u.name = what and u.day = private.today()) + amount > most.everyone
    or (select coalesce(sum(u.used), 0) from private.usage u where u.name = what and u.day = private.today() and u.user_id = reader) + amount > most.per_reader then
    return false;
  end if;
  insert into private.usage as u (name, user_id, day, used) values (what, reader, private.today(), amount)
  on conflict (name, user_id, day) do update set used = u.used + amount;
  return true;
end;
$$;
revoke execute on function private.spend(text, integer) from public;

-- Read aloud. A chapter is voiced clip by clip, and each clip is paid for once.
-- As with podcasts, a row with no reader is shared. Only the team can make one:
--   update public.narrations set user_id = null where id = '...';
insert into private.daily_limits values ('narration', 9000, 40000);

create table public.narrations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid default auth.uid() references auth.users (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete cascade,
  chapter_position integer not null check (chapter_position between 0 and 599),
  -- Changes with the chapter's words or the voice, so old audio is never played for new text.
  version text not null check (version ~ '^[0-9a-f]{16}$'),
  clips integer not null check (clips between 1 and 5000),
  -- The folder that holds the audio: the reader who first made it.
  folder uuid not null,
  created_at timestamptz not null default now(),
  constraint narrations_reader_chapter_key unique nulls not distinct (user_id, book_id, chapter_position, version)
);
create index narrations_book_id_idx on public.narrations (book_id);
create trigger keep_narration_folder before insert on public.narrations for each row execute function private.keep_podcast_folder();
alter table public.narrations enable row level security;
create policy "Readers see their own and shared narrations" on public.narrations
  for select to authenticated using (user_id = (select auth.uid()) or user_id is null);
create policy "Readers start narrations of chapters they reached" on public.narrations
  for insert to authenticated with check (
    user_id = (select auth.uid()) and exists (
      select 1 from public.library_entries e
      where e.user_id = (select auth.uid()) and e.book_id = narrations.book_id and narrations.chapter_position <= e.furthest_chapter
    )
  );
revoke all on public.narrations from anon, authenticated;
grant select on public.narrations to authenticated;
grant insert (book_id, chapter_position, version, clips) on public.narrations to authenticated;

create table private.narration_voicings (
  narration_id uuid not null references public.narrations (id) on delete cascade,
  clip integer not null,
  tries integer not null default 1,
  primary key (narration_id, clip)
);
alter table private.narration_voicings enable row level security;

-- Asks to voice one clip of the reader's own narration: 'ok', 'limit' or 'no'. Trying again after a failure is free, three times at most.
create function private.claim_narration(narration uuid, clip_number integer, characters integer) returns text
language plpgsql security definer set search_path = '' as $$
declare
  tried integer;
begin
  if characters is null or clip_number is null or characters not between 1 and 2500 or not exists (
    select 1 from public.narrations n
    where n.id = narration and n.user_id = (select auth.uid()) and clip_number between 0 and n.clips - 1
  ) then
    return 'no';
  end if;
  perform pg_advisory_xact_lock(hashtext('readora_narration'));
  select v.tries into tried from private.narration_voicings v where v.narration_id = narration and v.clip = clip_number;
  if tried >= 3 then return 'no'; end if;
  if tried is null and not private.spend('narration', characters) then return 'limit'; end if;
  insert into private.narration_voicings as v (narration_id, clip) values (narration, clip_number)
  on conflict (narration_id, clip) do update set tries = v.tries + 1;
  return 'ok';
end;
$$;
create function public.claim_narration(narration uuid, clip_number integer, characters integer) returns text
language sql security invoker set search_path = '' as $$ select private.claim_narration(narration, clip_number, characters); $$;
revoke execute on function private.claim_narration(uuid, integer, integer) from public;
revoke execute on function public.claim_narration(uuid, integer, integer) from public, anon;
grant execute on function private.claim_narration(uuid, integer, integer), public.claim_narration(uuid, integer, integer) to authenticated;

-- Audio lives at <reader>/<narration>/<clip>.mp3 in a private bucket.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('narrations', 'narrations', false, 5000000, array['audio/mpeg']);
create policy "Readers hear their own narrations" on storage.objects
  for select to authenticated using (bucket_id = 'narrations' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Readers hear shared narrations" on storage.objects
  for select to authenticated using (bucket_id = 'narrations' and exists (
    select 1 from public.narrations n where n.user_id is null and objects.name ~ ('^' || n.folder || '/' || n.id || '/[0-9]{1,4}\.mp3$')
  ));
create policy "Readers save audio for their own narrations" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'narrations' and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.narrations n
      where n.user_id = (select auth.uid()) and objects.name ~ ('^' || n.user_id || '/' || n.id || '/[0-9]{1,4}\.mp3$')
    )
  );
create policy "Readers remove their own narration audio" on storage.objects
  for delete to authenticated using (bucket_id = 'narrations' and (storage.foldername(name))[1] = (select auth.uid())::text);
