"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Hearts } from "@/components/play/Hearts";
import { CountdownTimer } from "@/components/play/CountdownTimer";
import { RULES } from "@/lib/play/rules";
import type { PlayState } from "@/lib/play/types";
import type { Checked, Finished, GameKind, Started } from "@/lib/games/types";
import { send, type GameProps } from "../api";
import { GuessWord } from "../guess/GuessWord";
import { WordLadder } from "../ladder/WordLadder";
import { MemoryMatch } from "../memory/MemoryMatch";
import { GameShell } from "./GameShell";
import styles from "./shell.module.css";

interface Book {
  id: string;
  title: string;
  /** The chapter the reader is in. Games use only chapters the reader has reached. */
  chapter: number;
}

interface Props {
  book: Book | null;
  play: PlayState;
}

const GAMES: { id: GameKind; icon: string; name: string; about: string; rules: string; needsBook: boolean }[] = [
  { id: "memory", icon: "🃏", name: "Memory Match", needsBook: true, about: "Match terms from your chapter with what they mean.", rules: "Turn two cards at a time. A term and its meaning are a match. Find them all." },
  { id: "guess", icon: "💡", name: "Guess the Word", needsBook: true, about: "Guess a word from your chapter, one clue at a time.", rules: "Each wrong guess shows an easier clue. Guess the word before the clues run out." },
  { id: "ladder", icon: "🪜", name: "Word Ladder", needsBook: false, about: "Turn one word into another, one letter at a time.", rules: "Change one letter at a time. Every step must be a real word." },
];

type Stage =
  | { name: "menu"; message?: string }
  | { name: "loading"; game: GameKind }
  | { name: "playing"; started: Started }
  | { name: "claiming"; started: Started }
  | { name: "done"; started: Started; result: Finished; lifted: boolean }
  | { name: "lost"; started: Started };

export function GamesHub({ book, play }: Props) {
  const router = useRouter();
  const [stage, setStage] = useState<Stage>({ name: "menu" });
  const [lives, setLives] = useState(play.lives);

  async function begin(game: GameKind) {
    setStage({ name: "loading", game });
    try {
      const started = await send<Started>("start", { game, ...(book ? { bookId: book.id, chapter: book.chapter } : {}) });
      setStage({ name: "playing", started });
    } catch (error) {
      setStage({ name: "menu", message: (error as Error).message });
    }
  }

  async function won(started: Started, proof: object) {
    setStage({ name: "claiming", started });
    try {
      const result = await send<Finished>("finish", { game: started.game, session: started.session, ...proof });
      setLives(result.lives);
      setStage({ name: "done", started, result, lifted: play.locked && result.life });
      router.refresh();
    } catch (error) {
      setStage({ name: "menu", message: (error as Error).message });
    }
  }

  const back = () => setStage({ name: "menu" });
  const info = (id: GameKind) => GAMES.find((g) => g.id === id)!;
  const lock = play.locked && (
    <p className="notice" role="status">
      You&apos;re out of lives. Win a game to get one back and open your books again, or wait <CountdownTimer secondsLeft={play.secondsLeft} onDone={() => router.refresh()} />.
    </p>
  );

  if (stage.name === "loading" || stage.name === "claiming") {
    const game = info(stage.name === "loading" ? stage.game : stage.started.game);
    return (
      <GameShell title={game.name} icon={game.icon} rules={game.rules} lives={lives} onBack={back}>
        <p className={styles.busy} role="status">{stage.name === "loading" ? (game.needsBook ? "BookieBee is writing your puzzle…" : "Building your ladder…") : "Checking your win…"}</p>
      </GameShell>
    );
  }

  if (stage.name === "playing") {
    const { started } = stage;
    const game = info(started.game);
    const props = {
      check: (move: object) => send<Checked>("check", { ...move, session: started.session }),
      onWon: (proof: object) => void won(started, proof),
      onLost: () => setStage({ name: "lost", started }),
    };
    return (
      <GameShell title={game.name} icon={game.icon} rules={game.rules} lives={lives} onBack={back}>
        {started.game === "memory" && <MemoryMatch started={started} {...(props as Omit<GameProps<"memory">, "started">)} />}
        {started.game === "guess" && <GuessWord started={started} {...(props as Omit<GameProps<"guess">, "started">)} />}
        {started.game === "ladder" && <WordLadder started={started} {...(props as Omit<GameProps<"ladder">, "started">)} />}
      </GameShell>
    );
  }

  if (stage.name === "done" || stage.name === "lost") {
    const game = info(stage.started.game);
    const result = stage.name === "done" ? stage.result : null;
    return (
      <GameShell title={game.name} icon={game.icon} rules={game.rules} lives={lives} onBack={back}>
        <div className={styles.result} role="status">
          {result ? (
            <>
              <div className={styles.big} aria-hidden="true">🎉</div>
              <h2>You did it!</h2>
              {result.capped && <p>You&apos;ve won all the rewards for today. Come back tomorrow for more lives and XP.</p>}
              {!result.capped && result.life && <p>You won a life back. You have {result.lives} of {RULES.maxLives}.{result.xp > 0 ? ` +${result.xp} XP.` : ""}</p>}
              {!result.capped && !result.life && <p>Your lives are already full, so this one earned +{result.xp} XP.</p>}
              {stage.name === "done" && stage.lifted && <p>The lock is lifted. You can open your books again.</p>}
            </>
          ) : (
            <>
              <div className={styles.big} aria-hidden="true">🐝</div>
              <h2>Out of clues</h2>
              <p>That one got away. Try another puzzle.</p>
            </>
          )}
          <div className={styles.buttons}>
            <button className="button" onClick={() => void begin(stage.started.game)}>Play again</button>
            <button className="button quiet" onClick={back}>Back to games</button>
            {book && <Link className="button quiet" href={`/read/${book.id}`}>Back to reading</Link>}
          </div>
        </div>
      </GameShell>
    );
  }

  return (
    <>
      <section className={styles.hero}>
        <div>
          <h1>Win your hearts back</h1>
          <p>Play a short game. Each win can give you a life, up to {RULES.gameRewardsPerDay} wins a day.</p>
        </div>
        <div className={styles.lives}>
          <Hearts lives={lives} />
        </div>
      </section>
      {lock}
      {stage.message && <p className="error" role="alert">{stage.message}</p>}
      <ul className={styles.cards}>
        {GAMES.map((game) => {
          const closed = game.needsBook && !book;
          return (
            <li key={game.id} className={styles.game}>
              <div className={styles.icon} aria-hidden="true">{game.icon}</div>
              <h2>{game.name}</h2>
              <p>{game.about}</p>
              <p className={styles.reward}>♥ +1 life</p>
              <button className="button" disabled={closed} onClick={() => void begin(game.id)}>{closed ? "Needs a book" : "Play now"}</button>
            </li>
          );
        })}
      </ul>
      <p className={styles.note}>
        {book ? `Memory Match and Guess the Word use chapter ${book.chapter + 1} of ${book.title}. ` : "Add a book to your library to play Memory Match and Guess the Word. "}
        All games are in English, whatever language you read in. When your hearts are full, a win earns XP instead.
      </p>
    </>
  );
}
