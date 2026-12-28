"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Bee } from "@/components/bee/Bee";
import { Glyph } from "@/components/Glyph";
import { EmptyState } from "@/components/community/EmptyState";
import { secondsLeft, TYPE_LABEL, type MysteryChallenge, type MysteryHistoryItem } from "@/lib/community/mystery/types";
import styles from "./MysteryView.module.css";

const PAGE = 10;

async function send<T>(url: string, body?: unknown): Promise<T> {
  const response = await fetch(url, body === undefined ? { cache: "no-store" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const json = await response.json().catch(() => null);
  if (!response.ok) throw new Error(json?.message ?? "Something went wrong. Try again.");
  return json as T;
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
const STATUS: Record<MysteryChallenge["status"], string> = { open: "Open", waiting: "Waiting", solved: "Solved", failed: "Missed", expired: "Out of time" };

/** The answer as the reader should read it. For events in order, the key is a list of positions. */
function shownAnswer(c: MysteryChallenge): string | null {
  if (!c.answer) return null;
  if (c.kind !== "order") return c.answer;
  const items = c.payload.items ?? [];
  return c.answer.split(",").map((i, n) => `${n + 1}. ${items[Number(i)] ?? ""}`).join("  ");
}

function Answer({ challenge, busy, onSubmit }: { challenge: MysteryChallenge; busy: boolean; onSubmit: (answer: string) => void }) {
  const [text, setText] = useState("");
  const [used, setUsed] = useState<number[]>([]);
  const [picked, setPicked] = useState<number[]>([]);
  const [option, setOption] = useState<string | null>(null);
  const { kind, payload } = challenge;
  const events = payload.items?.length ?? 0;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (kind === "choice" && option) onSubmit(option);
    else if (kind === "order" && picked.length === events) onSubmit(picked.join(","));
    else if ((kind === "text" || kind === "prediction") && text.trim()) onSubmit(text.trim());
  };

  return (
    <form onSubmit={submit} className={styles.form}>
      {kind === "choice" && (
        <fieldset className={styles.options}>
          <legend className="muted">Who is it?</legend>
          {(payload.options ?? []).map((o) => (
            <label key={o} className={`${styles.option} ${option === o ? styles.chosen : ""}`}>
              <input type="radio" name="option" value={o} checked={option === o} onChange={() => setOption(o)} />
              <span>{o}</span>
            </label>
          ))}
        </fieldset>
      )}

      {kind === "order" && (
        <>
          <p className="muted">Tap the moments in the order they happen.</p>
          <ul className={styles.events}>
            {(payload.items ?? []).map((item, i) => {
              const place = picked.indexOf(i);
              return (
                <li key={item}>
                  <button type="button" className={`${styles.event} ${place >= 0 ? styles.chosen : ""}`} onClick={() => setPicked((p) => (p.includes(i) ? p : [...p, i]))} disabled={place >= 0}>
                    <span className={styles.place}>{place >= 0 ? place + 1 : ""}</span>
                    {item}
                  </button>
                </li>
              );
            })}
          </ul>
          <button type="button" className="button quiet" onClick={() => setPicked((p) => p.slice(0, -1))} disabled={picked.length === 0}>Undo last</button>
        </>
      )}

      {kind === "text" && payload.tiles && (
        <div className={styles.tiles} role="group" aria-label="Letters to use">
          {payload.tiles.map((letter, i) => (
            <button key={i} type="button" className={styles.tile} disabled={used.includes(i)} onClick={() => { setUsed((u) => [...u, i]); setText((t) => t + letter); }}>
              {letter}
            </button>
          ))}
          <button type="button" className="button quiet" onClick={() => { setUsed([]); setText(""); }} disabled={used.length === 0}>Clear</button>
        </div>
      )}

      {kind === "text" && (
        <label className={styles.field}>
          <span className="muted">Your answer</span>
          <input value={text} onChange={(e) => setText(e.target.value)} maxLength={200} autoComplete="off" />
        </label>
      )}

      {kind === "prediction" && (
        <label className={styles.field}>
          <span className="muted">What do you think happens next?</span>
          <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={500} rows={4} />
        </label>
      )}

      <button
        type="submit"
        className="button"
        disabled={busy || (kind === "choice" && !option) || (kind === "order" && picked.length !== events) || ((kind === "text" || kind === "prediction") && !text.trim())}
      >
        {busy ? "Checking…" : kind === "prediction" ? "Save my prediction" : "Check my answer"}
      </button>
    </form>
  );
}

function Challenge({ challenge, receivedAt, onChange }: { challenge: MysteryChallenge; receivedAt: number; onChange: (c: MysteryChallenge) => void }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const refreshed = useRef(false);
  const open = challenge.status === "open";
  const left = secondsLeft(challenge, receivedAt, now);

  useEffect(() => {
    if (!open) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [open]);

  // At zero the server decides what happened, and shows the answer.
  useEffect(() => {
    if (!open || left > 0 || refreshed.current) return;
    refreshed.current = true;
    send<MysteryChallenge | null>("/api/community/mystery").then((c) => c && onChange(c)).catch(() => {});
  }, [open, left, onChange]);

  const run = async (work: () => Promise<MysteryChallenge>) => {
    setBusy(true);
    setMessage(null);
    try {
      onChange(await work());
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const answer = (value: string) =>
    run(async () => {
      const next = await send<MysteryChallenge>("/api/community/mystery/answer", { id: challenge.id, answer: value });
      if (next.status === "open" && next.correct === false) setMessage(`Not quite. ${next.attemptsLeft} ${next.attemptsLeft === 1 ? "try" : "tries"} left.`);
      return next;
    });
  const hint = () => run(() => send<MysteryChallenge>("/api/community/mystery/hint", { id: challenge.id }));
  const check = () => run(() => send<MysteryChallenge>("/api/community/mystery/resolve", { id: challenge.id }));

  const done = challenge.status === "solved" || challenge.status === "failed" || challenge.status === "expired";
  const answerText = shownAnswer(challenge);

  return (
    <section className={`${styles.card} ${challenge.status === "solved" ? styles.solved : ""}`} aria-labelledby="mystery-title">
      <div className={styles.cardHead}>
        <span className={styles.badge}>{TYPE_LABEL[challenge.type]}</span>
        <span className={styles.badge}>{challenge.difficulty}</span>
        {challenge.bookTitle && <span className={styles.badge}>{challenge.bookTitle}, chapter {challenge.chapter}</span>}
        {open && <span className={`${styles.badge} ${left <= 60 ? styles.urgent : ""}`} role="timer" aria-label="Time left">{clock(left)}</span>}
      </div>

      <h2 id="mystery-title" className={styles.prompt}>{challenge.prompt}</h2>
      {challenge.payload.clue && <blockquote className={styles.quote}>{challenge.payload.clue}</blockquote>}
      {challenge.payload.clues && (
        <ol className={styles.clues}>{challenge.payload.clues.map((c) => <li key={c}>{c}</li>)}</ol>
      )}

      {challenge.hints.length > 0 && (
        <ul className={styles.hints} aria-label="Hints">
          {challenge.hints.map((h) => <li key={h}><Glyph name="sparkle" size={14} /> {h}</li>)}
        </ul>
      )}

      {open && (
        <>
          <Answer challenge={challenge} busy={busy} onSubmit={answer} />
          <div className={styles.row}>
            {challenge.hintsUsed < challenge.hintsTotal && (
              <button type="button" className="button quiet" onClick={hint} disabled={busy}>Show a hint (lowers the reward)</button>
            )}
            <span className="muted">
              {challenge.attemptsLeft} {challenge.attemptsLeft === 1 ? "try" : "tries"} left · worth {challenge.reward.xp} XP and {challenge.reward.points} points
            </span>
          </div>
        </>
      )}

      {challenge.status === "waiting" && (
        <div className={styles.result}>
          <Bee outfit="general" size={72} action="flutter" />
          <div>
            <h3>Your prediction is saved</h3>
            <p className="muted">“{challenge.prediction}”</p>
            {challenge.ready ? (
              <button type="button" className="button" onClick={check} disabled={busy}>{busy ? "Checking…" : "Did it come true?"}</button>
            ) : (
              <p>Read the next chapter, then come back. BookieBee will see if you were right.</p>
            )}
          </div>
        </div>
      )}

      <div aria-live="polite">
        {done && (
          <div className={styles.result}>
            <Bee outfit="general" size={72} action={challenge.status === "solved" ? "dance" : "surprise"} />
            <div>
              <h3>{challenge.status === "solved" ? "Solved!" : challenge.status === "expired" ? "Time's up" : "Not this time"}</h3>
              {challenge.status === "solved" && <p>+{challenge.xpGranted ?? 0} XP, +{challenge.pointsGranted ?? 0} points. {challenge.solvedTotal} solved in all.</p>}
              {answerText && <p>The answer: <strong>{answerText}</strong></p>}
              {challenge.status !== "solved" && <p className="muted">A new mystery arrives tomorrow.</p>}
            </div>
          </div>
        )}
        {message && <p role="alert" className={styles.message}>{message}</p>}
      </div>
    </section>
  );
}

export function MysteryView({ initial, history: first }: { initial: MysteryChallenge | null; history: MysteryHistoryItem[] }) {
  const [challenge, setChallenge] = useState(initial);
  const [receivedAt, setReceivedAt] = useState(() => Date.now());
  const [history, setHistory] = useState(first);
  const [more, setMore] = useState(first.length >= PAGE);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const update = useCallback((next: MysteryChallenge) => {
    setChallenge(next);
    setReceivedAt(Date.now());
    setHistory((h) => h.map((x) => (x.id === next.id ? { ...x, status: next.status, xpGranted: next.xpGranted, pointsGranted: next.pointsGranted, ready: next.ready } : x)));
  }, []);

  const open = async () => {
    setBusy(true);
    setError(null);
    try {
      const next = await send<MysteryChallenge>("/api/community/mystery", {});
      update(next);
      setHistory((h) => (h.some((x) => x.id === next.id) ? h : [{ id: next.id, day: next.day, type: next.type, difficulty: next.difficulty, status: next.status, createdAt: new Date().toISOString(), bookTitle: next.bookTitle, xpGranted: null, pointsGranted: null, ready: false }, ...h]));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const loadMore = async () => {
    setBusy(true);
    setError(null);
    try {
      const page = await send<MysteryHistoryItem[]>(`/api/community/mystery/history?before=${encodeURIComponent(history.at(-1)?.createdAt ?? "")}`);
      setHistory((h) => [...h, ...page]);
      setMore(page.length >= PAGE);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const judge = async (id: string) => {
    setBusy(true);
    setError(null);
    try {
      const next = await send<MysteryChallenge>("/api/community/mystery/resolve", { id });
      setHistory((h) => h.map((x) => (x.id === id ? { ...x, status: next.status, xpGranted: next.xpGranted, pointsGranted: next.pointsGranted, ready: false } : x)));
      if (challenge?.id === id) update(next);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.container}>
      <header>
        <h1>Daily Mystery</h1>
        <p className="muted">One mystery a day, written from chapters you have already read. Hints help, but they lower the reward.</p>
      </header>

      {challenge ? (
        <Challenge challenge={challenge} receivedAt={receivedAt} onChange={update} />
      ) : (
        <EmptyState
          title="Today's mystery is waiting"
          description="BookieBee writes it from a chapter you've read, so it never spoils anything. It can take up to a minute."
          action={<button type="button" className="button" onClick={open} disabled={busy}>{busy ? "BookieBee is writing…" : "Open today's mystery"}</button>}
        />
      )}
      {error && !challenge && <p role="alert" className={styles.message}>{error}</p>}

      <section aria-labelledby="mystery-history">
        <h2 id="mystery-history" className={styles.sectionTitle}>Past mysteries</h2>
        {history.length === 0 ? (
          <p className="muted">Solve your first mystery and it will show up here.</p>
        ) : (
          <ul className={styles.history}>
            {history.map((h) => (
              <li key={h.id}>
                <span>{TYPE_LABEL[h.type]}{h.bookTitle ? ` · ${h.bookTitle}` : ""}</span>
                <span className="muted">
                  {STATUS[h.status]}
                  {h.status === "solved" ? `, +${h.xpGranted ?? 0} XP` : ""} · {new Date(h.createdAt).toLocaleDateString()}
                  {h.ready && (
                    <button type="button" className="button quiet" onClick={() => judge(h.id)} disabled={busy}>Did it come true?</button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
        {error && challenge && <p role="alert" className={styles.message}>{error}</p>}
        {more && <button type="button" className="button quiet" onClick={loadMore} disabled={busy}>Show older</button>}
      </section>
    </div>
  );
}
