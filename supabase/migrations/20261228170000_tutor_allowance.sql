-- Professor Bee: counts each lesson turn ('tutor') and each spoken line or recording ('tutor_voice') against the daily limits.

insert into private.daily_limits (name, per_reader, everyone) values ('tutor_voice', 100, 3000)
on conflict (name) do update set per_reader = excluded.per_reader, everyone = excluded.everyone;

-- Uses up one of today's tutor limit, or answers false and uses nothing.
create function private.claim_tutor(what text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if what is null or what not in ('tutor', 'tutor_voice') then
    raise exception 'unknown_limit' using errcode = '22023';
  end if;
  return private.spend(what, 1);
end;
$$;
create function public.claim_tutor(what text) returns boolean
language sql security invoker set search_path = '' as $$ select private.claim_tutor(what); $$;
revoke execute on function private.claim_tutor(text) from public, anon;
revoke execute on function public.claim_tutor(text) from public, anon;
grant execute on function private.claim_tutor(text), public.claim_tutor(text) to authenticated;
