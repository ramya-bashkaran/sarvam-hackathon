import type { Stats } from "@/lib/api";

// Reading history, streaks, XP and achievements arrive with later features. Until
// then the profile shows them as clearly empty.
export default function StatsPlaceholder({ stats }: { stats: Stats }) {
  const tiles = [
    { label: "Books completed", value: stats.books_completed },
    { label: "Current streak (days)", value: stats.current_streak },
    { label: "XP", value: stats.xp },
  ];
  return (
    <section aria-labelledby="reading-heading">
      <h2 id="reading-heading">Reading</h2>
      <ul className="tiles">
        {tiles.map((tile) => (
          <li key={tile.label}>
            <span className="tile-value">{tile.value}</span>
            <span>{tile.label}</span>
          </li>
        ))}
      </ul>
      <p className="hint">
        Your reading history and achievements will appear here once you start reading.
      </p>
    </section>
  );
}
