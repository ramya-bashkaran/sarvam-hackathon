-- A book on a club's shelf can't be deleted until it comes off the shelf. Members would lose it without warning otherwise.
-- Deleting an account takes its shelf rows first (app/api/account/delete/route.ts).
alter table public.group_books
  drop constraint group_books_book_id_fkey,
  add constraint group_books_book_id_fkey foreign key (book_id) references public.books (id) on delete restrict;
