import type { Day } from "@/lib/insights/report";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const name = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });

/** Five weeks of days that counted. `days` starts on a Monday and ends today. */
export function StreakWeeks({ days, streak, longest }: { days: Day[]; streak: number; longest: number }) {
  const total = days.filter((d) => d.active).length;
  return (
    <>
      <dl className="figures">
        <div><dt>Streak now</dt><dd>{streak} {streak === 1 ? "day" : "days"}</dd></div>
        <div><dt>Longest</dt><dd>{longest} {longest === 1 ? "day" : "days"}</dd></div>
      </dl>
      <div className="weeks" role="img" aria-label={`You read on ${total} of the last ${days.length} days.`}>
        {WEEKDAYS.map((d) => <span key={d} className="muted small">{d}</span>)}
        {days.map((d) => <span key={d.day} data-active={d.active || undefined} title={`${name.format(new Date(d.day))}${d.active ? ", counted" : ""}`}>{Number(d.day.slice(8))}</span>)}
      </div>
      <p className="muted small">A day counts with 5 minutes of reading, a quiz, a conversation or some practice. One missed day a week doesn&apos;t break your streak.</p>
    </>
  );
}
