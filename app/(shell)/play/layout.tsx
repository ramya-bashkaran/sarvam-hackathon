import { ArcadeHeader } from "@/components/play/ArcadeHeader";
import styles from "@/components/play/ArcadeHeader.module.css";
import { getPlayStatus } from "@/lib/play/status";
import { LIVES_FROM_GAMES, MAX_LIVES } from "@/lib/play/types";

export default async function PlayLayout({ children }: { children: React.ReactNode }) {
  const status = await getPlayStatus();
  return (
    <>
      <ArcadeHeader lives={status.lives} />
      {children}
      <p className={styles.note}>
        Each game gives one bonus life, up to {LIVES_FROM_GAMES} a day ({MAX_LIVES} lives at most).
      </p>
    </>
  );
}
