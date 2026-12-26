-- A short two-host episode for a chapter. The script is written once, and each turn is voiced once, when it is first heard.
insert into private.daily_limits values ('podcast', 2, 6);

create table public.podcasts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  book_id uuid not null references public.books (id) on delete cascade,
  chapter_position integer not null check (chapter_position between 0 and 599),
  language text not null check (language in ('en', 'ta')),
  -- [{"host": "bee" or "friend", "text": "..."}]. The size limit keeps voicing it affordable.
  lines jsonb not null check (jsonb_typeof(lines) = 'array' and jsonb_array_length(lines) between 2 and 40),
  created_at timestamptz not null default now(),
  unique (user_id, book_id, chapter_position, language)
);
create index podcasts_book_id_idx on public.podcasts (book_id);
alter table public.podcasts enable row level security;
create policy "Readers see their own podcasts" on public.podcasts
  for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.podcasts from anon, authenticated;
grant select on public.podcasts to authenticated;

-- Counted apart from the episodes, so removing a book doesn't give more.
create table private.podcast_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  episodes integer not null default 0,
  primary key (user_id, day)
);
create index podcast_usage_day_idx on private.podcast_usage (day);
alter table private.podcast_usage enable row level security;

-- How often each turn was sent to be voiced. A turn that keeps failing can't be paid for again and again.
create table private.podcast_voicings (
  podcast_id uuid not null references public.podcasts (id) on delete cascade,
  turn integer not null,
  tries integer not null default 1,
  primary key (podcast_id, turn)
);
alter table private.podcast_voicings enable row level security;

create function private.podcasts_left() returns integer
language sql stable security definer set search_path = '' as $$
  select greatest(0, least(
    l.per_reader - coalesce(sum(u.episodes) filter (where u.user_id = (select auth.uid())), 0),
    l.everyone - coalesce(sum(u.episodes), 0)
  ))::integer
  from private.daily_limits l
  left join private.podcast_usage u on u.day = (now() at time zone 'Asia/Kolkata')::date
  where l.name = 'podcast'
  group by l.per_reader, l.everyone;
$$;

-- Saves a script. Returns null when there are no episodes left today.
create function private.create_podcast(book uuid, chapter integer, lang text, script jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  made uuid;
begin
  if reader is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('readora_podcasts'));
  select p.id into made from public.podcasts p
  where p.user_id = reader and p.book_id = book and p.chapter_position = chapter and p.language = lang;
  if found then return made; end if;

  if not exists (
    select 1 from public.library_entries e join public.chapters c on c.book_id = e.book_id
    where e.user_id = reader and e.book_id = book and c.position = chapter and chapter <= e.furthest_chapter
  ) then
    raise exception 'chapter_not_found' using errcode = 'P0002';
  end if;
  if jsonb_typeof(script) <> 'array' or exists (
    select 1 from jsonb_array_elements(script) l
    where coalesce(l ->> 'host', '') not in ('bee', 'friend') or char_length(coalesce(l ->> 'text', '')) not between 1 and 600
  ) or (select sum(char_length(l ->> 'text')) from jsonb_array_elements(script) l) > 4500 then
    raise exception 'invalid_script' using errcode = 'P0001';
  end if;
  if private.podcasts_left() < 1 then return null; end if;

  insert into public.podcasts (user_id, book_id, chapter_position, language, lines)
  values (reader, book, chapter, lang, script) returning id into made;
  insert into private.podcast_usage as u (user_id, day, episodes) values (reader, (now() at time zone 'Asia/Kolkata')::date, 1)
  on conflict (user_id, day) do update set episodes = u.episodes + 1;
  return made;
end;
$$;

-- Asks to voice one turn of the reader's own episode. False after three tries.
create function private.claim_podcast_turn(podcast uuid, turn_number integer) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.podcasts p
    where p.id = podcast and p.user_id = (select auth.uid()) and turn_number between 0 and jsonb_array_length(p.lines) - 1
  ) then
    return false;
  end if;
  insert into private.podcast_voicings as v (podcast_id, turn) values (podcast, turn_number)
  on conflict (podcast_id, turn) do update set tries = v.tries + 1 where v.tries < 3;
  return found;
end;
$$;
revoke execute on function private.podcasts_left(), private.create_podcast(uuid, integer, text, jsonb), private.claim_podcast_turn(uuid, integer) from public;
grant execute on function private.podcasts_left(), private.create_podcast(uuid, integer, text, jsonb), private.claim_podcast_turn(uuid, integer) to authenticated;

create function public.podcasts_left() returns integer
language sql stable security invoker set search_path = '' as $$ select private.podcasts_left(); $$;
create function public.create_podcast(book uuid, chapter integer, lang text, script jsonb) returns uuid
language sql security invoker set search_path = '' as $$ select private.create_podcast(book, chapter, lang, script); $$;
create function public.claim_podcast_turn(podcast uuid, turn_number integer) returns boolean
language sql security invoker set search_path = '' as $$ select private.claim_podcast_turn(podcast, turn_number); $$;
revoke execute on function public.podcasts_left(), public.create_podcast(uuid, integer, text, jsonb), public.claim_podcast_turn(uuid, integer) from public, anon;
grant execute on function public.podcasts_left(), public.create_podcast(uuid, integer, text, jsonb), public.claim_podcast_turn(uuid, integer) to authenticated;

-- Audio lives at <reader>/<podcast>/<turn>.mp3 in a private bucket.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('podcasts', 'podcasts', false, 3000000, array['audio/mpeg']);

create policy "Readers hear their own podcasts" on storage.objects
  for select to authenticated using (bucket_id = 'podcasts' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "Readers save audio for their own podcasts" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'podcasts' and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.podcasts p
      where p.user_id = (select auth.uid()) and objects.name ~ ('^' || p.user_id || '/' || p.id || '/[0-9]{1,2}\.mp3$')
    )
  );
create policy "Readers remove their own podcast audio" on storage.objects
  for delete to authenticated using (bucket_id = 'podcasts' and (storage.foldername(name))[1] = (select auth.uid())::text);
