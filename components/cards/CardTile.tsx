import Link from "next/link";
import { themeStyle } from "@/lib/themes";
import type { Card } from "@/lib/cards/types";

/** One card in a list, in the colours of its book. */
export function CardTile({ card }: { card: Pick<Card, "id" | "name" | "idea" | "book_title" | "language" | "books"> }) {
  const theme = card.books?.genre ?? "general";
  return (
    <Link className="model-card" href={`/library/cards/${card.id}`} data-theme={theme} style={themeStyle(theme)}>
      <strong className="model-name" lang={card.language}>{card.name}</strong>
      <span className="model-idea" lang={card.language}>{card.idea}</span>
      <span className="muted small">{card.book_title}</span>
    </Link>
  );
}
