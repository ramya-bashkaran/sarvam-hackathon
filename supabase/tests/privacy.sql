\set ON_ERROR_STOP on
\set asha '''00000000-0000-0000-0000-00000000000a'''
\set bala '''00000000-0000-0000-0000-00000000000b'''
insert into auth.users values (:asha), (:bala);
insert into public.books (id, owner_id, title, format) values ('10000000-0000-0000-0000-000000000000', null, 'Ready book', 'txt');
insert into public.chapters values ('10000000-0000-0000-0000-000000000000', 0, 'One', array['Open to all.']);

create function pg_temp.expect(label text, ok boolean) returns void language plpgsql as
  $$ begin if ok is not true then raise exception 'FAILED: %', label; end if; raise notice 'ok: %', label; end $$;
create function pg_temp.blocked(label text, statement text) returns void language plpgsql as $$
begin
  begin execute statement;
  exception when others then raise notice 'ok: % (%)', label, sqlerrm; return; end;
  raise exception 'FAILED, was allowed: %', label;
end $$;

-- Makes a card due, answers it right, and tells how many days until it returns. -1 means never.
create function pg_temp.next_wait(card uuid) returns integer language plpgsql security definer as $$
begin
  update public.reviews set due = private.today() where card_id = card;
  return coalesce((public.answer_recall(public.create_recall(card, 'en', 'x', '{Right,Wrong}', 0), 0) ->> 'due')::date - private.today(), -1);
end $$;

-- Asha saves a book.
set role authenticated;
select set_config('request.jwt.claim.sub', :asha, false);
select public.create_book(
  '{"title":"Private book","language":"ta","format":"epub","wordCount":4}',
  '[{"title":"முதல்","paragraphs":["வணக்கம் உலகம்","Second"],"styles":{"0":"heading"}},{"title":"Two","paragraphs":["Third"]}]') as id \gset book_
select set_config('test.book', :'book_id', false);
insert into public.annotations (book_id, kind, chapter_position, paragraph, note)
  values (:'book_id', 'note', 0, 0, 'secret');
insert into public.profiles (id, display_name) values (:asha, 'Asha');
select pg_temp.expect('owner reads her book in order',
  (select paragraphs = array['வணக்கம் உலகம்','Second'] from public.chapters where book_id = :'book_id' and position = 0));
select pg_temp.expect('owner sees her library entry', (select count(*) = 1 from public.library_entries));
select pg_temp.expect('owner sees the ready book too', (select count(*) = 2 from public.books));
select pg_temp.expect('paragraph styles are saved, and optional', (
  select array_agg(styles order by position) = array['{"0":"heading"}', '{}']::jsonb[] from public.chapters where book_id = current_setting('test.book')::uuid));
select pg_temp.blocked('a book needs chapters', $$select public.create_book('{"title":"x","language":"en","format":"txt"}','[]')$$);
select pg_temp.expect('a failed save leaves nothing behind', (select count(*) = 2 from public.books));

-- Bala tries to reach it.
select set_config('request.jwt.claim.sub', :bala, false);
select pg_temp.expect('other reader sees only the ready book', (select array_agg(title) = array['Ready book'] from public.books));
select pg_temp.expect('other reader sees no private chapters', (select count(*) = 1 from public.chapters));
select pg_temp.expect('other reader sees no notes', (select count(*) = 0 from public.annotations));
select pg_temp.expect('other reader sees no library entries', (select count(*) = 0 from public.library_entries));
select pg_temp.expect('other reader sees no profiles', (select count(*) = 0 from public.profiles));
select pg_temp.blocked('adding someone else''s book to a library',
  format('insert into public.library_entries (book_id) values (%L)', current_setting('test.book')));
select pg_temp.blocked('annotating someone else''s book',
  format('insert into public.annotations (book_id, kind, chapter_position, paragraph) values (%L, ''note'', 0, 0)', current_setting('test.book')));
select pg_temp.blocked('adding chapters to someone else''s book',
  format('insert into public.chapters values (%L, 9, ''x'', array[''x''])', current_setting('test.book')));
select pg_temp.blocked('adding chapters to a ready book',
  $$insert into public.chapters values ('10000000-0000-0000-0000-000000000000', 9, 'x', array['x'])$$);
select pg_temp.blocked('creating a ready book', $$insert into public.books (owner_id, title, format) values (null, 'x', 'txt')$$);
select pg_temp.blocked('creating a book for someone else',
  $$insert into public.books (owner_id, title, format) values ('00000000-0000-0000-0000-00000000000a', 'x', 'txt')$$);
update public.books set title = 'hacked';
delete from public.books;
delete from public.annotations;
select pg_temp.blocked('reading AI usage', 'select * from private.ai_usage');

-- The daily allowance runs out, for this reader only.
select pg_temp.expect('first use leaves 59', public.use_ai_allowance() = 59);
select count(public.use_ai_allowance()) as used from generate_series(1, 59) \gset
select pg_temp.expect('the 61st use is refused', public.use_ai_allowance() = -1);

-- Books per reader are capped.
do $$ begin for i in 1..40 loop insert into public.books (title, format) values ('b' || i, 'txt'); end loop; end $$;
select pg_temp.blocked('a 41st book', $$insert into public.books (title, format) values ('one too many', 'txt')$$);

select set_config('request.jwt.claim.sub', :asha, false);
select pg_temp.expect('the book survived', (select count(*) = 1 from public.books where title = 'Private book'));
select pg_temp.expect('the note survived', (select count(*) = 1 from public.annotations));
select pg_temp.expect('the ready book survived', (select count(*) = 1 from public.books where owner_id is null));
select pg_temp.blocked('giving a book away', $$update public.books set owner_id = '00000000-0000-0000-0000-00000000000b' where title = 'Private book'$$);
select pg_temp.expect('another reader''s allowance is separate', public.use_ai_allowance() = 59);

-- BookieBee: conversations and summaries stay private, and search respects both owner and chapter.
select id as private_book from public.books where title = 'Private book' \gset
insert into public.bee_messages (book_id, chapter_position, role, action, content) values (:'private_book', 0, 'reader', 'ask', 'secret question');
insert into public.chapter_summaries (book_id, chapter_position, language, level, content) values (:'private_book', 0, 'en', 'beginner', 'secret summary');
insert into public.books (title, format) values ('Search book', 'txt') returning id as search_book \gset
insert into public.chapters values
  (:'search_book', 0, 'One', array['The captain slept.', 'அவள் கேப்டனிடம் பேசினாள்.', 'Rain fell. The Captain found a lantern.']),
  (:'search_book', 1, 'Two', array['The captain opened the door.']);
select pg_temp.expect('search ranks the best passage first',
  (select paragraph = 2 from public.find_passages(:'search_book', array['captain', 'lantern'], 0) limit 1));
select pg_temp.expect('search stops at the reader''s chapter',
  (select bool_and(chapter_position = 0) and count(*) = 2 from public.find_passages(:'search_book', array['captain'], 0)));
select pg_temp.expect('search finds Tamil words with other endings',
  (select count(*) = 1 from public.find_passages(:'search_book', array['கேப்டன'], 0)));
select set_config('request.jwt.claim.sub', :bala, false);
select pg_temp.expect('another reader sees no conversations', (select count(*) = 0 from public.bee_messages));
select pg_temp.expect('another reader sees no summaries', (select count(*) = 0 from public.chapter_summaries));
select pg_temp.expect('another reader finds no passages', (select count(*) = 0 from public.find_passages(:'search_book', array['captain'], 9)));
select pg_temp.blocked('writing in someone else''s conversation',
  $$insert into public.bee_messages (user_id, book_id, chapter_position, role, action, content) select '00000000-0000-0000-0000-00000000000a', id, 0, 'bee', 'ask', 'x' from public.books where owner_id is null limit 1$$);

-- Talks: private, and the voice allowance can't be bypassed.
select set_config('request.jwt.claim.sub', :asha, false);
insert into public.chapter_guides (book_id, chapter_position, language, level, question, notes) values (:'private_book', 0, 'en', 'beginner', 'Why?', 'secret notes');
insert into public.talks (book_id, chapter_position, language) values (:'private_book', 0, 'en') returning id as talk \gset
select set_config('test.talk', :'talk', false);
insert into public.talk_lines (talk_id, position, role, content) values (:'talk', 0, 'bee', 'Hello');
insert into public.talk_lines (talk_id, position, role, content) values (:'talk', 0, 'bee', 'Hello there') on conflict (talk_id, position) do update set content = excluded.content;
select pg_temp.expect('a line can be completed', (select content = 'Hello there' from public.talk_lines));
select pg_temp.blocked('marking voice as unused', 'update public.talks set voice_at = null');
select pg_temp.blocked('starting a talk for someone else',
  $$insert into public.talks (user_id, book_id, chapter_position, language) select '00000000-0000-0000-0000-00000000000b', id, 0, 'en' from public.books limit 1$$);
select pg_temp.blocked('reading voice usage', 'select * from private.voice_usage');

select set_config('request.jwt.claim.sub', :bala, false);
select pg_temp.expect('another reader sees no talks', (select count(*) = 0 from public.talks));
select pg_temp.expect('another reader sees no lines', (select count(*) = 0 from public.talk_lines));
select pg_temp.expect('another reader sees no guides', (select count(*) = 0 from public.chapter_guides));
select pg_temp.expect('another reader can''t use the talk for voice', public.claim_voice_call(:'talk') = 'missing');
select pg_temp.blocked('adding a line to someone else''s talk',
  format('insert into public.talk_lines values (%L, 5, ''reader'', ''x'')', current_setting('test.talk')));
update public.talk_lines set content = 'hacked';
delete from public.talks;

select set_config('request.jwt.claim.sub', :asha, false);
select pg_temp.expect('the talk survived', (select content = 'Hello there' from public.talk_lines));
select pg_temp.expect('voice starts once', public.claim_voice_call(:'talk') = 'ok');
select pg_temp.expect('the same talk can''t call twice', public.claim_voice_call(:'talk') = 'used');
select pg_temp.blocked('a reader resets the book look-ups', 'update public.talks set lookups = 0');
select pg_temp.blocked('a reader looks in the book for a call', format('select * from public.claim_book_lookup(%L)', :'talk'));
reset role;
select pg_temp.expect('the server looks in this reader''s book', (select reader = :asha and book = :'private_book' and chapter = 0 from public.claim_book_lookup(:'talk')));
create function pg_temp.looks(talk uuid, times integer) returns integer language plpgsql as $$
declare found_book integer := 0;
begin
  for i in 1..times loop
    if exists (select 1 from public.claim_book_lookup(talk)) then found_book := found_book + 1; end if;
  end loop;
  return found_book;
