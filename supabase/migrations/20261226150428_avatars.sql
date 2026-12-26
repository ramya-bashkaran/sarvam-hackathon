-- A reader's drawn avatar and the genres they like. The app checks each avatar choice before drawing it.
alter table public.profiles
  add column avatar jsonb check (jsonb_typeof(avatar) = 'object' and octet_length(avatar::text) <= 800),
  add column favourite_genres text[] not null default '{}' check (
    cardinality(favourite_genres) <= 15 and favourite_genres <@ array[
      'fiction', 'science-fiction', 'fantasy', 'romance', 'mystery-thriller', 'horror', 'childrens', 'education', 'medical-health',
      'science-technology', 'history-biography', 'self-help', 'business-finance', 'philosophy-psychology', 'poetry-drama'
    ]
  );
