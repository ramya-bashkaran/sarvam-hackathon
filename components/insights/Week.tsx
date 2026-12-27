import type { getWeek } from "@/lib/insights/load";

const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

/** The weekly report: what was read, and what stayed. */
export function Week({ week }: { week: Awaited<ReturnType<typeof getWeek>> }) {
  const change = week.minutes - week.before;
  return (
    <>
      <dl className="figures">
        <div><dt>Reading</dt><dd>{many(week.minutes, "minute")}</dd></div>
        <div><dt>Days that counted</dt><dd>{week.active}</dd></div>
        <div><dt>Conversations</dt><dd>{week.talks}</dd></div>
        <div><dt>Cards kept</dt><dd>{week.cards}</dd></div>
        <div><dt>Quizzes</dt><dd>{week.quizzes}</dd></div>
        <div><dt>XP</dt><dd>{week.xp.toLocaleString("en-IN")}</dd></div>
      </dl>
      {week.before > 0 && <p>{change === 0 ? "The same reading time as by this day last week." : change > 0 ? `That's ${many(change, "more minute", "more minutes")} than by this day last week.` : `By this day last week it was ${many(week.before, "minute")}. A few minutes today keeps you going.`}</p>}
      {week.active > 0 && week.talks === 0 && <p className="muted">Try talking a chapter through with BookieBee. It helps ideas stay.</p>}
    </>
  );
}