end $$;
select pg_temp.expect('six looks in one call', pg_temp.looks(:'talk', 9) = 5);
update public.talks set lookups = 0, finished_at = now() where id = :'talk';
select pg_temp.expect('no look after the call has ended', (select count(*) = 0 from public.claim_book_lookup(:'talk')));
update public.talks set finished_at = null, voice_at = now() - interval '7 minutes' where id = :'talk';
select pg_temp.expect('no look long after the call', (select count(*) = 0 from public.claim_book_lookup(:'talk')));
insert into public.talk_ratings (talk_id, voice, language, bee_words, two_questions, reader_share) values (:'talk', true, 'en', 12, 0, 60);
set role authenticated;
select pg_temp.blocked('a reader sees how a talk was rated', 'select * from public.talk_ratings');
select pg_temp.blocked('a reader removes a rating', 'delete from public.talk_ratings');
delete from public.talks;
select pg_temp.expect('deleting a talk deletes its lines', (select count(*) = 0 from public.talk_lines));
insert into public.talks (book_id, chapter_position, language) select :'private_book', 0, 'en' from generate_series(1, 4);
create temp table claims as select public.claim_voice_call(id) as result from public.talks;
select pg_temp.expect('three voice calls a day, even after deleting talks',
  (select count(*) filter (where result = 'ok') = 2 and count(*) filter (where result = 'reader_limit') = 2 from claims));

-- Cards: kept only by their reader, linked only to their own, and safe when the book goes.
select id as card_talk from public.talks order by id limit 1 \gset
select id as other_talk from public.talks order by id offset 1 limit 1 \gset
select set_config('test.card_talk', :'card_talk', false), set_config('test.other_talk', :'other_talk', false);
insert into public.card_drafts (talk_id, content) values (:'card_talk', '{"name":"secret draft"}');
select public.keep_card(:'card_talk', '{"name":" First ","idea":"An idea"}', 1) as first_card \gset
select set_config('test.first_card', :'first_card', false);
select pg_temp.expect('a card copies its passage from the book',
  (select name = 'First' and source_quote = 'Second' and book_title = 'Private book' and my_example = '' from public.cards));
select pg_temp.expect('keeping a card clears its draft', (select count(*) = 0 from public.card_drafts));
select pg_temp.expect('keeping a card settles its talk', (select card_settled_at is not null from public.talks where id = :'card_talk'));
select pg_temp.blocked('a second card from one talk', format('select public.keep_card(%L, ''{"name":"x","idea":"y"}'')', current_setting('test.card_talk')));
select pg_temp.blocked('a card without an idea', format('select public.keep_card(%L, ''{"name":"x"}'')', current_setting('test.other_talk')));
select public.keep_card(:'other_talk', '{"name":"Second","idea":"Another"}', 99, jsonb_build_array(jsonb_build_object('id', :'first_card', 'reason', 'Alike'))) as second_card \gset
select pg_temp.expect('a passage that does not exist is left out', (select source_paragraph is null and source_quote = '' from public.cards where id = :'second_card'));
select pg_temp.expect('cards link', (select linked_id = :'first_card' from public.card_links));
select pg_temp.blocked('changing where a card came from', $$update public.cards set book_title = 'x'$$);

select set_config('request.jwt.claim.sub', :bala, false);
insert into public.talks (book_id, chapter_position, language) values ('10000000-0000-0000-0000-000000000000', 0, 'en') returning id as bala_talk \gset
select set_config('test.bala_talk', :'bala_talk', false);
select pg_temp.expect('another reader sees no cards, links or drafts',
  (select count(*) = 0 from public.cards) and (select count(*) = 0 from public.card_links) and (select count(*) = 0 from public.card_drafts));
update public.talks set card_settled_at = null;
select pg_temp.expect('settling only reaches the reader''s own talks', (select count(*) = 1 from public.talks));
select pg_temp.blocked('keeping a card from someone else''s talk', format('select public.keep_card(%L, ''{"name":"x","idea":"y"}'')', current_setting('test.card_talk')));
select pg_temp.blocked('linking to someone else''s card', format('select public.keep_card(%L, ''{"name":"x","idea":"y"}'', null, ''[{"id":"%s"}]'')', current_setting('test.bala_talk'), current_setting('test.first_card')));
select pg_temp.expect('a refused link leaves no card behind', (select count(*) = 0 from public.cards));
update public.cards set name = 'hacked';
delete from public.cards;
delete from public.talks;

select set_config('request.jwt.claim.sub', :asha, false);
select pg_temp.expect('the cards survived', (select count(*) = 2 and bool_and(name <> 'hacked') from public.cards));
begin;
delete from public.books where title = 'Private book';
select pg_temp.expect('cards stay when their book is removed', (select count(*) = 2 and bool_and(book_id is null and talk_id is null) from public.cards));
rollback;

-- Pages: limited for each reader and for everyone, and a job belongs to whoever started it.
select set_config('request.jwt.claim.sub', :asha, false);
select pg_temp.expect('a reader starts with 40 pages', public.pages_left() = 40);
select public.claim_pages(10) as page_job \gset
select set_config('test.page_job', :'page_job', false);
select pg_temp.expect('pages are counted', public.pages_left() = 30);
update public.page_jobs set sarvam_job = 'job-1' where id = :'page_job';
update public.page_jobs set sarvam_job = 'job-2';
select pg_temp.expect('a job is named once', (select sarvam_job = 'job-1' from public.page_jobs));
select pg_temp.blocked('changing the page count', 'update public.page_jobs set pages = 1');
select pg_temp.blocked('deleting a page job', 'delete from public.page_jobs');
select pg_temp.blocked('making a page job by hand', $$insert into public.page_jobs (user_id, day, pages) values (auth.uid(), current_date, 1)$$);
select pg_temp.blocked('eleven pages at once', 'select public.claim_pages(11)');
select pg_temp.blocked('reading the limits', 'select * from private.daily_limits');
select public.claim_pages(10), public.claim_pages(10), public.claim_pages(5);
select pg_temp.expect('too few pages left', public.claim_pages(6) is null and public.claim_pages(5) is not null and public.claim_pages(1) is null);
select set_config('request.jwt.claim.sub', :bala, false);
select pg_temp.expect('another reader sees no page jobs, and has their own pages', (select count(*) = 0 from public.page_jobs) and public.pages_left() = 40);
select public.claim_pages(1) as bala_job \gset
select pg_temp.blocked('naming someone else''s Sarvam job as your own', $$update public.page_jobs set sarvam_job = 'job-1'$$);

-- Pages added later go at the end of the reader's own book.
delete from public.books where owner_id = :bala;
select public.create_book('{"title":"Photos","language":"en","format":"photo","wordCount":1}', '[{"title":"One","paragraphs":["Hello"]}]') as photos \gset
select pg_temp.expect('new chapters go last', public.add_chapters(:'photos', '[{"title":"Two","paragraphs":["Two more words here","And three"],"styles":{"0":"heading"}}]') = 1);
select pg_temp.expect('the book knows its new size', (select chapter_count = 2 and word_count = 7 from public.books where id = :'photos'));
select pg_temp.blocked('adding to a ready book', $$select public.add_chapters('10000000-0000-0000-0000-000000000000', '[{"title":"x","paragraphs":["x"]}]')$$);
select set_config('test.photos', :'photos', false);
select set_config('request.jwt.claim.sub', :asha, false);
select pg_temp.blocked('adding to someone else''s book', format('select public.add_chapters(%L, ''[{"title":"x","paragraphs":["x"]}]'')', current_setting('test.photos')));

-- Podcasts: counted, checked, voiced a few times at most, and heard only by their reader.
\set script '\'[{"host":"bee","text":"Hello"},{"host":"friend","text":"Hi"}]\''
select pg_temp.expect('a reader starts with 2 episodes', public.podcasts_left() = 2);
select public.create_podcast(:'book_id', 0, 'en', :script) as episode \gset
select pg_temp.expect('making the same episode again is free', public.create_podcast(:'book_id', 0, 'en', :script) = :'episode' and public.podcasts_left() = 1);
select pg_temp.blocked('an episode past the reader''s chapter', format('select public.create_podcast(%L, 1, ''en'', ''[{"host":"bee","text":"x"},{"host":"bee","text":"x"}]'')', current_setting('test.book')));
select pg_temp.blocked('an episode with an unknown host', format('select public.create_podcast(%L, 0, ''ta'', ''[{"host":"x","text":"x"},{"host":"bee","text":"x"}]'')', current_setting('test.book')));
select pg_temp.blocked('a very long episode', format('select public.create_podcast(%L, 0, ''ta'', (select jsonb_agg(jsonb_build_object(''host'', ''bee'', ''text'', repeat(''x'', 590))) from generate_series(1, 9)))', current_setting('test.book')));
select pg_temp.expect('a second episode works', public.create_podcast(:'book_id', 0, 'ta', :script) is not null);
select pg_temp.expect('then none are left', public.podcasts_left() = 0);
select set_config('test.episode', :'episode', false);
select pg_temp.expect('a turn can be voiced three times', public.claim_podcast_turn(:'episode', 1) and public.claim_podcast_turn(:'episode', 1) and public.claim_podcast_turn(:'episode', 1));
select pg_temp.expect('but not four, and not a turn that isn''t there', not public.claim_podcast_turn(:'episode', 1) and not public.claim_podcast_turn(:'episode', 2));
insert into storage.objects (bucket_id, name) values ('podcasts', :asha || '/' || :'episode' || '/0.mp3');
select pg_temp.blocked('saving a file that isn''t a turn', format('insert into storage.objects (bucket_id, name) values (''podcasts'', %L)', auth.uid() || '/other/0.mp3'));
select pg_temp.blocked('changing a script', $$update public.podcasts set lines = '[]'$$);
select pg_temp.blocked('deleting an episode to get another', 'delete from public.podcasts');
select set_config('request.jwt.claim.sub', :bala, false);
select pg_temp.expect('another reader finds no episodes or audio', (select count(*) = 0 from public.podcasts) and (select count(*) = 0 from storage.objects));
select pg_temp.expect('another reader can''t voice it', not public.claim_podcast_turn(:'episode', 0));
select pg_temp.blocked('saving audio in someone else''s folder', format('insert into storage.objects (bucket_id, name) values (''podcasts'', ''00000000-0000-0000-0000-00000000000a/%s/1.mp3'')', current_setting('test.episode')));
select pg_temp.blocked('an episode for a book they don''t have', format('select public.create_podcast(%L, 0, ''en'', ''[{"host":"bee","text":"x"},{"host":"bee","text":"x"}]'')', current_setting('test.book')));
reset role; update public.podcasts set user_id = null where id = :'episode'; set role authenticated;
select pg_temp.expect('a shared episode and its audio reach everyone, and only that one', (select array_agg(id::text) = array[current_setting('test.episode')] from public.podcasts) and (select count(*) = 1 from storage.objects));
select pg_temp.expect('nobody pays to voice a shared episode again', not public.claim_podcast_turn(:'episode', 0));
select pg_temp.blocked('sharing notes with everyone', format('insert into public.chapter_guides (user_id, book_id, chapter_position, language, level, question, notes) values (null, %L, 0, ''en'', ''beginner'', ''q'', ''n'')', current_setting('test.book')));
select pg_temp.blocked('making a ready book', $$insert into public.books (owner_id, title, format) values (null, 'x', 'txt')$$);
reset role; update public.podcasts set user_id = folder where id = :'episode'; set role authenticated;
delete from storage.objects;
select set_config('request.jwt.claim.sub', :asha, false);
select pg_temp.expect('the audio survived', (select count(*) = 1 from storage.objects));

