-- Ready books are open to everyone, and so is what the team prepares for them.
-- As with quizzes and words, a row with no reader is shared. Only the team can make one.

alter table public.podcasts alter column user_id drop not null;
alter table public.podcasts drop constraint podcasts_user_id_book_id_chapter_position_language_key;
alter table public.podcasts add constraint podcasts_reader_chapter_key unique nulls not distinct (user_id, book_id, chapter_position, language);
-- The folder that holds the audio: the reader who first made the episode.
alter table public.podcasts add column folder uuid;
update public.podcasts set folder = user_id;
create function private.keep_podcast_folder() returns trigger
language plpgsql set search_path = '' as $$ begin new.folder := coalesce(new.folder, new.user_id); return new; end; $$;
revoke execute on function private.keep_podcast_folder() from public;
create trigger keep_podcast_folder before insert on public.podcasts for each row execute function private.keep_podcast_folder();
alter table public.podcasts alter column folder set not null;

drop policy "Readers see their own podcasts" on public.podcasts;
create policy "Readers see their own and shared podcasts" on public.podcasts
  for select to authenticated using (user_id = (select auth.uid()) or user_id is null);
create policy "Readers hear shared podcasts" on storage.objects
  for select to authenticated using (bucket_id = 'podcasts' and exists (
    select 1 from public.podcasts p where p.user_id is null and objects.name ~ ('^' || p.folder || '/' || p.id || '/[0-9]{1,2}\.mp3$')
  ));

alter table public.chapter_guides drop constraint chapter_guides_pkey;
alter table public.chapter_guides alter column user_id drop not null;
alter table public.chapter_guides add constraint chapter_guides_reader_chapter_key unique nulls not distinct (user_id, book_id, chapter_position, language, level);
drop policy "Readers see their own guides" on public.chapter_guides;
create policy "Readers see their own and shared guides" on public.chapter_guides
  for select to authenticated using (user_id = (select auth.uid()) or user_id is null);
