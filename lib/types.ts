import type { BookFormat, BookLanguage } from "./books";
import type { FavouriteGenre } from "./genres";
import type { ThemeKey } from "./themes";

export type Shelf = "want" | "reading" | "finished";

export interface Book {
  id: string;
  owner_id: string | null;
  title: string;
  author: string;
  language: BookLanguage;
  format: BookFormat;
  genre: ThemeKey;
  topics: string[];
  reading_level: string;
  description: string;
  analysis_status: "pending" | "done" | "failed";
  chapter_count: number;
  word_count: number;
  created_at: string;
}

export interface LibraryEntry {
  user_id: string;
  book_id: string;
  shelf: Shelf;
  chapter_position: number;
  paragraph: number;
  furthest_chapter: number;
  percent: number;
  theme_override: ThemeKey | null;
  added_at: string;
  last_opened_at: string | null;
}

export type LibraryItem = LibraryEntry & { books: Book };

export interface Annotation {
  id: string;
  kind: "bookmark" | "highlight" | "note";
  chapter_position: number;
  paragraph: number;
  start_offset: number;
  end_offset: number;
  quote: string;
  note: string;
  created_at: string;
}

export interface Profile {
  id: string;
  display_name: string;
  level: "beginner" | "experienced";
  language: "en" | "ta";
  daily_minutes: number;
  favourite_genres: FavouriteGenre[];
  /** Avatar choices, or null until the reader makes one. Read them with `toTraits`. */
  avatar: unknown;
  /** People in the reader's groups may follow them, and see their XP and streak. */
  can_be_followed: boolean;
}
