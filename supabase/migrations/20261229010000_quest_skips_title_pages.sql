-- Going past the pages before a book's own text isn't finishing a chapter.
-- Ready books and uploads call those pages "Before the book" (lib/books/extras.ts), so opening a book paid out the daily quest.
create or replace function private.quest_chapter_reached() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    if not exists (
      select 1 from public.quest_events e
       where e.user_id = new.user_id and e.event_type = 'chapter_completed' and e.created_at > now() - interval '60 seconds'
    ) and not exists (
      select 1 from public.chapters c
       where c.book_id = new.book_id and c.position = old.furthest_chapter
         and btrim(c.title) ~* '^(before the book|after the book|cover|(half[- ])?title page|copyright.*|(table of )?contents|dedication|epigraph|acknowledge?ments?|பொருளடக்கம்|உள்ளடக்கம்|பதிப்புரை|பதிப்புரிமை|நன்றியுரை)$'
    ) then
      perform private.quest_event(new.user_id, 'chapter_completed', 'chapter:' || new.book_id::text || ':' || old.furthest_chapter::text);
    end if;
  exception when others then
    raise warning 'quest event failed: %', sqlerrm;
  end;
  return new;
end;
$$;
