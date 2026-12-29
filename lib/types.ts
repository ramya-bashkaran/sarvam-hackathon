import type { BookFormat, BookLanguage } from "./books";
import type { FavouriteGenre } from "./genres";
import type { ThemeKey } from "./themes";
import type { Language } from "@/lib/languages";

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
  language: Language;
  daily_minutes: number;
  favourite_genres: FavouriteGenre[];
  /** Avatar choices, or null until the reader makes one. Read them with `toTraits`. */
  avatar: unknown;
  /** People in the reader's groups may follow them, and see their XP and streak. */
  can_be_followed: boolean;
  /** A line about themselves, shown to people in their groups. */
  bio: string;
}

// Readora Community Types ----------------------------------------------------

export type CostumeKey = "wizard" | "scholar" | "detective" | "crown" | "cape";

export interface Costume {
  id: CostumeKey | string;
  name: string;
  description: string;
  unlock_hint: string;
  created_at: string;
}

export interface CommunityProfile {
  user_id: string;
  xp: number;
  points: number;
  level: number;
  week_xp: number;
  week_points: number;
  week_start: string;
  equipped_costume: CostumeKey | string | null;
  display_name?: string;
  avatar?: unknown;
  costumes?: string[];
  badges?: { id: string; awarded_at: string }[];
  created_at: string;
  updated_at: string;
}

/** One message as `chat_messages_page` returns it. */
export interface ChatMessage {
  id: number;
  channelId: string;
  userId: string;
  body: string;
  replyTo: number | null;
  spoilerChapter: number | null;
  isToxic: boolean;
  isSpoiler: boolean;
  editedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
  name: string;
  avatar?: unknown;
  costume?: CostumeKey | string | null;
  isMine: boolean;
  reactions: { emoji: string; userId: string }[];
}

/** One poll as `poll_get` returns it. */
export interface ChatPoll {
  id: string;
  question: string;
  creatorId: string;
  createdAt: string;
  myVote: string | null;
  totalVotes: number;
  options: { id: string; position: number; text: string; votes: number }[];
}

export type MysteryType = "character" | "clue" | "word" | "riddle" | "ordering" | "prediction";
export type MysteryDifficulty = "easy" | "medium" | "hard";

export interface MysteryChallenge {
  id: string;
  user_id: string;
  book_id: string;
  max_chapter: number;
  type: MysteryType;
  difficulty: MysteryDifficulty;
  payload: Record<string, unknown>;
  expires_at: string;
  created_at: string;
  solved_at: string | null;
}

export type CompetitionType = "individual" | "club" | "quiz_battle" | "league" | "marathon" | "mystery";

export interface Competition {
  id: string;
  title: string;
  description: string;
  type: CompetitionType;
  is_public: boolean;
  genre: ThemeKey;
  starts_at: string;
  ends_at: string;
  scoring_config: Record<string, unknown>;
  status: "upcoming" | "active" | "completed";
  created_at: string;
}
