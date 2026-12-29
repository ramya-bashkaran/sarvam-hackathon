import { lessonBlocks } from "@/lib/tutor/lesson";
import styles from "./LessonText.module.css";

/** Professor Bee's words with headings, lists and bold. Everything is text, never HTML from the model. */
export function LessonText({ children }: { children: string }) {
  return (
    <div className={styles.lesson}>
      {lessonBlocks(children).map(({ kind, mark, parts }, i) => (
        <p key={i} className={styles[kind]}>
          {mark && <span className={styles.mark}>{mark}</span>}
          <span>{parts.map((part, j) => (part.bold ? <strong key={j}>{part.text}</strong> : part.text))}</span>
        </p>
      ))}
    </div>
  );
}
