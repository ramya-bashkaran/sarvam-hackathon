"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Bee } from "@/components/bee/Bee";
import { Lives } from "@/components/play/Lives";
import { ABOUT, type Game, type GameKind, type Won } from "@/lib/games/types";
import { Builder } from "./Builder";
import { Equation } from "./Equation";
import { Guess } from "./Guess";
import { Ladder } from "./Ladder";
import { Match } from "./Match";
import { NumberGame } from "./NumberGame";

interface Props {
  kind: GameKind;
  bookId?: string;
  chapter?: number;
  preferred: "en" | "ta";
}

/** Sets up a game, then shows it and how it ended. */
export function GameRoom({ kind, bookId, chapter, preferred }: Props) {
  const about = ABOUT[kind];
  const [language, setLanguage] = useState(preferred);
  const [game, setGame] = useState<Game | null>(null);
  const [end, setEnd] = useState<Won | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const work = useRef<AbortController | null>(null);
  const result = useRef<HTMLHeadingElement>(null);

  useEffect(() => () => work.current?.abort(), []);
  useEffect(() => { if (end) result.current?.focus(); }, [end]);

  async function start() {
    setBusy(true);
    setProblem("");
    work.current = new AbortController();
    const { signal } = work.current;
    try {
      const response = await fetch("/api/games", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, bookId, chapter, language }), signal,
      });
      const body = await response.json().catch(() => null);
      if (response.ok) {
        setGame(body);
        setEnd(null);
      } else setProblem(body?.message ?? "We couldn't set up the game. Try again.");
    } catch {
      if (!signal.aborted) setProblem("We couldn't reach Readora. Check your connection and try again.");
    }
    if (!signal.aborted) setBusy(false);
  }

  const others = about.words ? `/play?book=${bookId}&chapter=${chapter}` : "/play";
  return (
    <>
      <div className="row spread"><h1>{about.name}</h1><Link href={others}>All games</Link></div>
      {!game && (
        <div className="card stack">
          <p>{about.how}</p>
          {about.words && (
            <label>
              Meanings and clues in
              <select value={language} disabled={busy} onChange={(e) => setLanguage(e.target.value as "en" | "ta")}>
                <option value="en">English</option>
                <option value="ta" lang="ta">தமிழ் (Tamil)</option>
              </select>
            </label>
          )}
          {problem && <p className="error" role="alert">{problem}</p>}
          <button className="button" disabled={busy} onClick={() => void start()}>{busy ? "Setting up…" : "Start"}</button>
          {about.words && busy && <p className="muted small" role="status">BookieBee is picking words from your chapter. This can take half a minute the first time.</p>}
        </div>
      )}
      {end && (
        <section className="card stack">
          <Bee outfit="general" size={96} />
          <h2 ref={result} tabIndex={-1}>{end.won ? "You won!" : "Not this time"}</h2>
          <p>
            {end.xp > 0 && <strong>+{end.xp} XP. </strong>}
            {end.life ? "You won back a life." : end.won ? (end.lives === 5 ? "All your lives are full." : "You've won back all the lives you can today. The rest return tomorrow morning.") : about.words ? "Look over the words, then have another go." : "Have another go. A new one is ready."}
          </p>
          <Lives left={end.lives} size={26} />
          {problem && <p className="error" role="alert">{problem}</p>}
          <button className="button" disabled={busy} onClick={() => void start()}>{busy ? "Setting up…" : "Play again"}</button>
          {bookId && <Link className="button quiet" href={`/read/${bookId}?chapter=${chapter}`}>Back to the book</Link>}
        </section>
      )}
      {game?.kind === "match" && <Match key={game.id} game={game} onEnd={setEnd} />}
      {game?.kind === "guess" && <Guess key={game.id} game={game} onEnd={setEnd} />}
      {game?.kind === "ladder" && <Ladder key={game.id} game={game} onEnd={setEnd} />}
      {game?.kind === "number" && <NumberGame key={game.id} game={game} onEnd={setEnd} />}
      {game?.kind === "equation" && <Equation key={game.id} game={game} onEnd={setEnd} />}
      {game?.kind === "builder" && <Builder key={game.id} game={game} onEnd={setEnd} />}
    </>
  );
}
