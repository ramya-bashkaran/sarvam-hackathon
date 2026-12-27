import type { Tally } from "@/lib/insights/report";

/** What the reader gets right most, as bars. */
export function Strengths({ title, tallies }: { title: string; tallies: Tally[] }) {
  return (
    <div className="strengths-group">
      <h3>{title}</h3>
      <ul className="strengths">
        {tallies.map((t) => (
          <li key={t.label}>
            <span className="row spread"><span>{t.label}</span><strong>{t.right} of {t.asked}</strong></span>
            <progress max={t.asked} value={t.right} aria-label={`${t.label}: ${t.right} of ${t.asked} right`} />
          </li>
        ))}
      </ul>
    </div>
  );
}