-- Read aloud: started only for chapters the reader reached, paid for by length, and heard only by its reader.
insert into public.narrations (book_id, chapter_position, version, clips) values (:'book_id', 0, '0123456789abcdef', 12) returning id as narration \gset
select set_config('test.narration', :'narration', false);
select pg_temp.blocked('reading aloud past the reader''s chapter', format('insert into public.narrations (book_id, chapter_position, version, clips) values (%L, 1, ''0123456789abcdef'', 2)', current_setting('test.book')));
select pg_temp.blocked('sharing a narration', format('insert into public.narrations (user_id, book_id, chapter_position, version, clips) values (null, %L, 0, ''0123456789abcdee'', 2)', current_setting('test.book')));
select pg_temp.blocked('choosing where narration audio lives', format('insert into public.narrations (folder, book_id, chapter_position, version, clips) values (gen_random_uuid(), %L, 0, ''0123456789abcdee'', 2)', current_setting('test.book')));
select pg_temp.blocked('changing a narration', 'update public.narrations set clips = 900');
reset role; insert into public.narration_words (narration_id, clip, places) values (:'narration', 0, '[[0,0,3]]'); set role authenticated;
select pg_temp.expect('a reader sees when each word is said', (select count(*) = 1 from public.narration_words));
select pg_temp.blocked('writing word times', format('insert into public.narration_words (narration_id, clip, places) values (%L, 1, ''[]'')', :'narration'));
select pg_temp.blocked('changing word times', 'update public.narration_words set places = ''[]''');
select pg_temp.expect('three tries at a clip are paid for once', public.claim_narration(:'narration', 0, 2000) = 'ok' and public.claim_narration(:'narration', 0, 2000) = 'ok' and public.claim_narration(:'narration', 0, 2000) = 'ok' and public.claim_narration(:'narration', 0, 2000) = 'no');
reset role; select pg_temp.expect('only the first try counts', (select used = 2000 from private.usage where name = 'narration' and user_id = :asha)); set role authenticated;
select pg_temp.expect('clips that don''t fit are refused', public.claim_narration(:'narration', 12, 10) = 'no' and public.claim_narration(:'narration', 1, 0) = 'no' and public.claim_narration(:'narration', 1, 2501) = 'no' and public.claim_narration(:'narration', 1, null) is distinct from 'ok');
select pg_temp.expect('the daily limit holds, and a short clip still fits', public.claim_narration(:'narration', 1, 2500) = 'ok' and public.claim_narration(:'narration', 2, 2500) = 'ok' and public.claim_narration(:'narration', 3, 2500) = 'limit' and public.claim_narration(:'narration', 4, 2000) = 'ok' and public.claim_narration(:'narration', 5, 1) = 'limit');
select pg_temp.blocked('spending a limit directly', $$select private.spend('narration', 1)$$);
insert into storage.objects (bucket_id, name) values ('narrations', :asha || '/' || :'narration' || '/0.mp3');
select pg_temp.blocked('saving a file that isn''t a clip', format('insert into storage.objects (bucket_id, name) values (''narrations'', %L)', auth.uid() || '/other/0.mp3'));
select set_config('request.jwt.claim.sub', :bala, false);
select pg_temp.expect('another reader finds no narration or its audio', (select count(*) = 0 from public.narrations) and (select count(*) = 0 from storage.objects where bucket_id = 'narrations'));
select pg_temp.expect('nor its word times', (select count(*) = 0 from public.narration_words));
select pg_temp.expect('another reader can''t voice it', public.claim_narration(:'narration', 6, 10) = 'no');
select pg_temp.blocked('saving a clip in someone else''s folder', format('insert into storage.objects (bucket_id, name) values (''narrations'', ''00000000-0000-0000-0000-00000000000a/%s/1.mp3'')', current_setting('test.narration')));
select pg_temp.blocked('reading aloud a book they don''t have', format('insert into public.narrations (book_id, chapter_position, version, clips) values (%L, 0, ''0123456789abcdef'', 2)', current_setting('test.book')));
reset role; update public.narrations set user_id = null where id = :'narration'; set role authenticated;
select pg_temp.expect('a narration the team shares reaches everyone', (select count(*) = 1 from public.narrations) and (select count(*) = 1 from storage.objects where bucket_id = 'narrations'));
select pg_temp.expect('and so do its word times', (select count(*) = 1 from public.narration_words));
select pg_temp.expect('nobody pays to voice a shared narration', public.claim_narration(:'narration', 6, 10) = 'no');
delete from storage.objects where bucket_id = 'narrations';
select pg_temp.expect('nor can they remove its audio', (select count(*) = 1 from storage.objects where bucket_id = 'narrations'));
select set_config('request.jwt.claim.sub', :asha, false);

-- Scene colours.
insert into public.chapter_moods (book_id, chapter_position, paragraphs, scenes) values (:'book_id', 0, 3, '[{"from":0,"mood":"calm"}]');
select pg_temp.blocked('moods past the reader''s chapter', format('insert into public.chapter_moods (book_id, chapter_position, paragraphs, scenes) values (%L, 1, 3, ''[]'')', current_setting('test.book')));
select pg_temp.blocked('sharing moods with everyone', format('insert into public.chapter_moods (user_id, book_id, chapter_position, paragraphs, scenes) values (null, %L, 0, 3, ''[]'')', current_setting('test.book')));
select pg_temp.expect('a decision can be claimed', public.claim_decision());
select set_config('request.jwt.claim.sub', :bala, false);
select pg_temp.expect('another reader finds no moods', (select count(*) = 0 from public.chapter_moods));
select pg_temp.blocked('moods for a book they don''t have', format('insert into public.chapter_moods (book_id, chapter_position, paragraphs, scenes) values (%L, 0, 3, ''[]'')', current_setting('test.book')));
select set_config('request.jwt.claim.sub', :asha, false);
reset role; update private.daily_limits set per_reader = 1 where name = 'decisions'; set role authenticated;
select pg_temp.expect('decisions stop at the daily limit', not public.claim_decision());
reset role; update private.daily_limits set per_reader = 40 where name = 'decisions'; set role authenticated;

-- Search by meaning.
\set zeros `printf '[1%s]' "$(printf ',0%.0s' $(seq 255))"`
\set ones `printf '[0,1%s]' "$(printf ',0%.0s' $(seq 254))"`
select set_config('test.vector', :'zeros', false) \g /dev/null
select pg_temp.expect('a book never opened isn''t read', (select count(*) = 0 from public.meaning_gaps(:'book_id', 50)));
update public.library_entries set last_opened_at = now() where book_id = :'book_id';
select pg_temp.expect('a chapter waits to be read', (select count(*) >= 1 from public.meaning_gaps(:'book_id', 50)));
insert into public.chapter_meanings (book_id, chapter_position, paragraphs, starts, meanings)
  select :'book_id', 0, cardinality(c.paragraphs), array[0], array[:'zeros'::extensions.vector] from public.chapters c where c.book_id = :'book_id' and c.position = 0;
select pg_temp.expect('a chapter that was read no longer waits', not exists (select 1 from public.meaning_gaps(:'book_id', 50) where chapter_position = 0));
select pg_temp.expect('a passage is found by its meaning', (select count(*) = 1 and bool_and(distance < 0.01 and content <> '') from public.search_books(:'zeros', null, 5)));
select pg_temp.blocked('meanings past the reader''s chapter', format('insert into public.chapter_meanings (book_id, chapter_position, paragraphs, starts, meanings) values (%L, 1, 1, array[0], array[%L::extensions.vector])', current_setting('test.book'), current_setting('test.vector')));
select pg_temp.blocked('sharing meanings with everyone', format('insert into public.chapter_meanings (user_id, book_id, chapter_position, paragraphs, starts, meanings) values (null, %L, 0, 1, array[0], array[%L::extensions.vector])', current_setting('test.book'), current_setting('test.vector')));
insert into public.annotations (book_id, kind, chapter_position, paragraph, quote, note) values (:'book_id', 'note', 0, 0, 'a quote', 'my own thought') returning id as meaning_note \gset
select set_config('test.meaning_note', :'meaning_note', false) \g /dev/null
select pg_temp.expect('a new note waits to be read', exists (select 1 from public.saved_gaps(50) where id = :'meaning_note'));
insert into public.saved_meanings (annotation_id, meaning) values (:'meaning_note', :'ones');
select pg_temp.expect('a note is found by its meaning', (select count(*) = 1 from public.search_saved(:'ones', :'book_id', 5) where id = :'meaning_note'));
select set_config('request.jwt.claim.sub', :bala, false);
select pg_temp.expect('another reader finds none of it', (select count(*) from public.search_books(:'zeros', null, 5)) + (select count(*) from public.search_saved(:'ones', null, 5)) + (select count(*) from public.meaning_gaps(:'book_id', 50)) = 0);
select pg_temp.blocked('meaning for someone else''s note', format('insert into public.saved_meanings (annotation_id, meaning) values (%L, %L)', current_setting('test.meaning_note'), current_setting('test.vector')));
select set_config('request.jwt.claim.sub', :asha, false);
delete from public.annotations where id = :'meaning_note';
select pg_temp.expect('a deleted note is forgotten', (select count(*) = 0 from public.saved_meanings));

