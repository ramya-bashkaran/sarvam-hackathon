"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CountdownTimer } from "./CountdownTimer";
import { Hearts } from "./Hearts";
import styles from "./play.module.css";

/** A short reminder that the lock is on. The page reads the state again when the time is up. */
export function LockNote({ secondsLeft, where }: { secondsLeft: number; where: "reader" | "home" }) {
  const router = useRouter();
  return (
    <div className={`notice ${styles.note}`} role="status">
      <Hearts lives={0} />
      <p>
        {where === "reader" ? "You're out of lives. You can keep reading this chapter. Other chapters open in " : "You're out of lives. Books and quizzes open again in "}
        <CountdownTimer secondsLeft={secondsLeft} onDone={() => router.refresh()} />.
      </p>
      <Link href="/play">Play a game to win a life</Link>
    </div>
  );
}
