import { lessonBlocks } from "@/lib/tutor/lesson";
import styles from "./LessonText.module.css";

/** Professor Bee's words with headings, lists, bold and diagrams. Everything is text, never HTML from the model. */
export function LessonText({ children }: { children: string }) {
  return (
    <div className={styles.lesson}>
      {lessonBlocks(children).map(({ kind, mark, parts }, i) => kind === "drawn" ? (
        // It can be wider than a phone, so it scrolls by itself, also with the arrow keys.
        <pre key={i} className={styles.drawn} tabIndex={0} role="group" aria-label="Diagram">{parts[0].text}</pre>
      ) : (
        <p key={i} className={styles[kind]}>
          {mark && <span className={styles.mark}>{mark}</span>}
          <span>{parts.map((part, j) => (part.bold ? <strong key={j}>{part.text}</strong> : part.text))}</span>
        </p>
      ))}
    </div>
  );
}
