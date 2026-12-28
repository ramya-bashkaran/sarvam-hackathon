-- How well BookieBee did in a finished talk, so the team can improve it. Numbers only, never anything that was said.
-- Only the server writes here, and no reader can see it. It goes with the talk.
create table public.talk_ratings (
  talk_id uuid primary key references public.talks (id) on delete cascade,
  voice boolean not null,
  language text not null check (language in ('en', 'ta')),
  -- Words in each of BookieBee's turns, on average.
  bee_words integer not null,
  -- Turns with more than one question.
  two_questions integer not null,
  -- How much of the talking the reader did, from 0 to 100.
  reader_share integer not null check (reader_share between 0 and 100),
  -- Sarvam Prism's answers, from 0 to 100. Empty when it couldn't answer.
  scores jsonb not null default '{}' check (jsonb_typeof(scores) = 'object'),
  created_at timestamptz not null default now()
);
alter table public.talk_ratings enable row level security;
revoke all on public.talk_ratings from anon, authenticated;
grant select, insert, update, delete on public.talk_ratings to service_role;
