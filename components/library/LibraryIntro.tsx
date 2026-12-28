import Link from "next/link";
import { Bee } from "@/components/bee/Bee";
import { themeStyle, type ThemeKey } from "@/lib/themes";
import { LibraryTabs } from "./LibraryTabs";

/** The heading and tabs shared by the Books and Cards pages. */
export function LibraryIntro({ current, subtitle }: { current: "books" | "cards"; subtitle: string }) {
  return (
    <>
      <header className="lib-head">
        <p className="lib-eyebrow">Your personal bookshelf</p>
        <h1>Library</h1>
        <p className="lib-sub">{subtitle}</p>
      </header>
      <LibraryTabs current={current} />
    </>
  );
}

export function LibraryStats({ stats }: { stats: { label: string; value: number }[] }) {
  return (
    <ul className="lib-stats">
      {stats.map(({ label, value }) => (
        <li key={label} className="lib-stat">
          <strong>{value}</strong>
          <span>{label}</span>
        </li>
      ))}
    </ul>
  );
}

/** A banner with one next step, in the colours of a book when there is one. */
export function LibraryHero({ tag, title, text, href, action, theme = "general" }: { tag: string; title: string; text: string; href: string; action: string; theme?: ThemeKey }) {
  return (
    <section className="lib-hero atmosphere" data-theme={theme} style={themeStyle(theme)} aria-label={tag}>
      <div className="lib-hero-body">
        <span className="lib-hero-tag">{tag}</span>
        <h2 className="book-title">{title}</h2>
        <p>{text}</p>
        <Link className="button" href={href}>{action}</Link>
      </div>
      <Bee outfit={theme} size={96} />
    </section>
  );
}
