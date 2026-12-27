-- BookieBee on WhatsApp. A reader links their phone number with a one-time code.
-- The webhook has no signed-in reader, so it uses the service role and the functions below.
-- Only the service role may call them, and each takes the reader's id.

-- The link between a phone number and a reader. Only the reader sees it, and only the service role writes it.
create table public.whatsapp_links (
  user_id uuid primary key references auth.users (id) on delete cascade,
  phone text not null unique check (phone ~ '^\+[1-9][0-9]{6,14}$'),
  -- The book the reader chose by sending "book". Empty means the one opened most recently.
  book_id uuid references public.books (id) on delete set null,
  created_at timestamptz not null default now()
);
create index whatsapp_links_book_id_idx on public.whatsapp_links (book_id);
alter table public.whatsapp_links enable row level security;
create policy "Readers see their own WhatsApp link" on public.whatsapp_links
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Readers remove their own WhatsApp link" on public.whatsapp_links
  for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.whatsapp_links from anon, authenticated;
grant select, delete on public.whatsapp_links to authenticated;

-- One code for each reader, kept as a hash. It works once, for ten minutes.
create table private.whatsapp_codes (
  user_id uuid primary key references auth.users (id) on delete cascade,
  code_hash text not null unique,
  expires_at timestamptz not null,
  used boolean not null default false
);
alter table private.whatsapp_codes enable row level security;

-- The Twilio message ids already answered, so a retry is not answered twice.
create table private.whatsapp_events (
  message_sid text primary key check (char_length(message_sid) between 1 and 100),
  created_at timestamptz not null default now()
);
alter table private.whatsapp_events enable row level security;

-- Voice replies on WhatsApp are paid for by the clip.
insert into private.daily_limits values ('whatsapp_voice', 10, 60);

-- Gives a signed-in reader, not a guest, a new code. An older unused code stops working.
create function private.make_whatsapp_code() returns text
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  made text := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
begin
  if reader is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'is_anonymous', 'false')::boolean then
    raise exception 'guests_cannot_link' using errcode = '42501';
  end if;
  insert into private.whatsapp_codes as c (user_id, code_hash, expires_at, used)
  values (reader, encode(sha256(convert_to(made, 'utf8')), 'hex'), now() + interval '10 minutes', false)
  on conflict (user_id) do update set code_hash = excluded.code_hash, expires_at = excluded.expires_at, used = false;
  return made;
end;
$$;

