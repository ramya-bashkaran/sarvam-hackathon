import Link from "next/link";

export function LibraryTabs({ current }: { current: "books" | "cards" }) {
  return (
    <nav className="tabs" aria-label="Library sections">
      <Link href="/library" aria-current={current === "books" ? "page" : undefined}>Books</Link>
      <Link href="/library/cards" aria-current={current === "cards" ? "page" : undefined}>Cards</Link>
    </nav>
  );
}
