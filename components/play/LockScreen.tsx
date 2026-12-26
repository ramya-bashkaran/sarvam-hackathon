"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bee } from "@/components/bee/Bee";
import { themeStyle, type ThemeKey } from "@/lib/themes";
import { CountdownTimer } from "./CountdownTimer";
import { Hearts } from "./Hearts";
import styles from "./play.module.css";

interface Props {
  secondsLeft: number;
  /** Where the reader was when the lives ran out. */
  resumeHref: string | null;
  outfit?: ThemeKey;
}

/** Shown in place of a book or chapter that the lock keeps closed. */
export function LockScreen({ secondsLeft, resumeHref, outfit = "general" }: Props) {
  const router = useRouter();
  return (
    <div className={styles.lock} data-theme={outfit} style={themeStyle(outfit)}>
      <section className={styles.card} aria-labelledby="lock-title">
        <Bee outfit={outfit} size={96} />
        <h1 id="lock-title">Out of lives for now</h1>
        <Hearts lives={0} />
        <p>You can keep reading the chapter you were in. Other chapters, other books and quizzes stay closed until the timer ends.</p>
        <p className={styles.muted}>Opens again in</p>
        <CountdownTimer secondsLeft={secondsLeft} onDone={() => router.refresh()} className={styles.count} />
        <p>A mini-game wins a life back sooner and lifts the lock.</p>
        <div className={styles.buttons}>
          <Link className="button" href="/play">Play a mini-game</Link>
          {resumeHref && <Link className="button quiet" href={resumeHref}>Back to your chapter</Link>}
          <Link className="button quiet" href="/home">Home</Link>
        </div>
      </section>
    </div>
  );
}
