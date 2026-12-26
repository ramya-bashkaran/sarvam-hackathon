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

-- Asha saves a book.
set role authenticated;
select set_config('request.jwt.claim.sub', :asha, false);
select public.create_book(
  '{"title":"Private book","language":"ta","format":"epub","wordCount":4}',
  '[{"title":"முதல்","paragraphs":["வணக்கம் உலகம்","Second"]},{"title":"Two","paragraphs":["Third"]}]') as id \gset book_
select set_config('test.book', :'book_id', false);
insert into public.annotations (book_id, kind, chapter_position, paragraph, note)
  values (:'book_id', 'note', 0, 0, 'secret');
insert into public.profiles (id, display_name) values (:asha, 'Asha');
select pg_temp.expect('owner reads her book in order',
  (select paragraphs = array['வணக்கம் உலகம்','Second'] from public.chapters where book_id = :'book_id' and position = 0));
select pg_temp.expect('owner sees her library entry', (select count(*) = 1 from public.library_entries));
select pg_temp.expect('owner sees the ready book too', (select count(*) = 2 from public.books));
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

-- Signed-out visitors reach nothing.
reset role; set role anon;
select set_config('request.jwt.claim.sub', '', false);
select pg_temp.blocked('visitor reads ' || t, 'select * from public.' || t)
  from unnest(array['books','chapters','library_entries','annotations','profiles','bee_messages','chapter_summaries']) t;
select pg_temp.blocked('visitor uses AI', 'select public.use_ai_allowance()');
select pg_temp.blocked('visitor creates a book', $$select public.create_book('{}','[]')$$);
reset role;

-- The shared cap stops everyone.
update private.ai_usage set uses = 3000 where user_id = :bala;
set role authenticated;
select set_config('request.jwt.claim.sub', :asha, false);
select pg_temp.expect('the shared cap applies', public.use_ai_allowance() = -1);
