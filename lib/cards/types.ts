import type { ThemeKey } from "@/lib/themes";
import type { Language } from "@/lib/languages";

/** The parts of a card a reader writes or edits. */
export interface CardFields {
  name: string;
  idea: string;
  use_when: string;
  fails_when: string;
  my_example: string;
  next_step: string;
}

export interface CardLink {
  id: string;
  name: string;
  reason: string;
}

/** What BookieBee suggests. It isn't a card until the reader keeps it. */
export interface CardDraft {
  fields: CardFields;
  source: { paragraph: number; quote: string } | null;
  links: CardLink[];
}

export interface Card extends CardFields {
  id: string;
  book_id: string | null;
  book_title: string;
  chapter_position: number;
  chapter_title: string;
  language: Language;
  source_paragraph: number | null;
  source_quote: string;
  created_at: string;
  books: { genre: ThemeKey } | null;
}

export const EMPTY_CARD: CardFields = { name: "", idea: "", use_when: "", fails_when: "", my_example: "", next_step: "" };
export const MAX_NAME = 120;
export const MAX_FIELD = 1000;
export const MAX_SOURCE = 600;
export const CARD_COLUMNS = "id, book_id, book_title, chapter_position, chapter_title, language, name, idea, use_when, fails_when, my_example, next_step, source_paragraph, source_quote, created_at, books(genre)";
