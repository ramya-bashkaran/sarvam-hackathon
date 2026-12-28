import { getPlayStatus } from "@/lib/play/status";
import { LIVES_FROM_GAMES, MAX_LIVES } from "@/lib/play/types";
import { ArcadeHeader } from "./ArcadeHeader";
import styles from "./ArcadeHeader.module.css";

/** What every games page has around it. It isn't a layout, because a layout that reads the lives would hold back the loading screen. */
export async function Arcade({ children }: { children: React.ReactNode }) {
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
