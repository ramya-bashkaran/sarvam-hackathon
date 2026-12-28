-- "A voice you love": a reader may keep up to three voices, instead of one.
alter table public.reader_voices drop constraint reader_voices_user_id_key;
create index reader_voices_user_id_idx on public.reader_voices (user_id);

-- 'have' now means the reader already has three voices.
create or replace function private.claim_voice_copy() returns text
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
begin
  if reader is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if (select count(*) from public.reader_voices v where v.user_id = reader) >= 3 then return 'have'; end if;
  if (select count(*) from public.reader_voices) >= 45 then return 'full'; end if;
  if not private.spend('voice_copy', 1) then return 'limit'; end if;
  return 'ok';
end;
$$;
