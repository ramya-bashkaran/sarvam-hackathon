-- Recall. Cards and words come back after 1, 3, 7 and 21 days, then they are learnt.

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  card_id uuid unique references public.cards (id) on delete cascade,
  -- Or a word from a chapter, with its meaning in the reader's language.
  book_id uuid references public.books (id) on delete cascade,
  chapter_position integer check (chapter_position between 0 and 599),
  language text check (language in ('en', 'ta')),
  word text check (char_length(word) between 1 and 60),
  meaning text check (char_length(meaning) between 1 and 200),
  clue text check (char_length(clue) <= 300),
  -- 0 is new. 1 to 4 wait 1, 3, 7 and 21 days. 5 is learnt, with no day to return.
  step smallint not null default 0 check (step between 0 and 5),
  due date,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  check ((card_id is not null and word is null and book_id is null) or (card_id is null and word is not null and meaning is not null and book_id is not null and chapter_position is not null and language is not null)),
  unique (user_id, book_id, language, word)
);
create index reviews_due_idx on public.reviews (user_id, due);
create index reviews_book_id_idx on public.reviews (book_id);

-- A situation BookieBee describes, and the cards to choose from.
create table public.recalls (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Which card is right, and why. Readers can't select these three columns, so the answer stays hidden.
  card_id uuid not null references public.cards (id) on delete cascade,
  answer smallint not null check (answer between 0 and 3),
  why text not null default '' check (char_length(why) <= 500),
  language text not null check (language in ('en', 'ta')),
  situation text not null check (char_length(situation) between 1 and 1500),
  options text[] not null check (cardinality(options) between 2 and 4),
  correct boolean,
  answered_at timestamptz,
  -- How the reader would use the idea, and what BookieBee said to that.
  reply text check (char_length(reply) between 1 and 1000),
  feedback text check (char_length(feedback) between 1 and 1500),
  created_at timestamptz not null default now()
);
create index recalls_reader_idx on public.recalls (user_id, created_at desc);
create index recalls_card_id_idx on public.recalls (card_id);

alter table public.reviews enable row level security;
alter table public.recalls enable row level security;
create policy "Readers see their own reviews" on public.reviews for select to authenticated using (user_id = (select auth.uid()));
create policy "Readers see their own recalls" on public.recalls for select to authenticated using (user_id = (select auth.uid()));
create policy "Readers save a reply to an answered recall" on public.recalls
  for update to authenticated using (user_id = (select auth.uid()) and answered_at is not null) with check (user_id = (select auth.uid()));
revoke all on public.reviews, public.recalls from anon, authenticated;
grant select on public.reviews to authenticated;
grant select (id, user_id, language, situation, options, correct, answered_at, reply, feedback, created_at), update (reply, feedback) on public.recalls to authenticated;

-- Moves one review along. Practising early never skips a wait, but a miss always starts again.
create function private.move_review(review uuid, knew boolean) returns date
language plpgsql security definer set search_path = '' as $$
declare
  r public.reviews;
  next_step integer;
  next_due date;
begin
  select * into strict r from public.reviews v where v.id = review for update;
  next_step := r.step;
  next_due := r.due;
  if not knew then
    next_step := 1;
    next_due := private.today() + 1;
  elsif r.due <= private.today() then
    next_step := least(r.step + 1, 5);
    next_due := private.today() + (array[1, 3, 7, 21])[next_step];
  end if;
  update public.reviews v set step = next_step, due = next_due, reviewed_at = now() where v.id = review;
  return next_due;
end;
$$;
revoke execute on function private.move_review(uuid, boolean) from public;

-- Every kept card comes back the next day.
create function private.card_gets_review() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.reviews (user_id, card_id, step, due) values (new.user_id, new.id, 1, private.today() + 1);
  return new;
end;
$$;
revoke execute on function private.card_gets_review() from public;
create trigger card_gets_review after insert on public.cards for each row execute function private.card_gets_review();
insert into public.reviews (user_id, card_id, step, due) select c.user_id, c.id, 1, private.today() + 1 from public.cards c;

-- Saves a situation the server has checked. Null after forty in a day.
create function private.create_recall(card uuid, lang text, situation text, options text[], answer integer, why text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  made uuid;
begin
  if reader is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if not exists (select 1 from public.cards c where c.id = card and c.user_id = reader) then
    raise exception 'card_not_found' using errcode = 'P0002';
  end if;
  if answer is null or answer not between 0 and cardinality(options) - 1 then
    raise exception 'invalid_recall' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtext('recall' || reader));
  if (select count(*) from public.recalls r where r.user_id = reader and (r.created_at at time zone 'Asia/Kolkata')::date = private.today()) >= 40 then
    return null;
  end if;
  insert into public.recalls (user_id, card_id, language, situation, options, answer, why)
  values (reader, card, lang, situation, options, answer, coalesce(why, '')) returning id into made;
  return made;
end;
$$;

