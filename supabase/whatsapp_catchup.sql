-- One-off, not a migration. Brings a database that ran the OLD 20261227142000_whatsapp.sql
-- up to the edited 20261227193910_whatsapp.sql. Run once, then repair the history. Delete afterwards.
begin;

create table private.whatsapp_waiting (
  user_id uuid primary key references auth.users (id) on delete cascade,
  reply text check (char_length(reply) <= 2000),
  created_at timestamptz not null default now()
);
alter table private.whatsapp_waiting enable row level security;

create or replace function private.make_whatsapp_code() returns text
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  made text := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
begin
  if reader is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  insert into private.whatsapp_codes as c (user_id, code_hash, expires_at, used)
  values (reader, encode(sha256(convert_to(made, 'utf8')), 'hex'), now() + interval '10 minutes', false)
  on conflict (user_id) do update set code_hash = excluded.code_hash, expires_at = excluded.expires_at, used = false;
  return made;
end;
$$;

create or replace function private.redeem_whatsapp_code(code text, phone_number text) returns text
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
  delete from public.whatsapp_links l where l.phone = phone_number and l.user_id <> found_code.user_id;
  update private.whatsapp_codes c set used = true where c.user_id = found_code.user_id;
  insert into public.whatsapp_links as l (user_id, phone) values (found_code.user_id, phone_number)
  on conflict (user_id) do update set phone = excluded.phone, book_id = null, created_at = now();
  return 'ok';
end;
$$;

create function private.keep_whatsapp_reply(reader uuid, answer text) returns void
language sql security definer set search_path = '' as $$
  insert into private.whatsapp_waiting as w (user_id, reply) values (reader, left(answer, 2000))
  on conflict (user_id) do update set reply = excluded.reply, created_at = now();
$$;

create function private.take_whatsapp_reply(reader uuid) returns table (state text, answer text)
language plpgsql security definer set search_path = '' as $$
declare
  kept private.whatsapp_waiting;
begin
  select * into kept from private.whatsapp_waiting w where w.user_id = reader and w.created_at > now() - interval '1 day' for update;
  if not found then return query select 'none', null::text; return; end if;
  if kept.reply is null then
    -- Work never takes this long, so it was lost on the way.
    return query select case when kept.created_at > now() - interval '3 minutes' then 'waiting' else 'none' end, null::text;
    return;
  end if;
  delete from private.whatsapp_waiting w where w.user_id = reader;
  return query select 'ready', kept.reply;
end;
$$;

create function public.keep_whatsapp_reply(reader uuid, answer text) returns void
language sql security invoker set search_path = '' as $$ select private.keep_whatsapp_reply(reader, answer); $$;
create function public.take_whatsapp_reply(reader uuid) returns table (state text, answer text)
language sql security invoker set search_path = '' as $$ select * from private.take_whatsapp_reply(reader); $$;

revoke execute on function
  private.keep_whatsapp_reply(uuid, text), private.take_whatsapp_reply(uuid),
  public.keep_whatsapp_reply(uuid, text), public.take_whatsapp_reply(uuid)
  from public, anon, authenticated;
grant execute on function
  private.keep_whatsapp_reply(uuid, text), private.take_whatsapp_reply(uuid),
  public.keep_whatsapp_reply(uuid, text), public.take_whatsapp_reply(uuid)
  to service_role;

grant execute on function public.find_passages(uuid, text[], integer, integer) to service_role;

commit;
