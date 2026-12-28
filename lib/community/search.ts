import { z } from "zod";
import { GENRES, type Genre } from "@/lib/community/scoring";

export const SEARCH_KINDS = ["club", "room", "book", "competition"] as const;
export type SearchKind = (typeof SEARCH_KINDS)[number];

export const KIND_LABELS: Record<SearchKind, string> = { club: "Clubs", room: "Reading rooms", book: "Book chats", competition: "Competitions" };

/** The names readers see for the nine genres. Matches lib/themes.ts. */
export const GENRE_LABELS: Record<Genre, string> = {
  general: "General",
  scifi: "Science fiction",
  fantasy: "Fantasy",
  romance: "Romance",
  horror: "Horror",
  children: "Children's",
  study: "Study and health",
  mystery: "Mystery and thriller",
  history: "History",
};

const WORDS: Record<Genre, string[]> = {
  general: ["general", "fiction", "novel"],
  scifi: ["scifi", "sci-fi", "sci fi", "science fiction", "space"],
  fantasy: ["fantasy", "magic"],
  romance: ["romance", "love story"],
  horror: ["horror", "scary"],
  children: ["children", "childrens", "children's", "kids", "kid"],
  study: ["study", "health", "study and health", "self help", "self-help"],
  mystery: ["mystery", "thriller", "detective", "crime", "mystery and thriller"],
  history: ["history", "historical"],
};

/** The genre a search is plainly asking for ("fantasy", "sci-fi"), or null for any other words. */
export function genreFromWord(text: string): Genre | null {
  const word = text.trim().toLowerCase().replace(/\s+/g, " ");
  if (!word) return null;
  return GENRES.find((g) => g === word || WORDS[g].includes(word)) ?? null;
}

export const searchRequest = z.object({
  q: z.string().trim().max(80).optional(),
  genre: z.enum(GENRES).optional(),
  kinds: z.array(z.enum(SEARCH_KINDS)).min(1).optional(),
  cursor: z.coerce.number().int().min(0).max(1000).default(0),
});

/** Turns ?q=&genre=&kinds=club,room&cursor= into a request, or null when it isn't valid. */
export function parseSearch(params: URLSearchParams) {
  const kinds = params.get("kinds");
  const parsed = searchRequest.safeParse({
    q: params.get("q") ?? undefined,
    genre: params.get("genre") || undefined,
    kinds: kinds ? kinds.split(",") : undefined,
    cursor: params.get("cursor") ?? undefined,
  });
  return parsed.success ? parsed.data : null;
}

/** Prism has to be this sure before its guess of a genre is used. */
export const GENRE_GUESS_AT = 0.85;

export interface SearchItem {
  kind: SearchKind;
  id: string;
  title: string;
  subtitle: string;
  genre: Genre;
}

export interface SearchPage {
  items: SearchItem[];
  next: number | null;
  /** The genre the results were narrowed to, when the reader or BookieBee picked one. */
  genre: Genre | null;
  /** Set when no title matched and BookieBee guessed what the words were about. */
  guessed: boolean;
}

export function searchHref(item: Pick<SearchItem, "kind" | "id">): string {
  switch (item.kind) {
    case "club": return `/community/${item.id}`;
    case "room": return `/community/rooms/${item.id}`;
    case "book": return `/community/chat/book_${item.id}`;
    case "competition": return `/community/compete/${item.id}`;
  }
}
