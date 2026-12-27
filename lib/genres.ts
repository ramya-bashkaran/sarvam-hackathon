/** Genres a reader can mark as favourites. Keep them in step with the check on `profiles.favourite_genres`. */
export const GENRES = {
  fiction: "Fiction",
  "science-fiction": "Science fiction",
  fantasy: "Fantasy",
  romance: "Romance",
  "mystery-thriller": "Mystery and thriller",
  horror: "Horror",
  childrens: "Children's books",
  education: "Education",
  "medical-health": "Medical and health",
  "science-technology": "Science and technology",
  "history-biography": "History and biography",
  "self-help": "Self-help",
  "business-finance": "Business and finance",
  "philosophy-psychology": "Philosophy and psychology",
  "poetry-drama": "Poetry and drama",
} as const;
export type FavouriteGenre = keyof typeof GENRES;