-- Links a phone number to the reader who made the code: 'ok', 'invalid' (wrong, used or expired) or 'taken'.
create function private.redeem_whatsapp_code(code text, phone_number text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  found_code private.whatsapp_codes;
begin
  perform pg_advisory_xact_lock(hashtext('readora_whatsapp_link'));
  select * into found_code from private.whatsapp_codes c
  where c.code_hash = encode(sha256(convert_to(upper(btrim(coalesce(code, ''))), 'utf8')), 'hex')
    and not c.used and c.expires_at > now()
  for update;
  if not found then return 'invalid'; end if;
  if exists (select 1 from public.whatsapp_links l where l.phone = phone_number and l.user_id <> found_code.user_id) then
    return 'taken';
  end if;
  update private.whatsapp_codes c set used = true where c.user_id = found_code.user_id;
  insert into public.whatsapp_links as l (user_id, phone) values (found_code.user_id, phone_number)
  on conflict (user_id) do update set phone = excluded.phone, book_id = null, created_at = now();
  return 'ok';
end;
$$;

-- True the first time a Twilio message id is seen, false after that.
create function private.whatsapp_first_time(sid text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  added integer;
begin
  delete from private.whatsapp_events e where e.created_at < now() - interval '7 days';
  insert into private.whatsapp_events (message_sid) values (sid) on conflict do nothing;
  get diagnostics added = row_count;
  return added = 1;
end;
$$;

-- The same daily allowances the app uses, for a reader the webhook names. Each answers false when there is none left.
create function private.whatsapp_chat_allowance(reader uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  most private.daily_limits;
  used integer;
begin
  perform pg_advisory_xact_lock(hashtext('readora_whatsapp_chat'));
  select * into strict most from private.daily_limits l where l.name = 'chat';
  if most.per_reader = 0 or (select coalesce(sum(u.uses), 0) from private.ai_usage u where u.day = private.today()) >= most.everyone then
    return false;
  end if;
  insert into private.ai_usage as u (user_id, day, uses) values (reader, private.today(), 1)
  on conflict (user_id, day) do update set uses = u.uses + 1 where u.uses < most.per_reader
  returning u.uses into used;
  return used is not null;
end;
$$;

create function private.whatsapp_speech_allowance(reader uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  most private.daily_limits;
begin
  perform pg_advisory_xact_lock(hashtext('readora_speech'));
  select * into strict most from private.daily_limits l where l.name = 'speech';
  if (select coalesce(sum(u.clips), 0) from private.speech_usage u where u.day = private.today()) >= most.everyone
    or (select coalesce(sum(u.clips), 0) from private.speech_usage u where u.user_id = reader and u.day = private.today()) >= most.per_reader then
    return false;
  end if;
  insert into private.speech_usage as u (user_id, day, clips) values (reader, private.today(), 1)
  on conflict (user_id, day) do update set clips = u.clips + 1;
  return true;
end;
$$;

create function private.whatsapp_voice_allowance(reader uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  most private.daily_limits;
begin
  perform pg_advisory_xact_lock(hashtext('readora_whatsapp_voice'));
  select * into strict most from private.daily_limits l where l.name = 'whatsapp_voice';
  if (select coalesce(sum(u.used), 0) from private.usage u where u.name = 'whatsapp_voice' and u.day = private.today()) >= most.everyone
    or (select coalesce(sum(u.used), 0) from private.usage u where u.name = 'whatsapp_voice' and u.day = private.today() and u.user_id = reader) >= most.per_reader then
    return false;
  end if;
  insert into private.usage as u (name, user_id, day, used) values ('whatsapp_voice', reader, private.today(), 1)
  on conflict (name, user_id, day) do update set used = u.used + 1;
  return true;
end;
$$;

-- Public wrappers, the way the rest of the app does it.
create function public.make_whatsapp_code() returns text
language sql security invoker set search_path = '' as $$ select private.make_whatsapp_code(); $$;
create function public.redeem_whatsapp_code(code text, phone_number text) returns text
language sql security invoker set search_path = '' as $$ select private.redeem_whatsapp_code(code, phone_number); $$;
create function public.whatsapp_first_time(sid text) returns boolean
language sql security invoker set search_path = '' as $$ select private.whatsapp_first_time(sid); $$;
create function public.whatsapp_chat_allowance(reader uuid) returns boolean
language sql security invoker set search_path = '' as $$ select private.whatsapp_chat_allowance(reader); $$;
create function public.whatsapp_speech_allowance(reader uuid) returns boolean
language sql security invoker set search_path = '' as $$ select private.whatsapp_speech_allowance(reader); $$;
create function public.whatsapp_voice_allowance(reader uuid) returns boolean
language sql security invoker set search_path = '' as $$ select private.whatsapp_voice_allowance(reader); $$;

revoke execute on function
  private.make_whatsapp_code(), private.redeem_whatsapp_code(text, text), private.whatsapp_first_time(text),
  private.whatsapp_chat_allowance(uuid), private.whatsapp_speech_allowance(uuid), private.whatsapp_voice_allowance(uuid)
  from public;
revoke execute on function
  public.make_whatsapp_code(), public.redeem_whatsapp_code(text, text), public.whatsapp_first_time(text),
  public.whatsapp_chat_allowance(uuid), public.whatsapp_speech_allowance(uuid), public.whatsapp_voice_allowance(uuid)
  from public, anon, authenticated;

-- Readers make their own code. Everything else is for the webhook alone.
grant execute on function private.make_whatsapp_code(), public.make_whatsapp_code() to authenticated;
grant usage on schema private to service_role;
grant execute on function
  private.redeem_whatsapp_code(text, text), private.whatsapp_first_time(text),
  private.whatsapp_chat_allowance(uuid), private.whatsapp_speech_allowance(uuid), private.whatsapp_voice_allowance(uuid),
  public.redeem_whatsapp_code(text, text), public.whatsapp_first_time(text),
  public.whatsapp_chat_allowance(uuid), public.whatsapp_speech_allowance(uuid), public.whatsapp_voice_allowance(uuid)
  to service_role;

-- Voice replies, at <reader>/<message id>.mp3. No reader policies: only the service role saves a file or signs its link.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('whatsapp-voice', 'whatsapp-voice', false, 5000000, array['audio/mpeg']);
