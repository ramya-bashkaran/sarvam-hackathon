"use client";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { competitionMessage, type BattleAnswered, type BattleNext, type BattleQuestion } from "@/lib/community/scoring";
import styles from "./Compete.module.css";

const clock = () => Date.now();

interface Props {
  competitionId: string;
  onScored: () => void;
}

/** One question at a time. The server keeps the clock, so this timer is only for show. */
export function BattlePlayer({ competitionId, onScored }: Props) {
  const supabase = createClient();
  const [current, setCurrent] = useState<BattleNext | null>(null);
  const [shownAt, setShownAt] = useState(0);
  const [now, setNow] = useState(0);
  const [result, setResult] = useState<(BattleAnswered & { choice: number }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function show(data: unknown, failed: unknown) {
    if (failed) return setError(competitionMessage(failed));
    const next = data as BattleNext;
    setError(null);
    setCurrent(next);
    setResult(null);
    const t = clock();
    setShownAt(t - (next.done ? 0 : next.elapsedMs));
    setNow(t);
  }

  async function load() {
    const { data, error: failed } = await supabase.rpc("battle_next", { p_id: competitionId });
    show(data, failed);
  }

  useEffect(() => {
    let live = true;
    void createClient().rpc("battle_next", { p_id: competitionId }).then(({ data, error: failed }) => {
      if (live) show(data, failed);
    });
    return () => {
      live = false;
    };
  }, [competitionId]);

  useEffect(() => {
    if (!current || current.done || result) return;
    const timer = setInterval(() => setNow(clock()), 250);
    return () => clearInterval(timer);
  }, [current, result]);

  async function answer(question: BattleQuestion, choice: number) {
    setBusy(true);
    const { data, error: failed } = await supabase.rpc("battle_answer", { p_id: competitionId, p_idx: question.idx, p_choice: choice });
    setBusy(false);
    if (failed) return setError(competitionMessage(failed));
    setResult({ ...(data as BattleAnswered), choice });
    onScored();
  }

  if (error) return <p className={styles.error} role="alert">{error}</p>;
  if (!current) return <p className="muted">Getting your first question...</p>;
  if (current.done) return <p>You&apos;ve answered all {current.total} questions. Watch the leaderboard for the final result.</p>;

  const left = Math.max(0, current.limitMs - (now - shownAt));
  return (
    <section className={styles.panel} aria-label="Quiz battle">
      <p className="muted">Question {current.idx + 1} of {current.total}</p>
      <div className={styles.timer} aria-hidden="true"><span style={{ width: `${(left / current.limitMs) * 100}%` }} /></div>
      <h3>{current.question.question}</h3>
      <div className={styles.options}>
        {current.question.options.map((option, i) => (
          <button
            key={option + i} type="button" disabled={busy || Boolean(result)}
            className={`${styles.option} ${result && i === result.answer ? styles.right : ""}`}
            onClick={() => answer(current, i)}
          >
            {option}
          </button>
        ))}
      </div>
      {result && (
        <>
          <p role="status">
            {result.correct ? `Right! +${result.points} points.` : result.timeMs > current.limitMs ? "Too slow this time." : "Not quite."} {result.why}
          </p>
          <div className={styles.actions}>
            <button type="button" className="button" onClick={load}>{result.done ? "Finish" : "Next question"}</button>
          </div>
        </>
      )}
    </section>
  );
}
