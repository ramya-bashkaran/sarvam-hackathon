import Link from "next/link";
import type { PlayStatus } from "@/lib/play/types";
import { Lives } from "./Lives";

/** Today at a glance: reading time against the reader's own goal, streak, XP and lives. */
export function Today({ status, goal, due }: { status: PlayStatus; goal: number; due: number }) {
  const minutes = Math.floor(status.secondsToday / 60);
  return (
    <section className="today" aria-label="Today">
      <div className="today-goal">
        <p><strong>{minutes} of {goal} minutes</strong> read today</p>
        <progress max={goal} value={Math.min(minutes, goal)} aria-label="Today's reading goal" />
      </div>
      <dl>
        <div><dt>Streak</dt><dd>{status.streak} {status.streak === 1 ? "day" : "days"}</dd></div>
        <div><dt>XP</dt><dd>{status.xp.toLocaleString("en-IN")}{status.xpToday > 0 && <small> +{status.xpToday} today</small>}</dd></div>
        <div><dt>Lives</dt><dd><Lives left={status.lives} /></dd></div>
      </dl>
      <div className="row">
        <Link className={due ? "button" : "button quiet"} href="/practise">{due ? `Practise ${due} ${due === 1 ? "card" : "cards"}` : "Practise"}</Link>
        <Link className="button quiet" href="/play">Play a game</Link>
      </div>
    </section>
  );
}