-- Side by side.
insert into public.side_texts (book_id, chapter_position, paragraph, side, version, content) values (:'book_id', 0, 0, 'ta', '0123456789abcdef', 'x');
select pg_temp.blocked('a side text past the reader''s chapter', format('insert into public.side_texts (book_id, chapter_position, paragraph, side, version, content) values (%L, 1, 0, ''ta'', ''0123456789abcdef'', ''x'')', current_setting('test.book')));
select pg_temp.blocked('sharing side texts with everyone', format('insert into public.side_texts (user_id, book_id, chapter_position, paragraph, side, version, content) values (null, %L, 0, 1, ''ta'', ''0123456789abcdef'', ''x'')', current_setting('test.book')));
select pg_temp.expect('side by side counts characters, up to the daily limit', public.claim_side(4000) and not public.claim_side(1001) and public.claim_side(1000));
select set_config('request.jwt.claim.sub', :bala, false);
select pg_temp.expect('another reader finds no side texts, and has their own limit', (select count(*) = 0 from public.side_texts) and public.claim_side(10));
select set_config('request.jwt.claim.sub', :asha, false);

-- Explain it back.
\set ideas '[{"idea":"x","mark":"clear","paragraph":0}]'
select pg_temp.expect('explaining a chapter earns XP once', public.save_explanation(:'book_id', 0, 'en', repeat('My own words. ', 3), :'ideas', 'Well done.') = 15 and public.save_explanation(:'book_id', 0, 'en', repeat('Better words. ', 3), :'ideas', null) = 0);
select pg_temp.expect('only the latest go is kept', (select count(*) = 1 and bool_and(said like 'Better%') from public.explanations));
select pg_temp.blocked('explaining a chapter not reached', format('select public.save_explanation(%L, 1, ''en'', repeat(''words '', 9), ''[]'', '''')', current_setting('test.book')));
select pg_temp.blocked('saving an explanation directly', format('insert into public.explanations (user_id, book_id, chapter_position, language, said, ideas) values (auth.uid(), %L, 0, ''en'', repeat(''words '', 9), ''[]'')', current_setting('test.book')));
select set_config('request.jwt.claim.sub', :bala, false);
select pg_temp.expect('another reader sees no explanation', (select count(*) = 0 from public.explanations));
select pg_temp.blocked('explaining a book they don''t have', format('select public.save_explanation(%L, 0, ''en'', repeat(''words '', 9), ''[]'', '''')', current_setting('test.book')));
select set_config('request.jwt.claim.sub', :asha, false);

-- Avatars and favourite genres.
update public.profiles set avatar = '{"eyes": "happy"}', favourite_genres = '{fantasy,poetry-drama}' where id = auth.uid();
select pg_temp.expect('a reader saves their avatar and genres', (select avatar ->> 'eyes' = 'happy' and cardinality(favourite_genres) = 2 from public.profiles where id = auth.uid()));
select pg_temp.blocked('an unknown genre', $$update public.profiles set favourite_genres = '{nonsense}'$$);
select pg_temp.blocked('an avatar that is not a set of choices', $$update public.profiles set avatar = '"text"'$$);
select pg_temp.blocked('an oversized avatar', $$update public.profiles set avatar = jsonb_build_object('eyes', repeat('x', 900))$$);
select set_config('request.jwt.claim.sub', :bala, false);
select pg_temp.expect('another reader does not see them', (select count(*) = 0 from public.profiles where avatar is not null));
select set_config('request.jwt.claim.sub', :asha, false);

-- XP, lives, streaks and quizzes.
\set questions '\'[{"type":"choice","question":"Who?","options":["A","B","C","D"]},{"type":"truth","question":"So?","options":["True","False"]},{"type":"blank","question":"The ____ ran.","options":["dog","cat","cow"]}]\''
\set keys '\'[{"answer":2,"why":"C did.","paragraph":1},{"answer":0,"why":"Yes.","paragraph":0},{"answer":1,"why":"It ran.","paragraph":1}]\''
select set_config('test.xp', public.play_status() ->> 'xp', false);
select pg_temp.expect('a kept card earned XP already', (public.play_status() ->> 'xp')::integer >= 30 and (public.play_status() ->> 'activeToday')::boolean);
select pg_temp.expect('a reader starts the day with 5 lives', (public.play_status() ->> 'lives')::integer = 5);
select public.create_quiz_set(:'book_id', 0, 'en', 1, :questions, :keys) as set1 \gset
select set_config('test.set', :'set1', false);
select public.start_quiz(:'set1') as quiz \gset
select set_config('test.quiz', :'quiz', false);
select pg_temp.expect('opening it again returns to the same quiz', public.start_quiz(:'set1') = :'quiz');
select pg_temp.blocked('reading the answers early', 'select * from private.quiz_keys');
select pg_temp.expect('the questions come without answers', (select questions::text not like '%answer%' from public.quiz_sets where id = :'set1'));
select pg_temp.blocked('a quiz past the reader''s chapter', format('select public.create_quiz_set(%L, 1, ''en'', 1, %L, %L)', current_setting('test.book'), :questions, :keys));
select pg_temp.blocked('a quiz whose answer isn''t an option', format('select public.create_quiz_set(%L, 0, ''en'', 1, %L, replace(%L, ''"answer":2'', ''"answer":7'')::jsonb)', current_setting('test.book'), :questions, :keys));
select public.answer_quiz(:'quiz', 0, 2) as first \gset
select pg_temp.expect('a right answer earns 10 XP and keeps every life', (:'first'::jsonb ->> 'correct')::boolean and (:'first'::jsonb ->> 'xp')::integer = 10 and (:'first'::jsonb ->> 'lives')::integer = 5);
select pg_temp.expect('answering again changes nothing', (public.answer_quiz(:'quiz', 0, 1) ->> 'choice')::integer = 2 and (public.play_status() ->> 'xp')::integer = current_setting('test.xp')::integer + 10);
select pg_temp.expect('a wrong answer costs one life and shows why', (select (r ->> 'lives')::integer = 4 and not (r ->> 'correct')::boolean and r ->> 'why' = 'Yes.' from (select public.answer_quiz(:'quiz', 1, 1) as r) x));
select pg_temp.blocked('an option that isn''t there', format('select public.answer_quiz(%L, 2, 3)', :'quiz'));
select pg_temp.blocked('a question that isn''t there', format('select public.answer_quiz(%L, 3, 0)', :'quiz'));
select pg_temp.expect('the last answer finishes the quiz', (select (r ->> 'finished')::boolean and (r ->> 'xp')::integer = 30 from (select public.answer_quiz(:'quiz', 2, 1) as r) x));
select pg_temp.expect('the score is kept', (select score = 2 from public.quizzes where id = :'quiz'));
select pg_temp.blocked('changing a score', 'update public.quizzes set score = 5');
select pg_temp.blocked('giving yourself XP', $$insert into public.xp_events (user_id, kind, about, amount) values (auth.uid(), 'game', 'x', 100)$$);
select pg_temp.blocked('giving yourself lives', 'update public.reader_days set lives = 5');
select pg_temp.blocked('calling the XP rule directly', $$select private.award(auth.uid(), 'game', 'x', 100, true)$$);
select pg_temp.expect('a third set is the last', public.create_quiz_set(:'book_id', 0, 'en', 2, :questions, :keys) is not null and public.create_quiz_set(:'book_id', 0, 'en', 2, :questions, :keys) is not null and public.create_quiz_set(:'book_id', 0, 'en', 2, :questions, :keys) is null);
select public.start_quiz(id) as quiz2 from public.quiz_sets where id <> :'set1' limit 1 \gset
reset role; update public.reader_days set lives = 1, xp = 295 where user_id = :asha; set role authenticated;
select pg_temp.expect('XP stops at 300 a day', (public.answer_quiz(:'quiz2', 0, 2) ->> 'xp')::integer = 5);
select pg_temp.expect('the last life goes', (public.answer_quiz(:'quiz2', 1, 1) ->> 'lives')::integer = 0);
select pg_temp.expect('then the quiz waits', public.answer_quiz(:'quiz2', 2, 1) ->> 'status' = 'no_lives' and (select count(*) = 2 from public.quiz_answers where quiz_id = :'quiz2'));
select public.keep_reading();
reset role; update public.reader_days set read_at = now() - interval '60 seconds', seconds = 250, active = false where user_id = :asha; set role authenticated;
select public.keep_reading();
select pg_temp.expect('reading still counts with no lives, and five minutes make the day', (public.play_status() ->> 'secondsToday')::integer between 309 and 312 and (public.play_status() ->> 'activeToday')::boolean);
reset role; update public.reader_days set read_at = now() - interval '10 minutes' where user_id = :asha; set role authenticated;
select public.keep_reading();
select pg_temp.expect('time away isn''t counted', (public.play_status() ->> 'secondsToday')::integer < 313);
reset role;
insert into public.reader_days (user_id, day, active) select :asha, private.today() - n, true from unnest(array[1,2,4,5,6]) n;
select pg_temp.expect('one missed day keeps the streak', private.streak(:asha, private.today()) = 6);
select pg_temp.expect('an unfinished today does not break it', private.streak(:asha, private.today() + 1) = 6);
select pg_temp.expect('two missed days in a row do', private.streak(:asha, private.today() + 3) = 0);
insert into public.reader_days (user_id, day, active) values (:asha, private.today() - 8, true);
select pg_temp.expect('a second missed day in one week ends it', private.streak(:asha, private.today()) = 6);
set role authenticated;
select set_config('request.jwt.claim.sub', :bala, false);
select pg_temp.expect('another reader sees no days, XP, questions, quizzes or answers', (select count(*) from public.reader_days) + (select count(*) from public.xp_events)
  + (select count(*) from public.quiz_sets) + (select count(*) from public.quizzes) + (select count(*) from public.quiz_answers) = 0);
select pg_temp.blocked('opening someone else''s questions', format('select public.start_quiz(%L)', current_setting('test.set')));
select pg_temp.blocked('answering someone else''s quiz', format('select public.answer_quiz(%L, 0, 0)', current_setting('test.quiz')));
select set_config('request.jwt.claim.sub', :asha, false);

