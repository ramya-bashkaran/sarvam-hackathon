import { Bee } from "@/components/bee/Bee";
import { themeStyle, type ThemeKey } from "@/lib/themes";
import type { Book } from "@/lib/types";

/** A drawn cover, because we save a book's words and not its pictures. */
export function BookCover({ book, theme }: { book: Pick<Book, "title" | "author" | "language">; theme: ThemeKey }) {
  return (
    <div className="cover atmosphere" data-theme={theme} style={themeStyle(theme)} lang={book.language === "other" ? undefined : book.language}>
      <span className="cover-title book-title" data-long={book.title.split(/\s+/).some((word) => word.length >= 10) || undefined}>{book.title}</span>
      {book.author && <span className="cover-author">{book.author}</span>}
      <Bee outfit={theme} size={56} animated={false} />
    </div>
  );
}
