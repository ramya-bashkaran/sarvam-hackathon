-- How paragraphs look: {"3": "heading", "7": "row"}. Ordinary text isn't listed.
-- The text itself stays in chapters.paragraphs, so highlights and passage links keep working.
alter table public.chapters add column styles jsonb not null default '{}'
  constraint chapters_styles_check check (jsonb_typeof(styles) = 'object' and octet_length(styles::text) <= 600000);

create or replace function public.create_book(book jsonb, chapters jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  new_id uuid;
begin
  if jsonb_typeof(chapters) <> 'array' or jsonb_array_length(chapters) not between 1 and 600 then
    raise exception 'invalid_chapters' using errcode = 'P0001';
  end if;
  if octet_length(chapters::text) > 20000000 then
    raise exception 'book_too_long' using errcode = 'P0001';
  end if;

  insert into public.books (title, author, language, format, chapter_count, word_count)
  values (
    book ->> 'title', coalesce(book ->> 'author', ''), book ->> 'language', book ->> 'format',
    jsonb_array_length(chapters), coalesce((book ->> 'wordCount')::integer, 0)
  )
  returning id into new_id;

  insert into public.chapters (book_id, position, title, paragraphs, styles)
  select new_id, (c.ord - 1)::integer, c.item ->> 'title',
         array(select p.value from jsonb_array_elements_text(c.item -> 'paragraphs') with ordinality as p(value, n) order by p.n),
         coalesce(c.item -> 'styles', '{}')
  from jsonb_array_elements(chapters) with ordinality as c(item, ord);

  insert into public.library_entries (book_id) values (new_id);
  return new_id;
end;
$$;