-- Games: checked here, and each win gives back one life.
insert into public.chapter_words (book_id, chapter_position, language, words) values (:'book_id', 0, 'en', '[1,2,3,4]');
select pg_temp.blocked('words past the reader''s chapter', format('insert into public.chapter_words (book_id, chapter_position, language, words) values (%L, 1, ''en'', ''[1,2,3,4]'')', current_setting('test.book')));
select pg_temp.blocked('shared words from a reader', format('insert into public.chapter_words (owner_id, book_id, chapter_position, language, words) values (null, %L, 0, ''ta'', ''[1,2,3,4]'')', current_setting('test.book')));
reset role; delete from public.reader_days where user_id = :asha; insert into public.reader_days (user_id, day, lives) values (:asha, private.today(), 0); set role authenticated;
select public.create_game('ladder', '{"start":"cold","target":"warm","best":4}') as ladder \gset
select set_config('test.ladder', :'ladder', false);
select pg_temp.blocked('a step that changes two letters', format('select public.finish_ladder(%L, ''{cold,corm,warm}'')', :'ladder'));
select pg_temp.blocked('a step that isn''t a word', format('select public.finish_ladder(%L, ''{cold,cald,card,ward,warm}'')', :'ladder'));
select pg_temp.blocked('a ladder that starts elsewhere', format('select public.finish_ladder(%L, ''{word,ward,warm}'')', :'ladder'));
select pg_temp.expect('a real ladder wins a life and 15 XP', public.finish_ladder(:'ladder', '{cold,cord,card,ward,warm}') @> '{"won":true,"xp":15,"life":true,"lives":1}');
select pg_temp.blocked('winning the same game twice', format('select public.finish_ladder(%L, ''{cold,cord,card,ward,warm}'')', :'ladder'));
select public.create_game('guess', '{"items":[]}', '["அலை","tide"]', :'book_id', 0, 'en') as guess \gset
select pg_temp.expect('a wrong guess counts and hides the word', public.guess_word(:'guess', 0, 'x') = '{"hit":false,"misses":1,"done":false}');
select pg_temp.expect('a right guess is marked', public.guess_word(:'guess', 0, 'அலை') @> '{"hit":true,"done":true,"word":"அலை"}');
select pg_temp.blocked('guessing it again', format('select public.guess_word(%L, 0, ''அலை'')', :'guess'));
select public.guess_word(:'guess', 1, 'a'), public.guess_word(:'guess', 1, 'b') \g /dev/null
select pg_temp.expect('three misses show the word, and one in two loses', public.guess_word(:'guess', 1, 'c') @> '{"done":true,"word":"tide","end":{"won":false,"xp":0,"life":false,"lives":1}}');
select pg_temp.blocked('reading a game''s answers', 'select * from private.game_keys');
select public.create_game('match', '{"cards":[1,2,3,4]}', null) as match \gset
select pg_temp.blocked('finishing a game at once', format('select public.finish_match(%L, 2)', :'match'));
reset role; update public.games set created_at = now() - interval '1 minute' where id = :'match'; set role authenticated;
select pg_temp.blocked('finishing with too few moves', format('select public.finish_match(%L, 1)', :'match'));
select pg_temp.expect('a finished match wins', public.finish_match(:'match', 3) @> '{"won":true,"lives":2}');
select pg_temp.expect('three lives a day come from games, and four wins earn XP', (
  select array_agg(r ->> 'life' || (r ->> 'xp') order by n) = array['true15','false15','false0'] from (
    select n, public.finish_ladder(public.create_game('ladder', '{"start":"cold","target":"cord"}'), '{cold,cord}') as r from generate_series(1, 3) n) x));
select pg_temp.blocked('a word game past the reader''s chapter', format('select public.create_game(''guess'', ''{}'', ''[]'', %L, 1, ''en'')', current_setting('test.book')));
select public.create_game('number', '{"max":100,"tries":3}', '{"number":42,"clues":["a clue","another"]}') as num \gset
select pg_temp.expect('a number game says higher or lower', public.guess_number(:'num', 10) = '{"say":"higher"}');
select pg_temp.blocked('the same number twice', format('select public.guess_number(%L, 10)', :'num'));
select pg_temp.blocked('a number outside the range', format('select public.guess_number(%L, 101)', :'num'));
select pg_temp.expect('the first clue comes after two misses', public.guess_number(:'num', 90) = '{"say":"lower","clue":"a clue"}');
select pg_temp.expect('the last miss shows the number and wins nothing', public.guess_number(:'num', 41) @> '{"answer":42,"end":{"won":false,"xp":0,"life":false}}');
select pg_temp.blocked('playing on after the end', format('select public.guess_number(%L, 42)', :'num'));
select public.create_game('equation', '{"size":7,"tries":6}', '["12+5=17","5+12=17"]') as eq \gset
select pg_temp.expect('marks count each number once', public.guess_equation(:'eq', '11+6=17') = '{"marks":"rnrnrrr"}' and public.guess_equation(:'eq', '21-4=17') = '{"marks":"mmnnrrr"}');
select pg_temp.blocked('an equation of the wrong length', format('select public.guess_equation(%L, ''1+1=2'')', :'eq'));
select pg_temp.expect('either order wins', public.guess_equation(:'eq', '5+12=17') @> '{"marks":"rrrrrrr","end":{"won":true}}');
select public.create_game('builder', '{"letters":["a","r","t"],"need":2}', '["art","rat","tar"]') as bld \gset
select pg_temp.expect('only listed words count, and once', public.build_word(:'bld', 'rta') = '{"say":"no"}' and public.build_word(:'bld', 'rat') = '{"say":"yes"}');
select pg_temp.expect('a word can''t count twice', public.build_word(:'bld', 'rat') = '{"say":"again"}');
select pg_temp.expect('enough words win, and show what else there was', public.build_word(:'bld', 'tar') @> '{"say":"yes","missed":["art"],"end":{"won":true}}');
select public.create_game('builder', '{"letters":["a","r","t"],"need":2}', '["art","rat","tar"]') as bld \gset
select pg_temp.expect('stopping early doesn''t win', public.build_word(:'bld') @> '{"say":"stop","end":{"won":false,"xp":0}}');
select public.create_game('honey', '{"win":2,"lose":2,"fall":1000,"drops":[{"leaf":false,"x":50,"at":0},{"leaf":true,"x":20,"at":500},{"leaf":false,"x":70,"at":1000}]}') as hny \gset
select pg_temp.blocked('a honey log with a drop that doesn''t exist', format('select public.finish_honey(%L, ''{0,3}'')', :'hny'));
select pg_temp.blocked('a honey log that counts a drop twice', format('select public.finish_honey(%L, ''{0,0}'')', :'hny'));
select pg_temp.blocked('finishing honey before the drops land', format('select public.finish_honey(%L, ''{0,2}'')', :'hny'));
reset role; update public.games set created_at = now() - interval '1 minute' where id = :'hny'; set role authenticated;
select public.create_game('honey', '{"win":2,"lose":2,"fall":1000,"drops":[{"leaf":false,"x":50,"at":0},{"leaf":true,"x":20,"at":500},{"leaf":false,"x":70,"at":1000}]}') as hny \gset
reset role; update public.games set created_at = now() - interval '1 minute' where id = :'hny'; set role authenticated;
select pg_temp.expect('catching enough honey wins', public.finish_honey(:'hny', '{0,2}') @> '{"won":true}');
select pg_temp.blocked('finishing honey twice', format('select public.finish_honey(%L, ''{0,2}'')', :'hny'));
select public.create_game('honey', '{"win":2,"lose":2,"fall":1000,"drops":[{"leaf":false,"x":50,"at":0},{"leaf":true,"x":20,"at":500},{"leaf":false,"x":70,"at":1000}]}') as hny \gset
reset role; update public.games set created_at = now() - interval '1 minute' where id = :'hny'; set role authenticated;
select pg_temp.expect('missing honey and catching a leaf loses', public.finish_honey(:'hny', '{1}') @> '{"won":false,"xp":0}');
select public.create_game('reflex', '{"win":2,"step":1000,"rounds":[{"cell":0,"bee":true},{"cell":4,"bee":false},{"cell":2,"bee":true},{"cell":7,"bee":true}]}') as rfx \gset
select pg_temp.blocked('a reflex log that taps a round that doesn''t exist', format('select public.finish_reflex(%L, ''{4}'')', :'rfx'));
select pg_temp.blocked('finishing reflex before the rounds have shown', format('select public.finish_reflex(%L, ''{0,2}'')', :'rfx'));
reset role; update public.games set created_at = now() - interval '1 minute' where id = :'rfx'; set role authenticated;
select pg_temp.expect('tapping two bees wins', public.finish_reflex(:'rfx', '{0,2}') @> '{"won":true}');
select pg_temp.blocked('finishing reflex twice', format('select public.finish_reflex(%L, ''{0,2}'')', :'rfx'));
select public.create_game('reflex', '{"win":2,"step":1000,"rounds":[{"cell":0,"bee":true},{"cell":4,"bee":false},{"cell":2,"bee":true},{"cell":7,"bee":true}]}') as rfx \gset
reset role; update public.games set created_at = now() - interval '1 minute' where id = :'rfx'; set role authenticated;
select pg_temp.expect('tapping a bug loses', public.finish_reflex(:'rfx', '{0,1,2}') @> '{"won":false,"xp":0}');
select pg_temp.expect('the answers can''t be read', not exists (select 1 from public.games g where g.puzzle::text like '%42%' or g.puzzle::text like '%rat%'));
select count(public.create_game('ladder', '{}')) from generate_series(1, 40) \g /dev/null
select pg_temp.expect('forty games a day', public.create_game('ladder', '{}') is null);
select set_config('request.jwt.claim.sub', :bala, false);
select pg_temp.expect('another reader sees no games or words', (select count(*) from public.games) + (select count(*) from public.chapter_words) = 0);
select pg_temp.blocked('finishing someone else''s game', format('select public.finish_ladder(%L, ''{cold,cord}'')', current_setting('test.ladder')));
select set_config('request.jwt.claim.sub', :asha, false);

