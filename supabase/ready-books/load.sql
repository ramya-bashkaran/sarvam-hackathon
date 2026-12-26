-- Safe to run again: it updates each book in place, so readers keep their place and cards.
create or replace function pg_temp.load_ready_books(ready jsonb) returns integer
language plpgsql as $$
declare
  book jsonb;
  this uuid;
begin
  for book in select jsonb_array_elements(ready) loop
    this := (book ->> 'id')::uuid;
    insert into public.books (id, owner_id, title, author, language, format, genre, topics, reading_level, description, analysis_status, chapter_count, word_count)
    values (this, null, book ->> 'title', book ->> 'author', book ->> 'language', 'txt', book ->> 'genre',
      array(select jsonb_array_elements_text(book -> 'topics')), book ->> 'reading_level', book ->> 'description', 'done',
      jsonb_array_length(book -> 'chapters'), (book ->> 'wordCount')::integer)
    on conflict (id) do update set title = excluded.title, author = excluded.author, genre = excluded.genre, topics = excluded.topics,
      reading_level = excluded.reading_level, description = excluded.description, chapter_count = excluded.chapter_count, word_count = excluded.word_count;
    insert into public.chapters (book_id, position, title, paragraphs, styles)
    select this, (c.n - 1)::integer, c.item ->> 'title',
      array(select p.value from jsonb_array_elements_text(c.item -> 'paragraphs') with ordinality p (value, n) order by p.n), coalesce(c.item -> 'styles', '{}')
    from jsonb_array_elements(book -> 'chapters') with ordinality c (item, n)
    on conflict (book_id, position) do update set title = excluded.title, paragraphs = excluded.paragraphs, styles = excluded.styles;
  end loop;
  return jsonb_array_length(ready);
end;
$$;
