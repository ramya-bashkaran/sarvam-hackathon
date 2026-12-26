import { RULES } from "@/lib/play/rules";
import styles from "./play.module.css";

/** The reader's lives as hearts. A screen reader hears one sentence, not three pictures. */
export function Hearts({ lives }: { lives: number }) {
  return (
    <span className={styles.hearts} role="img" aria-label={`${lives} of ${RULES.maxLives} lives`}>
      {Array.from({ length: RULES.maxLives }, (_, i) => (
        <svg key={i} className={`${styles.heart} ${i < lives ? styles.full : styles.empty}`} viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 21s-8-4.9-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 6.1-8 11-8 11z" />
        </svg>
      ))}
    </span>
  );
}