-- Recall.
select id as card from public.cards limit 1 \gset
select set_config('test.card', :'card', false) \g /dev/null
select pg_temp.expect('a kept card comes back the next day', (select step = 1 and due = (now() at time zone 'Asia/Kolkata')::date + 1 from public.reviews where card_id = :'card'));
select public.create_recall(:'card', 'en', 'A meeting runs on because nobody asks why it exists.', '{Right,Wrong}', 0, 'Because.') as recall \gset
select set_config('test.recall', :'recall', false) \g /dev/null
select pg_temp.blocked('reading the answer to a recall', 'select answer from public.recalls');
select pg_temp.blocked('reading which card is right', 'select card_id from public.recalls');
select pg_temp.blocked('marking a recall by hand', 'update public.recalls set correct = true');
with saved as (update public.recalls set reply = 'x', feedback = 'y' where id = :'recall' returning 1) select pg_temp.expect('no reply before answering', (select count(*) = 0 from saved));
select pg_temp.expect('a right answer gives 10 XP, and practising early skips no wait', public.answer_recall(:'recall', 0) @> jsonb_build_object('correct', true, 'xp', 10, 'cardId', :'card', 'due', (now() at time zone 'Asia/Kolkata')::date + 1));
select pg_temp.blocked('answering a recall twice', format('select public.answer_recall(%L, 0)', :'recall'));
with saved as (update public.recalls set reply = 'x', feedback = 'y' where id = :'recall' returning 1) select pg_temp.expect('a reply is saved after answering', (select count(*) = 1 from saved));
select pg_temp.expect('the same card gives no more XP that day', public.answer_recall(public.create_recall(:'card', 'en', 'Another situation.', '{Wrong,Right}', 1), 1) @> '{"correct":true,"xp":0}');
select pg_temp.expect('waits grow to 3, 7 and 21 days, then the card is learnt', array[3, 7, 21, -1] = (select array_agg(pg_temp.next_wait(:'card') order by n) from generate_series(1, 4) n));
select pg_temp.expect('a miss starts again tomorrow', (public.answer_recall(public.create_recall(:'card', 'en', 'One more.', '{Right,Wrong}', 0), 1) ->> 'due')::date = (now() at time zone 'Asia/Kolkata')::date + 1);
select pg_temp.expect('at the first step', (select step = 1 from public.reviews where card_id = :'card'));
select pg_temp.blocked('a recall whose answer isn''t a choice', format('select public.create_recall(%L, ''en'', ''x'', ''{a,b}'', 2)', :'card'));
select pg_temp.blocked('changing when a card comes back', 'update public.reviews set due = null');
reset role; update public.chapter_words set words = (select jsonb_agg(jsonb_build_object('word', 'word' || n, 'meaning', 'm', 'clue', 'c')) from generate_series(1, 4) n); set role authenticated;
select pg_temp.expect('learning a chapter''s words adds each once', public.learn_words(:'book_id', 0, 'en') > 3 and public.learn_words(:'book_id', 0, 'en') = 0);
select pg_temp.blocked('words past the reader''s chapter', format('select public.learn_words(%L, 1, ''en'')', :'book_id'));
select id as word from public.reviews where word is not null limit 1 \gset
select set_config('test.word', :'word', false) \g /dev/null
select pg_temp.expect('a known word returns tomorrow', public.mark_word(:'word', true) = (now() at time zone 'Asia/Kolkata')::date + 1);
select pg_temp.expect('and marking it again changes nothing', public.mark_word(:'word', true) = (now() at time zone 'Asia/Kolkata')::date + 1);
select count(public.claim_speech()) from generate_series(1, 29) \g /dev/null
select pg_temp.expect('thirty recordings a day', public.claim_speech() and not public.claim_speech());
select set_config('request.jwt.claim.sub', :bala, false);
select pg_temp.expect('another reader sees no recall', (select count(*) from public.reviews) + (select count(*) from public.recalls r where r.id = :'recall') = 0);
select pg_temp.blocked('practising someone else''s card', format('select public.create_recall(%L, ''en'', ''x'', ''{a,b}'', 0)', current_setting('test.card')));
select pg_temp.blocked('answering someone else''s recall', format('select public.answer_recall(%L, 0)', current_setting('test.recall')));
select pg_temp.blocked('marking someone else''s word', format('select public.mark_word(%L, true)', current_setting('test.word')));
select set_config('request.jwt.claim.sub', :asha, false);

