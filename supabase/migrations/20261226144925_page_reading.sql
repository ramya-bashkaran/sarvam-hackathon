-- Pages read by Sarvam Document AI, and daily limits that can change without a deploy.

-- To change a limit: update private.daily_limits set per_reader = 5, everyone = 10 where name = 'voice';
create table private.daily_limits (
  name text primary key,
  per_reader integer not null check (per_reader >= 0),
  everyone integer not null check (everyone >= 0)
);
alter table private.daily_limits enable row level security;
insert into private.daily_limits values ('chat', 60, 2000), ('voice', 3, 6), ('pages', 40, 120);

create or replace function private.use_ai_allowance() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  today date := (now() at time zone 'Asia/Kolkata')::date;
  most private.daily_limits;
  used integer;
begin
  if reader is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  select * into strict most from private.daily_limits l where l.name = 'chat';
  if most.per_reader = 0 or (select coalesce(sum(u.uses), 0) from private.ai_usage u where u.day = today) >= most.everyone then
    return -1;
  end if;
  insert into private.ai_usage as u (user_id, day, uses) values (reader, today, 1)
  on conflict (user_id, day) do update set uses = u.uses + 1 where u.uses < most.per_reader
  returning u.uses into used;
  return case when used is null then -1 else most.per_reader - used end;
end;
$$;

create or replace function private.claim_voice_call(talk uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  today date := (now() at time zone 'Asia/Kolkata')::date;
  most private.daily_limits;
  started timestamptz;
begin
  if reader is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  -- One claim at a time, so two calls can't both take the last place.
  perform pg_advisory_xact_lock(hashtext('readora_voice_calls'));
  select * into strict most from private.daily_limits l where l.name = 'voice';

  select t.voice_at into started from public.talks t where t.id = talk and t.user_id = reader and t.finished_at is null;
  if not found then return 'missing'; end if;
  if started is not null then return 'used'; end if;
  if (select coalesce(sum(v.calls), 0) from private.voice_usage v where v.day = today) >= most.everyone then
    return 'shared_limit';
  end if;
  if (select coalesce(sum(v.calls), 0) from private.voice_usage v where v.user_id = reader and v.day = today) >= most.per_reader then
    return 'reader_limit';
  end if;

  insert into private.voice_usage as v (user_id, day, calls) values (reader, today, 1)
  on conflict (user_id, day) do update set calls = v.calls + 1;
  update public.talks set voice_at = now() where id = talk;
  return 'ok';
end;
$$;

-- One row for each batch of pages sent to Sarvam. It is also the record of what was used today.
create table public.page_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  pages integer not null check (pages between 1 and 10),
  -- Sarvam's name for the job. Unique, so nobody can claim a job that belongs to another reader.
  sarvam_job text unique check (char_length(sarvam_job) between 1 and 200),
  created_at timestamptz not null default now()
);
create index page_jobs_day_idx on public.page_jobs (day, user_id);
create index page_jobs_user_id_idx on public.page_jobs (user_id);
alter table public.page_jobs enable row level security;
create policy "Readers see their own page jobs" on public.page_jobs
  for select to authenticated using (user_id = (select auth.uid()));
-- The Sarvam job is filled in once and never changed.
create policy "Readers start their own page jobs" on public.page_jobs
  for update to authenticated using (user_id = (select auth.uid()) and sarvam_job is null)
  with check (user_id = (select auth.uid()));
revoke all on public.page_jobs from anon, authenticated;
grant select, update (sarvam_job) on public.page_jobs to authenticated;

-- How many more pages this reader can send today.
create function private.pages_left() returns integer
language sql stable security definer set search_path = '' as $$
  select greatest(0, least(
    l.per_reader - coalesce(sum(j.pages) filter (where j.user_id = (select auth.uid())), 0),
    l.everyone - coalesce(sum(j.pages), 0)
  ))::integer
  from private.daily_limits l
  left join public.page_jobs j on j.day = (now() at time zone 'Asia/Kolkata')::date
  where l.name = 'pages'
  group by l.per_reader, l.everyone;
$$;

-- Sets pages aside before they are sent. Returns null when there aren't enough left.
create function private.claim_pages(count integer) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  claimed uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('readora_pages'));
  if count is null or count not between 1 and 10 then
    raise exception 'invalid_pages' using errcode = 'P0001';
  end if;
  if private.pages_left() < count then return null; end if;
  insert into public.page_jobs (user_id, day, pages)
  values ((select auth.uid()), (now() at time zone 'Asia/Kolkata')::date, count) returning id into claimed;
  return claimed;
end;
$$;
revoke execute on function private.pages_left(), private.claim_pages(integer) from public;
grant execute on function private.pages_left(), private.claim_pages(integer) to authenticated;

create function public.pages_left() returns integer
language sql stable security invoker set search_path = '' as $$ select private.pages_left(); $$;
create function public.claim_pages(count integer) returns uuid
language sql security invoker set search_path = '' as $$ select private.claim_pages(count); $$;
revoke execute on function public.pages_left(), public.claim_pages(integer) from public, anon;
grant execute on function public.pages_left(), public.claim_pages(integer) to authenticated;

-- Books made from photographs, which grow as the reader adds pages.
alter table public.books drop constraint books_format_check;
alter table public.books add constraint books_format_check check (format in ('pdf', 'epub', 'txt', 'docx', 'photo'));

create function public.add_chapters(book uuid, new_chapters jsonb) returns integer
language plpgsql security invoker set search_path = '' as $$
declare
  first integer;
  words integer;
begin
  if jsonb_typeof(new_chapters) <> 'array' or jsonb_array_length(new_chapters) not between 1 and 600
     or octet_length(new_chapters::text) > 20000000 then
    raise exception 'invalid_chapters' using errcode = 'P0001';
  end if;
  -- Locks the book, so two saves at once can't use the same chapter number.
  select b.chapter_count into first from public.books b
  where b.id = add_chapters.book and b.owner_id = (select auth.uid()) for update;
  if not found then
    raise exception 'book_not_found' using errcode = 'P0002';
  end if;
  if first + jsonb_array_length(new_chapters) > 600 then
    raise exception 'book_too_long' using errcode = 'P0001';
  end if;

  insert into public.chapters (book_id, position, title, paragraphs, styles)
  select add_chapters.book, first + (c.ord - 1)::integer, c.item ->> 'title',
         array(select p.value from jsonb_array_elements_text(c.item -> 'paragraphs') with ordinality as p(value, n) order by p.n),
         coalesce(c.item -> 'styles', '{}')
  from jsonb_array_elements(new_chapters) with ordinality as c(item, ord);

  select coalesce(sum(array_length(regexp_split_to_array(btrim(p.value), '\s+'), 1)), 0) into words
  from jsonb_array_elements(new_chapters) as c(item), jsonb_array_elements_text(c.item -> 'paragraphs') as p(value);
  update public.books b set chapter_count = first + jsonb_array_length(new_chapters), word_count = b.word_count + words
  where b.id = add_chapters.book;
  return first;
end;
$$;
revoke execute on function public.add_chapters(uuid, jsonb) from public, anon;
grant execute on function public.add_chapters(uuid, jsonb) to authenticated;
