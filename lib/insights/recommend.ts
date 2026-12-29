import { GENRES, type FavouriteGenre } from "@/lib/genres";
import { THEMES, type ThemeKey } from "@/lib/themes";
import type { Book, LibraryItem, Profile } from "@/lib/types";
import { ABOUT, isLanguage } from "@/lib/languages";

/** Which of our looks a favourite genre matches. Genres without one are matched by topic instead. */
const LOOKS: Partial<Record<FavouriteGenre, ThemeKey>> = {
  "science-fiction": "scifi", fantasy: "fantasy", romance: "romance", "mystery-thriller": "mystery", horror: "horror", childrens: "children",
  education: "study", "medical-health": "study", "science-technology": "study", "history-biography": "history",
};
const TOPICS: Partial<Record<FavouriteGenre, RegExp>> = {
  fiction: /\b(fiction|novels?|stor(y|ies)|tales?|detectives?)\b/i,
  "self-help": /\b(habits?|self-help|character|mindset|motivation|discipline)\b/i,
  "business-finance": /\b(business|money|finance|economics|leadership|investing)\b/i,
  "philosophy-psychology": /\b(wisdom|philosophy|psychology|values|thinking|ethics|mind)\b/i,
  "poetry-drama": /\b(poe(m|ms|try)|verses?|couplets?|drama|plays?)\b/i,
};

export interface NextBook {
  book: Book;
  reason: string;
  /** Already in the library, so it only needs opening. */
  owned: boolean;
}

const matches = (book: Book, genre: FavouriteGenre) =>
  LOOKS[genre] === book.genre || Boolean(TOPICS[genre]?.test(`${book.topics.join(" ")} ${book.description}`));

/** The book to read next: unread ones in the library and ready books, by favourites, history, level and language. */
export function recommend(library: LibraryItem[], ready: Book[], profile: Pick<Profile, "favourite_genres" | "level" | "language">): NextBook | null {
  const read = library.filter((i) => i.shelf === "finished" || i.percent >= 50);
  const unread = library.filter((i) => i.shelf === "want" || (i.shelf === "reading" && i.percent === 0 && !i.last_opened_at));
  const candidates = [...unread.map((i) => ({ book: i.books, owned: true })), ...ready.filter((b) => !library.some((i) => i.book_id === b.id)).map((book) => ({ book, owned: false }))];

  const scored = candidates.map(({ book, owned }) => {
    const reasons: [number, string][] = [];
    const favourite = profile.favourite_genres.find((g) => matches(book, g));
    if (favourite) reasons.push([4, `You like ${GENRES[favourite].toLowerCase()}.`]);
    const like = read.find((i) => i.books.genre === book.genre && book.genre !== "general");
    if (like) reasons.push([3, `You read "${like.books.title}", which is also ${THEMES[book.genre].name.toLowerCase()}.`]);
    if (owned) reasons.push([2, "It's waiting in your library."]);
    if (profile.language !== "en" && book.language === profile.language) reasons.push([2, `It's in ${ABOUT[profile.language].name}.`]);
    if (isLanguage(book.language) && book.language !== "en" && book.language !== profile.language && !favourite) reasons.push([-2, ""]);
    const short = book.word_count > 0 && book.word_count < 20_000;
    if (profile.level === "beginner" && (short || /easy|beginner/i.test(book.reading_level))) reasons.push([1.5, "It's short and a good place to start."]);
    if (profile.level === "experienced" && /advanced|hard/i.test(book.reading_level)) reasons.push([1.5, "It asks more of you."]);
    return { book, owned, score: reasons.reduce((sum, [n]) => sum + n, 0), reason: reasons.sort((a, b) => b[0] - a[0])[0]?.[1] || "Something different to try." };
  });
  // Equal scores go to the shorter book, which is easier to begin.
  scored.sort((a, b) => b.score - a.score || a.book.word_count - b.book.word_count);
  const best = scored[0];
  return best ? { book: best.book, reason: best.reason, owned: best.owned } : null;
}