-- Reading groups. Asha owns one for her uploaded book, and Bala joins.
insert into public.profiles (id, display_name) values (:asha, 'Asha') on conflict (id) do update set display_name = 'Asha';
select furthest_chapter as asha_at from public.library_entries where book_id = :'book_id' \gset
select pg_temp.expect('the group test starts at the first of two or more chapters', :asha_at = 0 and (select chapter_count > 1 from public.books where id = :'book_id'));
select public.create_group('Quiet readers', '', false, :'book_id', (now() at time zone 'Asia/Kolkata')::date + 14) as grp \gset
select set_config('test.group', :'grp', false) \g /dev/null
select invite_code as code from public.groups where id = :'grp' \gset
select set_config('test.code', :'code', false) \g /dev/null
select pg_temp.expect('an uploaded book is never attached to the group', (select book_id is null and title <> '' from public.groups where id = :'grp'));
select public.add_post(:'grp', 0, ' First thought. ') as post \gset
select set_config('test.post', :'post', false) \g /dev/null
select pg_temp.blocked('posting past your chapter', format('select public.add_post(%L, 1, ''x'')', :'grp'));
reset role; update public.cards set book_id = :'book_id', my_example = 'My secret', chapter_position = 0 where id = :'card'; set role authenticated;
select public.add_post(:'grp', 0, 'My card', :'card') as shared \gset
select pg_temp.expect('a shared card leaves the private parts out', (select card ? 'idea' and card::text not like '%secret%' and not card ? 'my_example' from public.group_posts where id = :'shared'));
select public.remove_post(:'shared');
reset role; update public.cards set chapter_position = 1 where id = :'card'; set role authenticated;
select pg_temp.blocked('sharing a card from a later chapter', format('select public.add_post(%L, 0, ''x'', %L)', :'grp', :'card'));
reset role; update public.cards set chapter_position = 0, book_id = null where id = :'card'; set role authenticated;
select pg_temp.blocked('sharing a card from another book', format('select public.add_post(%L, 0, ''x'', %L)', :'grp', :'card'));
select pg_temp.blocked('writing a post by hand', format('insert into public.group_posts (group_id, user_id, chapter_position, body) values (%L, auth.uid(), 1, ''x'')', :'grp'));
select pg_temp.blocked('a group for a book you don''t have', 'select public.create_group(''x'', '''', true, gen_random_uuid(), current_date + 5)');

select set_config('request.jwt.claim.sub', :bala, false);
insert into public.profiles (id, display_name) values (:bala, 'Bala') on conflict (id) do update set display_name = 'Bala';
select pg_temp.expect('a private group is hidden from everyone else', public.group_home(:'grp') is null and public.group_talk(:'grp', 0) is null
  and (select count(*) from public.groups) + (select count(*) from public.group_members) + (select count(*) from public.group_posts) = 0
  and jsonb_array_length(public.groups_list() -> 'open') = 0);
select pg_temp.blocked('joining a private group without its code', format('select public.join_group(%L)', :'grp'));
select pg_temp.blocked('joining with a wrong code', 'select public.join_group(null, ''nope'')');
select pg_temp.expect('the invite shows the group, and never its code or members', (select g ->> 'name' = 'Quiet readers' and not g ? 'inviteCode' and not g ? 'people' from public.group_by_code(:'code') g));
select pg_temp.expect('the code lets you in', public.join_group(null, :'code') = :'grp');
select pg_temp.expect('joining shares no book', (select count(*) = 0 from public.books where id = :'book_id') and (select count(*) = 0 from public.chapters where book_id = :'book_id'));
select pg_temp.expect('without a copy, the discussion stays shut', public.group_talk(:'grp', 0) is null and (select count(*) = 0 from public.group_posts));
select pg_temp.expect('but members see each other and how many posts wait', (select jsonb_array_length(g -> 'people') = 2 and g -> 'posts' = '{"0":1}' and g -> 'reported' = '[]' from public.group_home(:'grp') g));
select pg_temp.blocked('linking a copy you don''t have', format('select public.link_copy(%L, %L)', :'grp', :'book_id'));
select public.create_book('{"title":"Bala''s copy","author":"","format":"txt","language":"en"}', '[{"title":"One","paragraphs":["a"]},{"title":"Two","paragraphs":["b"]},{"title":"Three","paragraphs":["c"]},{"title":"Four","paragraphs":["d"]},{"title":"Five","paragraphs":["e"]},{"title":"Six","paragraphs":["f"]},{"title":"Seven","paragraphs":["g"]},{"title":"Eight","paragraphs":["h"]}]') as copy \gset
select public.link_copy(:'grp', :'copy');
select pg_temp.expect('a copy with more chapters isn''t counted as further along', public.group_talk(:'grp', 0) is null);
update public.library_entries set furthest_chapter = 7 where book_id = :'copy';
select pg_temp.expect('reaching the chapter opens it', (select jsonb_array_length(t) = 1 and t -> 0 ->> 'body' = 'First thought.' and t -> 0 ->> 'name' = 'Asha' from public.group_talk(:'grp', 0) t) and (select count(*) = 1 from public.group_posts));
select public.add_post(:'grp', 1, 'A spoiler!') as spoiler \gset
select set_config('test.spoiler', :'spoiler', false) \g /dev/null
select pg_temp.blocked('removing someone else''s post', format('select public.remove_post(%s)', :'post'));
select pg_temp.blocked('removing the owner', format('select public.remove_member(%L, %L)', :'grp', :asha));
select pg_temp.blocked('following someone who hasn''t allowed it', format('select public.follow_reader(%L, true)', :asha));
select public.report_post(:'post', 'x');
select pg_temp.expect('a reported post disappears for the reader who reported it', jsonb_array_length(public.group_talk(:'grp', 0)) = 0 and (select count(*) = 0 from public.group_posts where id = :'post'));
select pg_temp.blocked('reading the reports', 'select * from private.post_reports');
select pg_temp.blocked('clearing reports as a member', format('select public.clear_reports(%s)', :'post'));

select set_config('request.jwt.claim.sub', :asha, false);
select pg_temp.expect('a later chapter''s post is hidden, even from the owner', public.group_talk(:'grp', 1) is null and (select count(*) = 0 from public.group_posts where id = :'spoiler'));
select pg_temp.blocked('reporting a post you can''t see', format('select public.report_post(%s)', :'spoiler'));
select pg_temp.expect('the owner sees what was reported', (select g -> 'reported' -> 0 ->> 'reports' = '1' from public.group_home(:'grp') g));
update public.profiles set can_be_followed = true where id = auth.uid();
select set_config('request.jwt.claim.sub', :bala, false);
select public.follow_reader(:asha, true);
select pg_temp.expect('following works once it is allowed', (select count(*) = 1 from public.follows));
select set_config('request.jwt.claim.sub', :asha, false);
select pg_temp.expect('nobody sees who others follow', (select count(*) = 0 from public.follows));
reset role;
insert into public.reader_days (user_id, day, xp) values (:asha, private.today(), 10), (:bala, private.today(), 40) on conflict (user_id, day) do update set xp = excluded.xp;
insert into public.reader_days (user_id, day, xp) values (:bala, private.today() - 40, 300) on conflict (user_id, day) do update set xp = 300;
set role authenticated;
select pg_temp.expect('a group ranks its members by this week''s XP, without streaks', (select jsonb_array_length(l) = 2 and l -> 0 ->> 'name' = 'Bala' and l -> 0 ->> 'xp' = '40' and l -> 1 ->> 'rank' = '2' and l -> 0 -> 'streak' = 'null' from public.leaderboard(:'grp') l));
select pg_temp.expect('last month stays out of this month', (select l -> 0 ->> 'xp' from public.leaderboard(:'grp', true) l)::int between 40 and 299);
select pg_temp.expect('following nobody shows only yourself', (select jsonb_array_length(l) = 1 and (l -> 0 ->> 'isMe')::boolean from public.leaderboard() l));
select set_config('request.jwt.claim.sub', :bala, false);
select pg_temp.expect('followers see each other''s XP and streak', (select jsonb_array_length(l) = 2 and l -> 1 -> 'streak' <> 'null' from public.leaderboard() l));
select set_config('request.jwt.claim.sub', :asha, false);
update public.profiles set can_be_followed = false where id = auth.uid();
select set_config('request.jwt.claim.sub', :bala, false);
select pg_temp.expect('turning following off hides you at once', jsonb_array_length(public.leaderboard()) = 1);
select set_config('request.jwt.claim.sub', :asha, false);
select public.remove_member(:'grp', :bala);
select set_config('request.jwt.claim.sub', :bala, false);
select pg_temp.expect('a removed member loses everything', public.group_home(:'grp') is null and public.group_talk(:'grp', 0) is null and (select count(*) from public.group_members) + (select count(*) from public.group_posts) + (select count(*) from public.groups) = 0);
select pg_temp.expect('or its rankings', public.leaderboard(:'grp') is null);
select pg_temp.blocked('coming back with the old link', format('select public.join_group(null, %L)', current_setting('test.code')));
select pg_temp.blocked('posting after being removed', format('select public.add_post(%L, 0, ''x'')', :'grp'));
reset role; select pg_temp.expect('and their posts went too', (select count(*) = 0 from public.group_posts where id = :'spoiler')); set role authenticated;
select set_config('request.jwt.claim.sub', :asha, false);
select public.leave_group(:'grp');
-- Badges: seven days earn both streak badges, and a break afterwards keeps them.
reset role; delete from public.reader_days where user_id = :asha; delete from public.badges where user_id = :asha;
insert into public.reader_days (user_id, day, active) select :asha, private.today() - n, true from generate_series(6, 1, -1) n; set role authenticated;
select pg_temp.expect('six days earn only the first streak badge', (select count(*) = 1 from public.badges where badge like 'streak%'));
reset role; insert into public.reader_days (user_id, day) values (:asha, private.today()); update public.reader_days set active = true where user_id = :asha and day = private.today(); set role authenticated;
select pg_temp.expect('the seventh day earns the second, without opening any page', (select count(*) = 2 from public.badges where badge like 'streak%'));
reset role; delete from public.reader_days where user_id = :asha; set role authenticated;
select pg_temp.expect('losing the streak keeps the badges', public.my_badges() ? 'streak_7');
select pg_temp.blocked('giving yourself a badge', 'insert into public.badges (user_id, badge) values (auth.uid(), ''connector'')');
select set_config('request.jwt.claim.sub', :bala, false);
select pg_temp.expect('badges are private', (select count(*) = 0 from public.badges where user_id = :asha));
select set_config('request.jwt.claim.sub', :asha, false);
select pg_temp.expect('closing a group removes its posts, and keeps the book', (select count(*) = 0 from public.group_posts) and (select count(*) = 1 from public.books where id = :'book_id'));

-- WhatsApp: linked with a one-time code, and answered through the service role only.
reset role;
\set chitra '''00000000-0000-0000-0000-00000000000c'''
\set devi '''00000000-0000-0000-0000-00000000000d'''
insert into auth.users values (:chitra), (:devi);
set role authenticated;
select set_config('request.jwt.claim.sub', :asha, false);
select public.make_whatsapp_code() as code \gset asha_old_
select public.make_whatsapp_code() as code \gset asha_
select pg_temp.expect('a code is eight letters or digits', :'asha_code' ~ '^[0-9A-F]{8}$' and :'asha_code' <> :'asha_old_code');
select pg_temp.blocked('a reader reads the codes', 'select * from private.whatsapp_codes');
select pg_temp.blocked('a reader links a number', format('select public.redeem_whatsapp_code(%L, ''+919800000001'')', :'asha_code'));
select pg_temp.blocked('a reader writes a link', format('insert into public.whatsapp_links (user_id, phone) values (%L, ''+919800000009'')', :asha));
select pg_temp.blocked('a reader marks a message as seen', $$select public.whatsapp_first_time('SM0')$$);
select pg_temp.blocked('a reader spends someone else''s chat', format('select public.whatsapp_chat_allowance(%L)', :bala));
select pg_temp.blocked('a reader spends someone else''s speech', format('select public.whatsapp_speech_allowance(%L)', :bala));
select pg_temp.blocked('a reader spends someone else''s voice replies', format('select public.whatsapp_voice_allowance(%L)', :bala));
select pg_temp.blocked('a reader leaves someone a late answer', format('select public.keep_whatsapp_reply(%L, ''hello'')', :bala));
select pg_temp.blocked('a reader takes someone''s late answer', format('select * from public.take_whatsapp_reply(%L)', :bala));
select pg_temp.blocked('a reader reads late answers', 'select * from private.whatsapp_waiting');
-- Two readers with the same phone, such as a guest who started again.
select set_config('request.jwt.claims', '{"is_anonymous":true}', false);
select pg_temp.expect('a guest makes a code too', public.make_whatsapp_code() is not null);
select public.make_whatsapp_code() as code \gset asha_
select set_config('request.jwt.claims', '', false);
select set_config('request.jwt.claim.sub', :bala, false);
select public.make_whatsapp_code() as code \gset bala_
reset role; set role service_role;
select pg_temp.expect('a wrong code is refused', public.redeem_whatsapp_code('ZZZZZZZZ', '+919800000001') = 'invalid');
select pg_temp.expect('a newer code replaces the older one', public.redeem_whatsapp_code(:'asha_old_code', '+919800000001') = 'invalid');
select pg_temp.expect('the code links the number', public.redeem_whatsapp_code(lower(:'asha_code'), '+919800000001') = 'ok');
select pg_temp.expect('a code works once', public.redeem_whatsapp_code(:'asha_code', '+919800000001') = 'invalid');
select pg_temp.expect('a fresh code moves the number to its reader', public.redeem_whatsapp_code(:'bala_code', '+919800000001') = 'ok');
select pg_temp.expect('and it leaves the old one', (select array_agg(user_id) = array[:bala::uuid] from public.whatsapp_links where phone = '+919800000001'));
insert into public.whatsapp_links (user_id, phone) values (:asha, '+919800000007');
reset role;
select pg_temp.expect('a code is kept only as a hash', (select count(*) = 0 from private.whatsapp_codes where code_hash in (:'asha_code', :'bala_code')));
set role authenticated;
select set_config('request.jwt.claim.sub', :asha, false);
select public.make_whatsapp_code() as code \gset asha_
reset role;
update private.whatsapp_codes set expires_at = now() - interval '1 minute' where user_id = :asha;
set role service_role;
select pg_temp.expect('an expired code is refused', public.redeem_whatsapp_code(:'asha_code', '+919800000003') = 'invalid');
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', :bala, false);
select public.make_whatsapp_code() as code \gset bala_
reset role; set role service_role;
select pg_temp.expect('a new code links again', public.redeem_whatsapp_code(:'bala_code', '+919800000004') = 'ok');
select pg_temp.expect('and replaces the number', (select phone = '+919800000004' from public.whatsapp_links where user_id = :bala) and (select count(*) = 1 from public.whatsapp_links where user_id = :bala));
reset role; set role authenticated;
select pg_temp.expect('a reader sees only their own link', (select count(*) = 1 and bool_and(user_id = :bala) from public.whatsapp_links));
select pg_temp.blocked('a reader changes their link', 'update public.whatsapp_links set phone = ''+919800000005''');
delete from public.whatsapp_links where user_id = :asha;
reset role;
select pg_temp.expect('a reader can''t remove another''s link', (select count(*) = 1 from public.whatsapp_links where user_id = :asha));
set role authenticated;
select set_config('request.jwt.claim.sub', :asha, false);
delete from public.whatsapp_links;
reset role;
select pg_temp.expect('a reader removes their own link', (select count(*) = 0 from public.whatsapp_links where user_id = :asha) and (select count(*) = 1 from public.whatsapp_links where user_id = :bala));

set role service_role;
select pg_temp.expect('a message is answered once', public.whatsapp_first_time('SM1') and not public.whatsapp_first_time('SM1') and public.whatsapp_first_time('SM2'));
reset role;

-- A late answer waits for its own reader, and is handed over once.
set role service_role;
select pg_temp.expect('nothing waits at first', (select state = 'none' from public.take_whatsapp_reply(:chitra)));
select public.keep_whatsapp_reply(:chitra, null);
select pg_temp.expect('it is still being worked on', (select state = 'waiting' and answer is null from public.take_whatsapp_reply(:chitra)));
select public.keep_whatsapp_reply(:chitra, 'Because he was kind.');
select pg_temp.expect('another reader gets nothing', (select state = 'none' from public.take_whatsapp_reply(:devi)));
select pg_temp.expect('the reader gets it once', (select state = 'ready' and answer = 'Because he was kind.' from public.take_whatsapp_reply(:chitra)) and (select state = 'none' from public.take_whatsapp_reply(:chitra)));
select public.keep_whatsapp_reply(:chitra, null);
reset role;
update private.whatsapp_waiting set created_at = now() - interval '5 minutes';
set role service_role;
select pg_temp.expect('work that was lost is not promised', (select state = 'none' from public.take_whatsapp_reply(:chitra)));
reset role;

