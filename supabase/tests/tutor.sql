\set ON_ERROR_STOP on
-- Professor Bee: sessions, messages and progress stay with their reader, and the tutor limit is set.
-- Runs after privacy.sql and community.sql, so it uses its own readers.
\set tia '''00000000-0000-0000-0000-0000000000d1'''
\set uma '''00000000-0000-0000-0000-0000000000d2'''
reset role;
insert into auth.users values (:tia), (:uma);
select set_config('request.jwt.claims', '', false);

create function pg_temp.expect(label text, ok boolean) returns void language plpgsql as
  $$ begin if ok is not true then raise exception 'FAILED: %', label; end if; raise notice 'ok: %', label; end $$;
create function pg_temp.blocked(label text, statement text) returns void language plpgsql as $$
begin
  begin execute statement;
  exception when others then raise notice 'ok: % (%)', label, sqlerrm; return; end;
  raise exception 'FAILED, was allowed: %', label;
end $$;

select pg_temp.expect('the tutor limit is 50 each and 1,500 together',
  (select per_reader = 50 and everyone = 1500 from private.daily_limits where name = 'tutor'));

-- Tia saves a book, starts a lesson and a book lesson, and keeps some progress.
set role authenticated;
select set_config('request.jwt.claim.sub', :tia, false);
select public.create_book('{"title":"Tia book","language":"en","format":"txt","wordCount":2}', '[{"title":"One","paragraphs":["Alpha"]}]') as id \gset tbook_
insert into public.tutor_sessions (mode, subject) values ('teach', 'Photosynthesis') returning id as session \gset tia_
insert into public.tutor_sessions (mode, subject, book_id, chapter_position, language) values ('book', 'Alpha', :'tbook_id', 0, 'ta');
insert into public.tutor_messages (session_id, role, content) values (:'tia_session', 'reader', 'Teach me');
insert into public.tutor_messages (session_id, role, stage, content, sources)
  values (:'tia_session', 'bee', 'intro', 'Plants make food from light.', '[{"title":"x","url":"https://example.org"}]');
insert into public.tutor_progress (topic, level, mastery_score, quizzes_taken) values ('Photosynthesis', 'beginner', 40, 1);
select pg_temp.expect('a reader sees her sessions', (select count(*) = 2 from public.tutor_sessions));
select pg_temp.expect('her sessions and messages carry her id', (select count(*) = 2 from public.tutor_messages where user_id = :tia));
select pg_temp.expect('a reader sees her progress', (select count(*) = 1 from public.tutor_progress));
select pg_temp.blocked('a book lesson without a book', $$insert into public.tutor_sessions (mode, subject) values ('book', 'x')$$);
select pg_temp.blocked('a chapter without a book', $$insert into public.tutor_sessions (mode, subject, chapter_position) values ('teach', 'x', 0)$$);
select pg_temp.blocked('an unknown mode', $$insert into public.tutor_sessions (mode, subject) values ('chat', 'x')$$);
select pg_temp.blocked('an unknown stage', format('insert into public.tutor_messages (session_id, role, stage, content) values (%L, ''bee'', ''nap'', ''x'')', :'tia_session'));
select pg_temp.blocked('a mastery score above 100', $$update public.tutor_progress set mastery_score = 101$$);
select pg_temp.blocked('the same topic twice', $$insert into public.tutor_progress (topic) values ('Photosynthesis')$$);
select pg_temp.blocked('writing the updated time', $$update public.tutor_sessions set updated_at = now() - interval '1 day'$$);
select pg_temp.blocked('a lesson for someone else', format('insert into public.tutor_sessions (user_id, mode, subject) values (%L, ''teach'', ''x'')', trim(both '''' from :uma)));
select pg_temp.blocked('reading the limits', 'select * from private.daily_limits');
select pg_temp.expect('a tutor turn can be claimed', public.claim_tutor('tutor'));
select pg_temp.expect('a spoken line can be claimed', public.claim_tutor('tutor_voice'));
select pg_temp.blocked('claiming an unknown limit', $$select public.claim_tutor('chat')$$);

-- Uma sees none of it and can't add to it.
select set_config('request.jwt.claim.sub', :uma, false);
select pg_temp.expect('another reader sees no sessions', (select count(*) = 0 from public.tutor_sessions));
select pg_temp.expect('another reader sees no messages', (select count(*) = 0 from public.tutor_messages));
select pg_temp.expect('another reader sees no progress', (select count(*) = 0 from public.tutor_progress));
select pg_temp.blocked('a message in someone else''s session', format('insert into public.tutor_messages (session_id, role, content) values (%L, ''reader'', ''hi'')', :'tia_session'));
select pg_temp.blocked('a lesson from someone else''s book', format('insert into public.tutor_sessions (mode, subject, book_id) values (''book'', ''x'', %L)', :'tbook_id'));
update public.tutor_sessions set subject = 'Hacked';
delete from public.tutor_sessions;
delete from public.tutor_messages;
update public.tutor_progress set mastery_score = 100;
delete from public.tutor_progress;
select set_config('request.jwt.claim.sub', :tia, false);
select pg_temp.expect('someone else''s changes and deletes touch nothing', (
  select (select count(*) = 2 from public.tutor_sessions where subject <> 'Hacked')
     and (select count(*) = 2 from public.tutor_messages)
     and (select mastery_score = 40 from public.tutor_progress)));
select pg_temp.expect('an update moves the updated time', (
  select updated_at >= created_at from public.tutor_sessions where id = :'tia_session'));

-- Guests have no access.
reset role;
set role anon;
select pg_temp.blocked('a guest reads sessions', 'select * from public.tutor_sessions');
select pg_temp.blocked('a guest reads messages', 'select * from public.tutor_messages');
select pg_temp.blocked('a guest reads progress', 'select * from public.tutor_progress');

-- Clearing a lesson clears its lines.
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', :tia, false);
delete from public.tutor_sessions where id = :'tia_session';
select pg_temp.expect('deleting a session deletes its messages', (select count(*) = 0 from public.tutor_messages));
