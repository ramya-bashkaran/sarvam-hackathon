-- Mystery challenges: one daily surprise from BookieBee, built from chapters the reader has reached.
-- The answer key lives in the private schema and never reaches the browser. The server (service role)
-- creates a challenge and judges free-text answers, and the reader's own session answers, asks for hints
-- and reads the result. Rewards go through private.community_grant, so each one is paid once.

-- 1. Tables -----------------------------------------------------------------------------------

create table if not exists public.mystery_challenges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- The India calendar day. One challenge a day for each reader.
  day date not null default private.today(),
  book_id uuid not null references public.books (id) on delete cascade,
  -- The chapter the challenge was written from. Nothing later in the book was sent to the model.
  max_chapter integer not null check (max_chapter >= 0),
  type text not null check (type in ('character', 'clue', 'word', 'riddle', 'ordering', 'prediction')),
  difficulty text not null check (difficulty in ('easy', 'medium', 'hard')),
  kind text not null check (kind in ('choice', 'text', 'order', 'prediction')),
  prompt text not null check (char_length(prompt) between 1 and 1200),
  -- What the browser needs to show the challenge: options, clues, letter tiles or the events to put in order.
  payload jsonb not null default '{}'::jsonb check (octet_length(payload::text) <= 8000),
  hints_total smallint not null default 0 check (hints_total between 0 and 3),
  hints_used smallint not null default 0 check (hints_used >= 0),
  attempts integer not null default 0 check (attempts >= 0),
  max_attempts integer not null check (max_attempts between 1 and 5),
  status text not null default 'open' check (status in ('open', 'waiting', 'solved', 'failed', 'expired')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  xp_granted integer check (xp_granted >= 0),
  points_granted integer check (points_granted >= 0),
  unique (user_id, day),
  check (hints_used <= hints_total),
  check (kind = case type when 'character' then 'choice' when 'ordering' then 'order' when 'prediction' then 'prediction' else 'text' end)
);
create index if not exists mystery_challenges_user_idx on public.mystery_challenges (user_id, created_at desc);

create table if not exists private.mystery_keys (
  challenge_id uuid primary key references public.mystery_challenges (id) on delete cascade,
  answer text not null check (char_length(answer) <= 400),
  variants text[] not null default '{}' check (cardinality(variants) <= 8),
  hints text[] not null default '{}' check (cardinality(hints) <= 3)
);
alter table private.mystery_keys enable row level security;