-- Limits count for each reader and for everyone, and are the same ones the app uses.
update private.daily_limits set per_reader = 2 where name in ('chat', 'speech', 'whatsapp_voice');
set role service_role;
select pg_temp.expect('chat is limited for each reader', public.whatsapp_chat_allowance(:chitra) and public.whatsapp_chat_allowance(:chitra) and not public.whatsapp_chat_allowance(:chitra) and public.whatsapp_chat_allowance(:devi));
select pg_temp.expect('speech is limited for each reader', public.whatsapp_speech_allowance(:chitra) and public.whatsapp_speech_allowance(:chitra) and not public.whatsapp_speech_allowance(:chitra) and public.whatsapp_speech_allowance(:devi));
select pg_temp.expect('voice replies are limited for each reader', public.whatsapp_voice_allowance(:chitra) and public.whatsapp_voice_allowance(:chitra) and not public.whatsapp_voice_allowance(:chitra) and public.whatsapp_voice_allowance(:devi));
reset role;
select pg_temp.expect('they count in the same places as the app', (select uses = 2 from private.ai_usage where user_id = :chitra) and (select clips = 2 from private.speech_usage where user_id = :chitra) and (select used = 2 from private.usage where name = 'whatsapp_voice' and user_id = :chitra));
update private.daily_limits set per_reader = 100, everyone = 1 where name in ('chat', 'speech', 'whatsapp_voice');
set role service_role;
select pg_temp.expect('the shared limits stop everyone', not public.whatsapp_chat_allowance(:devi) and not public.whatsapp_speech_allowance(:devi) and not public.whatsapp_voice_allowance(:devi));
reset role;
update private.daily_limits set per_reader = 60, everyone = 2000 where name = 'chat';
update private.daily_limits set per_reader = 30, everyone = 300 where name = 'speech';
update private.daily_limits set per_reader = 10, everyone = 60 where name = 'whatsapp_voice';

-- Voice replies are private, and only the service role handles them.
insert into storage.objects (bucket_id, name) values ('whatsapp-voice', :asha || '/SM1.mp3');
set role authenticated;
select set_config('request.jwt.claim.sub', :asha, false);
select pg_temp.expect('a reader hears no voice replies directly', (select count(*) = 0 from storage.objects where bucket_id = 'whatsapp-voice'));
select pg_temp.blocked('a reader saves a voice reply', format('insert into storage.objects (bucket_id, name) values (''whatsapp-voice'', ''%s/SM2.mp3'')', current_setting('request.jwt.claim.sub')));
reset role;
select pg_temp.expect('the voice bucket is private', (select not public from storage.buckets where id = 'whatsapp-voice'));

-- A voice you love: added only by our server, seen and heard only by its reader, and never shared.
reset role; set role authenticated;
select set_config('request.jwt.claim.sub', :asha, false);
select pg_temp.expect('a reader may ask to copy a voice', public.claim_voice_copy() = 'ok');
select pg_temp.blocked('a reader sets their own words', format('select public.set_voice_words(%L, ''{a,b,c,d}'')', auth.uid()));
select pg_temp.blocked('a reader takes the words', format('select public.take_voice_words(%L)', auth.uid()));
select pg_temp.blocked('a reader looks in the words table', 'select * from private.voice_words');
select pg_temp.blocked('a reader adds a voice without consent', format('insert into public.reader_voices (user_id, name, sarvam_id) values (%L, ''Amma'', ''svc-x'')', auth.uid()));
reset role; set role service_role;
select public.set_voice_words(:asha, '{mango,river,lamp,window}');
select pg_temp.expect('the words are there once', public.take_voice_words(:asha) = '{mango,river,lamp,window}');
select pg_temp.expect('and only once', public.take_voice_words(:asha) is null);
reset role;
insert into private.voice_words values (:asha, '{a,b,c,d}', now() - interval '1 second');
select pg_temp.expect('old words don''t work', private.take_voice_words(:asha) is null);
insert into public.reader_voices (user_id, name, sarvam_id) values (:asha, 'Amma', 'svc-1') returning id as voice \gset
select set_config('test.voice', :'voice', false);
set role authenticated;
select pg_temp.expect('a reader sees their voice', (select name = 'Amma' from public.reader_voices));
select pg_temp.blocked('a reader sees Sarvam''s id for it', 'select sarvam_id from public.reader_voices');
select pg_temp.blocked('a reader changes it', 'update public.reader_voices set name = ''x''');
select pg_temp.blocked('a reader removes only our half', 'delete from public.reader_voices');
select pg_temp.expect('a second voice is allowed', public.claim_voice_copy() = 'ok');
reset role;
insert into public.reader_voices (user_id, name, sarvam_id) values (:asha, 'Appa', 'svc-2'), (:asha, 'Paati', 'svc-3');
set role authenticated;
select pg_temp.expect('three voices at most', public.claim_voice_copy() = 'have');
insert into public.narrations (book_id, chapter_position, version, clips, voice_id) values (:'book_id', 0, 'aaaaaaaaaaaaaaaa', 2, :'voice') returning id as loved \gset
select set_config('request.jwt.claim.sub', :bala, false);
select pg_temp.expect('another reader sees no voice and no recording of it', (select count(*) = 0 from public.reader_voices) and (select count(*) = 0 from public.narrations where voice_id is not null));
reset role;
insert into public.library_entries (user_id, book_id, furthest_chapter) values (:bala, :'book_id', 0) on conflict do nothing;
set role authenticated;
insert into public.narrations (book_id, chapter_position, version, clips) values (:'book_id', 0, 'cccccccccccccccc', 2);
select pg_temp.blocked('another reader uses the voice', format('insert into public.narrations (book_id, chapter_position, version, clips, voice_id) values (%L, 0, ''bbbbbbbbbbbbbbbb'', 2, %L)', :'book_id', current_setting('test.voice')));
reset role;
select pg_temp.blocked('even the team shares a loved voice', format('update public.narrations set user_id = null where id = %L', :'loved'));
delete from public.reader_voices where id = :'voice';
select pg_temp.expect('its recordings go with it', not exists (select 1 from public.narrations where id = :'loved'));
set role authenticated;
select set_config('request.jwt.claim.sub', :asha, false);
select pg_temp.expect('four tries a day', public.claim_voice_copy() = 'ok' and public.claim_voice_copy() = 'ok' and public.claim_voice_copy() = 'limit');

-- Signed-out visitors reach nothing.
reset role; set role anon;
select set_config('request.jwt.claim.sub', '', false);
select pg_temp.blocked('visitor reads ' || t, 'select * from public.' || t)
  from unnest(array['books','chapters','library_entries','annotations','profiles','bee_messages','chapter_summaries','chapter_guides','talks','talk_lines','talk_ratings','card_drafts','cards','card_links','page_jobs','podcasts','narrations','narration_words','chapter_moods','explanations','side_texts','chapter_meanings','saved_meanings','reader_days','xp_events','quiz_sets','quizzes','quiz_answers','chapter_words','games','reviews','recalls','groups','group_members','group_posts','follows','badges','whatsapp_links','reader_voices']) t;
select pg_temp.blocked('visitor calls ' || f, 'select public.' || f) from unnest(array['play_status()','keep_reading()','start_quiz(gen_random_uuid())','answer_quiz(gen_random_uuid(),0,0)','create_game(''ladder'', ''{}'')','finish_match(gen_random_uuid(),9)','guess_word(gen_random_uuid(),0,''x'')','finish_ladder(gen_random_uuid(),''{a,b}'')','finish_honey(gen_random_uuid(),''{1}'')','finish_reflex(gen_random_uuid(),''{1}'')','create_recall(gen_random_uuid(),''en'',''x'',''{a,b}'',0)','answer_recall(gen_random_uuid(),0)','learn_words(gen_random_uuid(),0,''en'')','mark_word(gen_random_uuid(),true)','claim_speech()','claim_decision()','claim_side(1)','claim_meaning(1)','meaning_gaps(null,1)','saved_gaps(1)','search_books(null,null,1)','search_saved(null,null,1)','save_explanation(gen_random_uuid(),0,''en'',''x'',''[]'','''')','claim_narration(gen_random_uuid(),0,1)','groups_list()','group_by_code(''x'')','group_home(gen_random_uuid())','group_talk(gen_random_uuid(),0)','create_group(''x'','''',true,gen_random_uuid(),current_date)','join_group(gen_random_uuid())','link_copy(gen_random_uuid(),gen_random_uuid())','leave_group(gen_random_uuid())','remove_member(gen_random_uuid(),gen_random_uuid())','add_post(gen_random_uuid(),0,''x'')','remove_post(1)','report_post(1)','clear_reports(1)','follow_reader(gen_random_uuid(),true)','my_badges()','leaderboard()','guess_number(gen_random_uuid(),1)','guess_equation(gen_random_uuid(),''x'')','build_word(gen_random_uuid())','make_whatsapp_code()','redeem_whatsapp_code(''x'',''+919800000001'')','whatsapp_first_time(''x'')','whatsapp_chat_allowance(gen_random_uuid())','whatsapp_speech_allowance(gen_random_uuid())','whatsapp_voice_allowance(gen_random_uuid())','claim_voice_copy()','set_voice_words(gen_random_uuid(),''{a,b,c,d}'')','take_voice_words(gen_random_uuid())']) f;
select pg_temp.blocked('visitor uses AI', 'select public.use_ai_allowance()');
select pg_temp.blocked('visitor makes a podcast', $$select public.create_podcast(gen_random_uuid(), 0, 'en', '[]')$$);
select pg_temp.expect('visitor hears nothing', (select count(*) = 0 from storage.objects));
select pg_temp.blocked('visitor claims pages', 'select public.claim_pages(1)');
select pg_temp.blocked('visitor adds chapters', $$select public.add_chapters(gen_random_uuid(), '[]')$$);
select pg_temp.blocked('visitor starts a voice call', 'select public.claim_voice_call(gen_random_uuid())');
select pg_temp.blocked('visitor keeps a card', $$select public.keep_card(gen_random_uuid(), '{}')$$);
select pg_temp.blocked('visitor creates a book', $$select public.create_book('{}','[]')$$);
reset role;

-- The shared cap stops everyone.
update private.ai_usage set uses = 3000 where user_id = :bala;
set role authenticated;
select set_config('request.jwt.claim.sub', :asha, false);
select pg_temp.expect('the shared cap applies', public.use_ai_allowance() = -1);
reset role;
update private.voice_usage set calls = 0 where user_id = :asha;
insert into private.voice_usage values (:bala, (now() at time zone 'Asia/Kolkata')::date, 6);
set role authenticated;
select pg_temp.expect('the shared voice cap applies',
  (select public.claim_voice_call(id) = 'shared_limit' from public.talks where voice_at is null limit 1));
reset role;
update private.daily_limits set everyone = 41 where name = 'pages';
set role authenticated;
select set_config('request.jwt.claim.sub', :bala, false);
select pg_temp.expect('the shared page cap applies, and changes at once', public.pages_left() = 0);
