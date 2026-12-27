"use client";
import { useState } from "react";
import type { Day } from "@/lib/insights/report";

const short = new Intl.DateTimeFormat("en-IN", { weekday: "short", timeZone: "UTC" });
const long = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "short", timeZone: "UTC" });
const mins = (n: number) => (n === 1 ? "1 minute" : `${n} minutes`);

/** Minutes read on each of the last 14 days, against the reader's own goal. Touch or point at a day to see it. */
export function ReadingTime({ days, goal }: { days: Day[]; goal: number }) {
  const [at, setAt] = useState<number | null>(null);
  const values = days.map((d) => Math.round(d.seconds / 60));
  const top = Math.max(goal * 1.25, ...values);
  const met = values.filter((v) => v >= goal).length;
  const shown = at === null ? null : { day: days[at].day, value: values[at] };

  return (
    <figure className="stack chart">
      <p className="small" aria-live="off">{shown ? <><strong>{mins(shown.value)}</strong>, {long.format(new Date(shown.day))}</> : <>You reached your goal on <strong>{met}</strong> of the last 14 days.</>}</p>
      <div className="columns-chart" aria-hidden="true" onPointerLeave={() => setAt(null)}>
        <span className="goal" style={{ bottom: `${(goal / top) * 100}%` }} />
        {days.map((d, i) => (
          <div key={d.day} data-on={at === i || undefined} onPointerEnter={() => setAt(i)} onPointerDown={() => setAt(i)}>
            <span style={{ height: `${(values[i] / top) * 100}%` }} />
          </div>
        ))}
      </div>
      <div className="columns-days" aria-hidden="true">{days.map((d, i) => <span key={d.day}>{i === days.length - 1 ? "Today" : short.format(new Date(d.day)).slice(0, 1)}</span>)}</div>
      <p className="muted small">Minutes a day. The line is your goal, {mins(goal)}.</p>
      <details>
        <summary className="small">Show as a table</summary>
        <table>
          <thead><tr><th scope="col">Day</th><th scope="col">Minutes</th></tr></thead>
          <tbody>{days.map((d, i) => <tr key={d.day}><th scope="row">{long.format(new Date(d.day))}</th><td>{values[i]}</td></tr>).reverse()}</tbody>
        </table>
      </details>
    </figure>
  );
}
