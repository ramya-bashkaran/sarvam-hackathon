-- During a call, BookieBee's voice agent can ask our server to look in the book.
-- The count lives on the talk. Readers can't change it, because they may only update a talk's end.
alter table public.talks add column lookups smallint not null default 0;

-- Allows a look only while the call can still be running, and at most six times in one call.
-- Answers with whose talk it is, or with nothing.
create function private.claim_book_lookup(talk uuid) returns table (reader uuid, book uuid, chapter integer)
language sql security definer set search_path = '' as $$
  update public.talks t set lookups = t.lookups + 1
  where t.id = talk and t.finished_at is null and t.voice_at > now() - interval '6 minutes' and t.lookups < 6
  returning t.user_id, t.book_id, t.chapter_position;
$$;
create function public.claim_book_lookup(talk uuid) returns table (reader uuid, book uuid, chapter integer)
language sql security invoker set search_path = '' as $$ select * from private.claim_book_lookup(talk); $$;

-- Only our server may ask, after checking the agent's secret.
revoke execute on function private.claim_book_lookup(uuid) from public;
revoke execute on function public.claim_book_lookup(uuid) from public, anon, authenticated;
grant execute on function private.claim_book_lookup(uuid), public.claim_book_lookup(uuid) to service_role;