-- Marks a choice, moves the card along and gives XP: once a day for each card, and only for the first try.
create function private.answer_recall(recall uuid, choice integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  r public.recalls;
  hit boolean;
  points integer;
  next_due date;
begin
  if reader is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  select * into r from public.recalls q where q.id = recall and q.user_id = reader for update;
  if not found or r.answered_at is not null or choice is null or choice not between 0 and cardinality(r.options) - 1 then
    raise exception 'recall_not_open' using errcode = 'P0002';
  end if;
  hit := choice = r.answer;
  update public.recalls q set correct = hit, answered_at = now() where q.id = recall;
  select private.move_review(v.id, hit) into next_due from public.reviews v where v.card_id = r.card_id;
  points := private.award(reader, 'recall', r.card_id || ':' || private.today(), case when hit then 10 else 0 end, true);
  return jsonb_build_object('correct', hit, 'answer', r.answer, 'why', r.why, 'cardId', r.card_id, 'xp', points, 'due', next_due);
end;
$$;

-- Adds a chapter's words to the reader's flashcards.
create function private.learn_words(book uuid, chapter integer, lang text) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  added integer;
begin
  if reader is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if not exists (select 1 from public.library_entries e where e.user_id = reader and e.book_id = book and chapter <= e.furthest_chapter) then
    raise exception 'book_not_found' using errcode = 'P0002';
  end if;
  insert into public.reviews (user_id, book_id, chapter_position, language, word, meaning, clue, step, due)
  select reader, book, chapter, lang, w ->> 'word', w ->> 'meaning', w ->> 'clue', 0, private.today()
  from (
    select s.words from public.chapter_words s
    where s.book_id = book and s.chapter_position = chapter and s.language = lang and (s.owner_id = reader or s.owner_id is null)
    order by s.created_at limit 1
  ) found, jsonb_array_elements(found.words) w
  on conflict do nothing;
  get diagnostics added = row_count;
  return added;
end;
$$;

-- The reader says whether they knew a word. That is their own word for it, so it earns no XP,
-- but five words count as a day of reading for the streak.
create function private.mark_word(review uuid, knew boolean) returns date
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  next_due date;
begin
  if reader is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if knew is null or not exists (select 1 from public.reviews v where v.id = review and v.user_id = reader and v.word is not null) then
    raise exception 'word_not_found' using errcode = 'P0002';
  end if;
  next_due := private.move_review(review, knew);
  if (select count(*) from public.reviews v where v.user_id = reader and v.word is not null and (v.reviewed_at at time zone 'Asia/Kolkata')::date = private.today()) >= 5 then
    perform private.award(reader, 'recall', 'words:' || private.today(), 0, true);
  end if;
  return next_due;
end;
$$;

-- Say it: short recordings turned into text. The recordings themselves are never saved.
insert into private.daily_limits values ('speech', 30, 300);
create table private.speech_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  clips integer not null default 0,
  primary key (user_id, day)
);
create index speech_usage_day_idx on private.speech_usage (day);
alter table private.speech_usage enable row level security;

create function private.claim_speech() returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  reader uuid := (select auth.uid());
  most private.daily_limits;
begin
  if reader is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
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

create function public.create_recall(card uuid, lang text, situation text, options text[], answer integer, why text default '') returns uuid
language sql security invoker set search_path = '' as $$ select private.create_recall(card, lang, situation, options, answer, why); $$;
create function public.answer_recall(recall uuid, choice integer) returns jsonb
language sql security invoker set search_path = '' as $$ select private.answer_recall(recall, choice); $$;
create function public.learn_words(book uuid, chapter integer, lang text) returns integer
language sql security invoker set search_path = '' as $$ select private.learn_words(book, chapter, lang); $$;
create function public.mark_word(review uuid, knew boolean) returns date
language sql security invoker set search_path = '' as $$ select private.mark_word(review, knew); $$;
create function public.claim_speech() returns boolean
language sql security invoker set search_path = '' as $$ select private.claim_speech(); $$;
revoke execute on function private.create_recall(uuid, text, text, text[], integer, text), private.answer_recall(uuid, integer), private.learn_words(uuid, integer, text), private.mark_word(uuid, boolean), private.claim_speech() from public;
revoke execute on function public.create_recall(uuid, text, text, text[], integer, text), public.answer_recall(uuid, integer), public.learn_words(uuid, integer, text), public.mark_word(uuid, boolean), public.claim_speech() from public, anon;
grant execute on function private.create_recall(uuid, text, text, text[], integer, text), private.answer_recall(uuid, integer), private.learn_words(uuid, integer, text), private.mark_word(uuid, boolean), private.claim_speech() to authenticated;
grant execute on function public.create_recall(uuid, text, text, text[], integer, text), public.answer_recall(uuid, integer), public.learn_words(uuid, integer, text), public.mark_word(uuid, boolean), public.claim_speech() to authenticated;
