-- Hindi, Telugu and Kannada, beside English and Tamil. This only widens what each column may hold, so every row from before stays valid.
alter table public.profiles drop constraint profiles_language_check, add constraint profiles_language_check check (language in ('en', 'ta', 'hi', 'te', 'kn'));
alter table public.chapter_summaries drop constraint chapter_summaries_language_check, add constraint chapter_summaries_language_check check (language in ('en', 'ta', 'hi', 'te', 'kn'));
alter table public.chapter_guides drop constraint chapter_guides_language_check, add constraint chapter_guides_language_check check (language in ('en', 'ta', 'hi', 'te', 'kn'));
alter table public.talks drop constraint talks_language_check, add constraint talks_language_check check (language in ('en', 'ta', 'hi', 'te', 'kn'));
alter table public.cards drop constraint cards_language_check, add constraint cards_language_check check (language in ('en', 'ta', 'hi', 'te', 'kn'));
alter table public.podcasts drop constraint podcasts_language_check, add constraint podcasts_language_check check (language in ('en', 'ta', 'hi', 'te', 'kn'));
alter table public.quiz_sets drop constraint quiz_sets_language_check, add constraint quiz_sets_language_check check (language in ('en', 'ta', 'hi', 'te', 'kn'));
alter table public.chapter_words drop constraint chapter_words_language_check, add constraint chapter_words_language_check check (language in ('en', 'ta', 'hi', 'te', 'kn'));
alter table public.games drop constraint games_language_check, add constraint games_language_check check (language in ('en', 'ta', 'hi', 'te', 'kn'));
alter table public.reviews drop constraint reviews_language_check, add constraint reviews_language_check check (language in ('en', 'ta', 'hi', 'te', 'kn'));
alter table public.recalls drop constraint recalls_language_check, add constraint recalls_language_check check (language in ('en', 'ta', 'hi', 'te', 'kn'));
alter table public.explanations drop constraint explanations_language_check, add constraint explanations_language_check check (language in ('en', 'ta', 'hi', 'te', 'kn'));
alter table public.talk_ratings drop constraint talk_ratings_language_check, add constraint talk_ratings_language_check check (language in ('en', 'ta', 'hi', 'te', 'kn'));
alter table public.tutor_sessions drop constraint tutor_sessions_language_check, add constraint tutor_sessions_language_check check (language in ('en', 'ta', 'hi', 'te', 'kn'));

-- "other" is a book in a language Readora can show, but not read aloud or talk about.
alter table public.books drop constraint books_language_check, add constraint books_language_check check (language in ('en', 'ta', 'hi', 'te', 'kn', 'other'));

-- "letters" is the book's own language, written in English letters.
alter table public.side_texts drop constraint side_texts_side_check, add constraint side_texts_side_check check (side in ('en', 'ta', 'hi', 'te', 'kn', 'letters'));
