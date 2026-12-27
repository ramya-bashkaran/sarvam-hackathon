import { MAX_LIVES } from "@/lib/play/types";
import { Lives } from "./Lives";
import styles from "./ArcadeHeader.module.css";

/** Games header strip: the current lives. */
export function ArcadeHeader({ lives }: { lives: number }) {
  return (
    <header className={styles.header}>
      <div className={styles.livesPill}>
        <Lives left={lives} size={15} />
        <span className={styles.livesText} aria-hidden="true">
          {lives} / {MAX_LIVES}
        </span>
      </div>
    </header>
  );
}