create table if not exists public.mystery_attempts (
  id bigint generated always as identity primary key,
  challenge_id uuid not null references public.mystery_challenges (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  answer text not null check (char_length(answer) <= 1000),
  -- Null for a prediction that has not been judged yet.
  correct boolean,
  created_at timestamptz not null default now()
);
create index if not exists mystery_attempts_challenge_idx on public.mystery_attempts (challenge_id, id);

alter table public.mystery_challenges enable row level security;
alter table public.mystery_attempts enable row level security;

drop policy if exists "Readers see their own mystery challenges" on public.mystery_challenges;
create policy "Readers see their own mystery challenges" on public.mystery_challenges
  for select to authenticated using (private.is_full_reader() and user_id = (select auth.uid()));

drop policy if exists "Readers see their own mystery attempts" on public.mystery_attempts;
create policy "Readers see their own mystery attempts" on public.mystery_attempts
  for select to authenticated using (private.is_full_reader() and user_id = (select auth.uid()));

revoke all on public.mystery_challenges, public.mystery_attempts from anon, authenticated;
grant select on public.mystery_challenges, public.mystery_attempts to authenticated;
grant all on public.mystery_challenges, public.mystery_attempts to service_role;

-- 2. Rules --------------------------------------------------------------------------------------

-- Answers compare without case, spaces or punctuation, so "The  Fox!" and "the fox" are the same.
create or replace function private.mystery_norm(t text) returns text
language sql immutable set search_path = '' as $$
  select regexp_replace(lower(normalize(coalesce(t, ''), NFC)), '[[:space:][:punct:]]+', '', 'g');
$$;

-- What a solved challenge pays. Every hint taken costs a quarter of it, down to a quarter.
create or replace function private.mystery_reward(p_difficulty text, p_hints integer, out xp integer, out points integer)
language sql immutable set search_path = '' as $$
  select greatest(round((case p_difficulty when 'easy' then 20 when 'medium' then 30 else 40 end) * greatest(4 - p_hints, 1) / 4.0)::integer, 1),
         greatest(round((case p_difficulty when 'easy' then 10 when 'medium' then 15 else 20 end) * greatest(4 - p_hints, 1) / 4.0)::integer, 1);
$$;

-- An open challenge past its time is over. Nobody has to run a job for this.
create or replace function private.mystery_expire(p_user uuid) returns void
language sql security definer set search_path = '' as $$
  update public.mystery_challenges set status = 'expired', completed_at = now()
   where user_id = p_user and status = 'open' and expires_at <= now();
$$;

-- What the browser may see. The answer only shows once the challenge is over.
create or replace function private.mystery_view(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  ch public.mystery_challenges;
  k private.mystery_keys;
  title text;
  reward record;
  ready boolean;
begin
  select * into ch from public.mystery_challenges where id = p_id;
  if not found then
    return null;
  end if;
  select * into k from private.mystery_keys where challenge_id = p_id;
  select b.title into title from public.books b
    where b.id = ch.book_id
      and exists (select 1 from public.library_entries e where e.user_id = ch.user_id and e.book_id = ch.book_id);
  select * into reward from private.mystery_reward(ch.difficulty, ch.hints_used);
  ready := ch.status = 'waiting' and exists (
    select 1 from public.library_entries e
     where e.user_id = ch.user_id and e.book_id = ch.book_id and e.furthest_chapter >= ch.max_chapter + 1);

  return jsonb_build_object(
    'id', ch.id,
    'day', ch.day,
    'type', ch.type,
    'difficulty', ch.difficulty,
    'kind', ch.kind,
    'prompt', ch.prompt,
    'payload', ch.payload,
    'bookTitle', title,
    'chapter', ch.max_chapter + 1,
    'status', ch.status,
    'expiresAt', ch.expires_at,
    'serverNow', now(),
    'attemptsLeft', greatest(ch.max_attempts - ch.attempts, 0),
    'hintsTotal', ch.hints_total,
    'hintsUsed', ch.hints_used,
    'hints', to_jsonb(coalesce(k.hints[1:ch.hints_used], '{}'::text[])),
    'reward', jsonb_build_object('xp', reward.xp, 'points', reward.points),
    'xpGranted', ch.xp_granted,
    'pointsGranted', ch.points_granted,
    'answer', case when ch.status in ('solved', 'failed', 'expired') and ch.kind <> 'prediction' then k.answer end,
    'prediction', case when ch.kind = 'prediction' then (select a.answer from public.mystery_attempts a where a.challenge_id = ch.id order by a.id limit 1) end,
    'ready', ready,
    'solvedTotal', (select count(*) from public.mystery_challenges s where s.user_id = ch.user_id and s.status = 'solved')
  );
end;
$$;

-- A challenge was solved: pay once, and unlock the detective hat and badge at ten.
-- The caller holds the row lock.
create or replace function private.mystery_win(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  ch public.mystery_challenges;
  reward record;
  paid jsonb;
begin
  select * into ch from public.mystery_challenges where id = p_id;
  select * into reward from private.mystery_reward(ch.difficulty, ch.hints_used);
  paid := private.community_grant(ch.user_id, 'mystery', 'mystery:' || ch.id::text, reward.xp, reward.points);
  update public.mystery_challenges
     set status = 'solved', completed_at = now(),
         xp_granted = coalesce((paid ->> 'xp')::integer, 0),
         points_granted = coalesce((paid ->> 'points')::integer, 0)
   where id = p_id;
  if (select count(*) from public.mystery_challenges s where s.user_id = ch.user_id and s.status = 'solved') >= 10 then
    insert into public.user_costumes (user_id, costume_id) values (ch.user_id, 'detective') on conflict do nothing;
    insert into public.user_community_badges (user_id, badge_id) values (ch.user_id, 'mystery_master') on conflict do nothing;
  end if;
end;
$$;

-- One answer, already judged. Records it, and pays or closes the challenge. Does nothing to a finished one.
create or replace function private.mystery_apply(p_id uuid, p_user uuid, p_answer text, p_correct boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  ch public.mystery_challenges;
begin
  select * into ch from public.mystery_challenges where id = p_id and user_id = p_user for update;
  if not found then
    raise exception 'mystery_not_found' using errcode = 'P0002';
  end if;
  if ch.status = 'open' and ch.expires_at <= now() then
    update public.mystery_challenges set status = 'expired', completed_at = now() where id = p_id;
    return private.mystery_view(p_id) || jsonb_build_object('correct', false);
  end if;
  if ch.status <> 'open' then
    return private.mystery_view(p_id) || jsonb_build_object('correct', false);
  end if;

  insert into public.mystery_attempts (challenge_id, user_id, answer, correct) values (p_id, p_user, left(p_answer, 1000), p_correct);
  update public.mystery_challenges set attempts = attempts + 1 where id = p_id returning * into ch;
  if p_correct then
    perform private.mystery_win(p_id);
  elsif ch.attempts >= ch.max_attempts then
    update public.mystery_challenges set status = 'failed', completed_at = now() where id = p_id;
  end if;
  return private.mystery_view(p_id) || jsonb_build_object('correct', p_correct);
end;
$$;

revoke all on function private.mystery_norm(text), private.mystery_reward(text, integer), private.mystery_expire(uuid), private.mystery_view(uuid),
  private.mystery_win(uuid), private.mystery_apply(uuid, uuid, text, boolean) from public, anon, authenticated;

-- 3. What the server does (the reader's session is not allowed to) ---------------------------

-- Saves today's challenge with its key. Checks the reader really has reached the chapter. Null when today's is already made.
create or replace function public.mystery_create(
  p_user uuid, p_book uuid, p_chapter integer, p_type text, p_difficulty text, p_kind text,
  p_prompt text, p_payload jsonb, p_answer text, p_variants text[], p_hints text[]
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  furthest integer;
  chapters integer;
  made uuid;
  seconds integer := case p_difficulty when 'easy' then 600 when 'medium' then 480 else 360 end;
  expected_kind text := case p_type when 'character' then 'choice' when 'ordering' then 'order' when 'prediction' then 'prediction' else 'text' end;
begin
  select e.furthest_chapter, b.chapter_count into furthest, chapters
    from public.library_entries e join public.books b on b.id = e.book_id
   where e.user_id = p_user and e.book_id = p_book;
  if not found or p_chapter > furthest or p_chapter >= chapters then
    raise exception 'chapter_not_reached' using errcode = 'P0002';
  end if;
  if p_type = 'prediction' and not (p_chapter = furthest and p_chapter + 1 < chapters) then
    raise exception 'chapter_not_reached' using errcode = 'P0002';
  end if;
  if p_kind <> expected_kind or (p_type <> 'prediction' and char_length(trim(coalesce(p_answer, ''))) = 0) then
    raise exception 'invalid_mystery' using errcode = 'P0001';
  end if;

  insert into public.mystery_challenges
    (user_id, book_id, max_chapter, type, difficulty, kind, prompt, payload, hints_total, max_attempts, expires_at)
  values
    (p_user, p_book, p_chapter, p_type, p_difficulty, p_kind, p_prompt, coalesce(p_payload, '{}'::jsonb),
     coalesce(cardinality(p_hints), 0),
     case p_kind when 'text' then 3 when 'prediction' then 1 else 2 end,
     now() + make_interval(secs => seconds))
  on conflict (user_id, day) do nothing
  returning id into made;
  if made is null then
    return null;
  end if;
  insert into private.mystery_keys (challenge_id, answer, variants, hints)
  values (made, coalesce(trim(p_answer), ''), coalesce(p_variants, '{}'), coalesce(p_hints, '{}'));
  return made;
end;
$$;

-- What the judge needs to compare a free-text answer with the key. Only while the challenge is still open.
create or replace function public.mystery_judge_context(p_user uuid, p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('question', c.prompt, 'expected', k.answer, 'variants', to_jsonb(k.variants))
    from public.mystery_challenges c join private.mystery_keys k on k.challenge_id = c.id
   where c.id = p_id and c.user_id = p_user and c.kind = 'text' and c.status = 'open' and c.expires_at > now();
$$;

-- The judge's verdict on a free-text answer.
create or replace function public.mystery_judged(p_user uuid, p_id uuid, p_answer text, p_accepted boolean) returns jsonb
language sql security definer set search_path = '' as $$
  select private.mystery_apply(p_id, p_user, p_answer, p_accepted);
$$;

-- The judge's verdict on a prediction, once the reader has reached the next chapter.
create or replace function public.mystery_settle(p_user uuid, p_id uuid, p_accepted boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  ch public.mystery_challenges;
begin
  select * into ch from public.mystery_challenges where id = p_id and user_id = p_user for update;
  if not found then
    raise exception 'mystery_not_found' using errcode = 'P0002';
  end if;
  if ch.status <> 'waiting' or not exists (
    select 1 from public.library_entries e
     where e.user_id = p_user and e.book_id = ch.book_id and e.furthest_chapter >= ch.max_chapter + 1) then
    return private.mystery_view(p_id) || jsonb_build_object('correct', false);
  end if;
  update public.mystery_attempts set correct = p_accepted where challenge_id = p_id and correct is null;
  if p_accepted then
    perform private.mystery_win(p_id);
  else
    update public.mystery_challenges set status = 'failed', completed_at = now() where id = p_id;
  end if;
  return private.mystery_view(p_id) || jsonb_build_object('correct', p_accepted);
end;
$$;

revoke all on function public.mystery_create(uuid, uuid, integer, text, text, text, text, jsonb, text, text[], text[]),
  public.mystery_judge_context(uuid, uuid), public.mystery_judged(uuid, uuid, text, boolean), public.mystery_settle(uuid, uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.mystery_create(uuid, uuid, integer, text, text, text, text, jsonb, text, text[], text[]),
  public.mystery_judge_context(uuid, uuid), public.mystery_judged(uuid, uuid, text, boolean), public.mystery_settle(uuid, uuid, boolean)
  to service_role;

-- 4. What the reader does ---------------------------------------------------------------------

-- Today's challenge, or null when the reader has not opened one yet.
create or replace function public.mystery_today() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  found_id uuid;
begin
  if not private.is_full_reader() then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
  perform private.mystery_expire(reader);
  select c.id into found_id from public.mystery_challenges c where c.user_id = reader and c.day = private.today();
  if found_id is null then
    return null;
  end if;
  return private.mystery_view(found_id);
end;
$$;

-- One answer. A right answer pays. A free-text answer that does not match is sent to the judge: this
-- says so with "judge" and records nothing, so the reader's attempts are only spent on a verdict.
create or replace function public.mystery_answer(p_id uuid, p_answer text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  ch public.mystery_challenges;
  k private.mystery_keys;
  matched boolean;
  given text := trim(coalesce(p_answer, ''));
begin
  if not private.is_full_reader() then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
  if char_length(given) = 0 or char_length(given) > 1000 then
    raise exception 'invalid_answer' using errcode = 'P0001';
  end if;
  select * into ch from public.mystery_challenges where id = p_id and user_id = reader for update;
  if not found then
    raise exception 'mystery_not_found' using errcode = 'P0002';
  end if;
  if ch.status = 'open' and ch.expires_at <= now() then
    update public.mystery_challenges set status = 'expired', completed_at = now() where id = p_id;
    return private.mystery_view(p_id) || jsonb_build_object('correct', false);
  end if;
  if ch.status <> 'open' then
    return private.mystery_view(p_id) || jsonb_build_object('correct', false);
  end if;

  if ch.kind = 'prediction' then
    insert into public.mystery_attempts (challenge_id, user_id, answer, correct) values (p_id, reader, given, null);
    update public.mystery_challenges set attempts = attempts + 1, status = 'waiting' where id = p_id;
    return private.mystery_view(p_id) || jsonb_build_object('correct', null);
  end if;

  select * into k from private.mystery_keys where challenge_id = p_id;
  matched := private.mystery_norm(given) = private.mystery_norm(k.answer)
    or exists (select 1 from unnest(k.variants) v where private.mystery_norm(v) = private.mystery_norm(given));
  if not matched and ch.kind = 'text' and char_length(private.mystery_norm(given)) >= 2 then
    return private.mystery_view(p_id) || jsonb_build_object('judge', true);
  end if;
  return private.mystery_apply(p_id, reader, given, matched);
end;
$$;

-- Shows the next hint. Each one lowers the reward.
create or replace function public.mystery_hint(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  ch public.mystery_challenges;
begin
  if not private.is_full_reader() then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
  select * into ch from public.mystery_challenges where id = p_id and user_id = reader for update;
  if not found then
    raise exception 'mystery_not_found' using errcode = 'P0002';
  end if;
  if ch.status = 'open' and ch.expires_at <= now() then
    update public.mystery_challenges set status = 'expired', completed_at = now() where id = p_id;
  elsif ch.status = 'open' and ch.hints_used < ch.hints_total then
    update public.mystery_challenges set hints_used = hints_used + 1 where id = p_id;
  end if;
  return private.mystery_view(p_id);
end;
$$;

-- What a waiting prediction needs to be judged. Null until the reader has reached the next chapter.
create or replace function public.mystery_waiting(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
begin
  if not private.is_full_reader() then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
  return (
    select jsonb_build_object(
      'question', c.prompt,
      'prediction', (select a.answer from public.mystery_attempts a where a.challenge_id = c.id order by a.id limit 1),
      'bookId', c.book_id,
      'nextChapter', c.max_chapter + 1)
      from public.mystery_challenges c
     where c.id = p_id and c.user_id = reader and c.status = 'waiting'
       and exists (select 1 from public.library_entries e
                    where e.user_id = reader and e.book_id = c.book_id and e.furthest_chapter >= c.max_chapter + 1));
end;
$$;

-- Past challenges, newest first, a page at a time.
create or replace function public.mystery_history(p_before timestamptz default null, p_limit integer default 10) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
begin
  if not private.is_full_reader() then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(x.item order by x.created_at desc)
      from (
        select c.created_at,
               jsonb_build_object(
                 'id', c.id, 'day', c.day, 'type', c.type, 'difficulty', c.difficulty, 'status', c.status,
                 'createdAt', c.created_at,
                 'bookTitle', (select b.title from public.books b join public.library_entries e on e.book_id = b.id and e.user_id = reader where b.id = c.book_id),
                 'xpGranted', c.xp_granted, 'pointsGranted', c.points_granted,
                 'ready', c.status = 'waiting' and exists (
                   select 1 from public.library_entries e where e.user_id = reader and e.book_id = c.book_id and e.furthest_chapter >= c.max_chapter + 1)
               ) as item
          from public.mystery_challenges c
         where c.user_id = reader and (p_before is null or c.created_at < p_before)
         order by c.created_at desc
         limit least(greatest(coalesce(p_limit, 10), 1), 30)
      ) x), '[]'::jsonb);
end;
$$;

revoke all on function public.mystery_today(), public.mystery_answer(uuid, text), public.mystery_hint(uuid), public.mystery_waiting(uuid),
  public.mystery_history(timestamptz, integer) from public, anon;
grant execute on function public.mystery_today(), public.mystery_answer(uuid, text), public.mystery_hint(uuid), public.mystery_waiting(uuid),
  public.mystery_history(timestamptz, integer) to authenticated;
