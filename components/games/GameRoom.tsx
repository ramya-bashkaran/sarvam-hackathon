"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Bee } from "@/components/bee/Bee";
import { Glyph } from "@/components/Glyph";
import { Lives } from "@/components/play/Lives";
import { ABOUT, type Game, type GameKind, type Won } from "@/lib/games/types";
import { GAME_DISPLAY } from "./gameDisplay";
import { Builder } from "./Builder";
import { Equation } from "./Equation";
import { Guess } from "./Guess";
import { Honey } from "./Honey";
import { Ladder } from "./Ladder";
import { Match } from "./Match";
import { NumberGame } from "./NumberGame";
import { Reflex } from "./Reflex";
import styles from "./GameRoom.module.css";

interface Props {
  kind: GameKind;
  bookId?: string;
  chapter?: number;
  preferred: "en" | "ta";
}

interface Sparkle {
  id: number;
  symbol: string;
  left: string;
  top: string;
  x: string;
}

const BURST_SYMBOLS = ["✦", "✧", "♥"];

/** Sets up a game, then shows it and how it ended. */
export function GameRoom({ kind, bookId, chapter, preferred }: Props) {
  const about = ABOUT[kind];
  const display = GAME_DISPLAY[kind];
  const router = useRouter();
  const [language, setLanguage] = useState(preferred);
  const [game, setGame] = useState<Game | null>(null);
  const [end, setEnd] = useState<Won | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [toastMessage, setToastMessage] = useState("");
  const [sparkles, setSparkles] = useState<Sparkle[]>([]);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const work = useRef<AbortController | null>(null);
  const result = useRef<HTMLHeadingElement>(null);

  useEffect(() => () => work.current?.abort(), []);

  useEffect(() => {
    if (end) result.current?.focus();
  }, [end]);

  function handleEnd(won: Won) {
    setEnd(won);
    if (won.life) {
      setToastMessage("A heart has been restored!");
      router.refresh();

      const items: Sparkle[] = Array.from({ length: 14 }, (_, i) => ({
        id: Date.now() + i,
        symbol: BURST_SYMBOLS[i % BURST_SYMBOLS.length],
        left: `${35 + Math.random() * 30}%`,
        top: `${45 + Math.random() * 20}%`,
        x: `${Math.round(Math.random() * 240 - 120)}px`,
      }));
      setSparkles(items);
      setTimeout(() => setSparkles([]), 1100);
      setTimeout(() => setToastMessage(""), 2600);
    }
  }

  async function start() {
    setBusy(true);
    setProblem("");
    work.current = new AbortController();
    const { signal } = work.current;
    try {
      const response = await fetch("/api/games", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, bookId, chapter, language }),
        signal,
      });
      const body = await response.json().catch(() => null);
      if (response.ok) {
        setGame(body);
        setEnd(null);
      } else {
        setProblem(body?.message ?? "We couldn't set up the game. Try again.");
      }
    } catch {
      if (!signal.aborted) {
        setProblem("We couldn't reach Readora. Check your connection and try again.");
      }
    }
    if (!signal.aborted) setBusy(false);
  }

  const others = about.words ? `/play?book=${bookId}&chapter=${chapter}` : "/play";

  function handleBackClick(e: React.MouseEvent) {
    if (game && !end) {
      e.preventDefault();
      setConfirmLeave(true);
    }
  }

  function handleDiscard() {
    setConfirmLeave(false);
    setGame(null);
    router.push(others);
  }

  return (
    <div className={styles.container}>
      <div className={styles.topBar}>
        <h1>{about.name}</h1>
        {game && !end ? (
          <button
            type="button"
            onClick={handleBackClick}
            className={styles.backLink}
            aria-label="Leave game"
          >
            ← All games
          </button>
        ) : (
          <Link href={others} className={styles.backLink}>
            ← All games
          </Link>
        )}
      </div>

      <div className={styles.frame}>
        {!game && !end && (
          <div className={styles.startCard}>
            <div className={styles.heading}>
              <div
                className={styles.bigIcon}
                style={{ background: display.tileBg, color: display.tileColor }}
                aria-hidden="true"
              >
                {display.icon}
              </div>
              <h2 className={styles.gameTitle}>{about.name}</h2>
              <p className={styles.gameHow}>{about.how}</p>
            </div>

            {about.words && (
              <label className={styles.languagePicker}>
                <span>Meanings and clues in</span>
                <select
                  value={language}
                  disabled={busy}
                  onChange={(e) => setLanguage(e.target.value as "en" | "ta")}
                >
                  <option value="en">English</option>
                  <option value="ta" lang="ta">
                    தமிழ் (Tamil)
                  </option>
                </select>
              </label>
            )}

            {problem && (
              <p className="error" role="alert">
                {problem}
              </p>
            )}

            <button
              className={styles.primaryBtn}
              disabled={busy}
              onClick={() => void start()}
            >
              {busy ? "Setting up…" : "Start game →"}
            </button>

            {about.words && busy && (
              <p className="muted small" role="status">
                BookieBee is picking words from your chapter. This can take half a minute the first time.
              </p>
            )}
          </div>
        )}

        {end && (
          <section className={styles.resultCard}>
            <Bee outfit="general" size={96} action={end.won ? "dance" : "sleep"} />
            <h2 ref={result} tabIndex={-1} className={styles.resultTitle}>
              {end.won ? "You won!" : "Not this time"}
            </h2>
            <p className={styles.resultText}>
              {end.xp > 0 && <strong>+{end.xp} XP. </strong>}
              {end.life
                ? "You won back a life!"
                : end.won
                  ? end.lives === 5
                    ? "All your lives are full."
                    : "You've won back all the lives you can today. The rest return tomorrow morning."
                  : about.words
                    ? "Look over the words, then have another go."
                    : "Have another go. A new one is ready."}
            </p>

            {end.life && (
              <div className={styles.rewardBadge} aria-hidden="true">
                <Glyph name="heart" size={22} filled />
                <span>+1 Life Restored</span>
              </div>
            )}

            <Lives left={end.lives} size={28} />

            {problem && (
              <p className="error" role="alert">
                {problem}
              </p>
            )}

            <div className={styles.buttonRow}>
              <button
                className={styles.primaryBtn}
                disabled={busy}
                onClick={() => void start()}
              >
                {busy ? "Setting up…" : "Play again"}
              </button>
              {bookId ? (
                <Link className={styles.secondaryBtn} href={`/read/${bookId}?chapter=${chapter}`}>
                  Back to the book
                </Link>
              ) : (
                <Link className={styles.secondaryBtn} href="/play">
                  All games
                </Link>
              )}
            </div>
          </section>
        )}

        {game && !end && (
          <>
            {game.kind === "match" && <Match key={game.id} game={game} onEnd={handleEnd} />}
            {game.kind === "guess" && <Guess key={game.id} game={game} onEnd={handleEnd} />}
            {game.kind === "ladder" && <Ladder key={game.id} game={game} onEnd={handleEnd} />}
            {game.kind === "number" && <NumberGame key={game.id} game={game} onEnd={handleEnd} />}
            {game.kind === "equation" && <Equation key={game.id} game={game} onEnd={handleEnd} />}
            {game.kind === "builder" && <Builder key={game.id} game={game} onEnd={handleEnd} />}
            {game.kind === "honey" && <Honey key={game.id} game={game} onEnd={handleEnd} />}
            {game.kind === "reflex" && <Reflex key={game.id} game={game} onEnd={handleEnd} />}
          </>
        )}
      </div>

      {confirmLeave && (
        <div className={styles.modalOverlay} role="dialog" aria-modal="true" aria-labelledby="leave-title">
          <div className={styles.modalWindow}>
            <h2 id="leave-title" className={styles.modalTitle}>
              Leave this game?
            </h2>
            <p className={styles.modalText}>
              Your current puzzle progress will be discarded.
            </p>
            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.continueBtn}
                onClick={() => setConfirmLeave(false)}
              >
                Continue playing
              </button>
              <button
                type="button"
                className={styles.discardBtn}
                onClick={handleDiscard}
              >
                Discard & leave
              </button>
            </div>
          </div>
        </div>
      )}

      {toastMessage && (
        <div className={styles.toast} role="status" aria-live="polite">
          {toastMessage}
        </div>
      )}

      {sparkles.map((s) => (
        <span
          key={s.id}
          className={styles.sparkle}
          style={{ left: s.left, top: s.top, "--x": s.x } as CSSProperties}
          aria-hidden="true"
        >
          {s.symbol}
        </span>
      ))}
    </div>
  );
}
