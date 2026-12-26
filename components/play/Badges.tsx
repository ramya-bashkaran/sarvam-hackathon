import { BADGES, type BadgeKey } from "@/lib/play/badges";

const MARKS: Record<string, React.ReactNode> = {
  talk: <path d="M33 38h34v22H49l-9 8v-8h-7Z" />,
  card: <path d="M37 32h26v36H37Z M43 42h14 M43 50h14 M43 58h8" />,
  star: <path d="m50 30 6 13 14 2-10 10 2 14-12-7-12 7 2-14-10-10 14-2Z" />,
  spark: <path d="M50 29v14 M50 57v14 M29 50h14 M57 50h14 M36 36l7 7 M57 57l7 7 M64 36l-7 7 M43 57l-7 7" />,
  link: <path d="M46 55 41 60a8 8 0 0 1-11-11l8-8a8 8 0 0 1 11 0 M54 45l5-5a8 8 0 0 1 11 11l-8 8a8 8 0 0 1-11 0" />,
  tick: <path d="m33 51 12 12 23-26" />,
};

/** Badges are cells in a honeycomb. Earned ones are filled with honey. */
export function Badges({ earned, today }: { earned: Partial<Record<BadgeKey, string>>; today: string }) {
  return (
    <ul className="badges">
      {(Object.keys(BADGES) as BadgeKey[]).map((key) => {
        const { name, how, icon } = BADGES[key];
        const on = earned[key];
        return (
          <li key={key} data-earned={Boolean(on)}>
            <svg viewBox="0 0 100 100" width={84} height={84} aria-hidden="true">
              <path className="cell" d="M50 5 89 27.5v45L50 95 11 72.5v-45Z" />
              {MARKS[icon] ? <g className="mark">{MARKS[icon]}</g> : <text className="mark-text" x="50" y="63" textAnchor="middle">{icon}</text>}
            </svg>
            <strong>{name}</strong>
            <span className="muted small">{on ? (on === today ? "Earned today" : "Earned") : how}</span>
          </li>
        );
      })}
    </ul>
  );
}
