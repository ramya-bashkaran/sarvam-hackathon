import { Hearts } from "@/components/play/Hearts";
import styles from "./shell.module.css";

interface Props {
  title: string;
  icon: string;
  rules: string;
  lives: number;
  onBack: () => void;
  children: React.ReactNode;
}

/** The frame every game shares: title, hearts, rules and a way back. */
export function GameShell({ title, icon, rules, lives, onBack, children }: Props) {
  return (
    <section className={styles.window} aria-labelledby="game-title">
      <div className={styles.top}>
        <button type="button" className="button quiet" onClick={onBack}>Back to games</button>
        <Hearts lives={lives} />
      </div>
      <div className={styles.heading}>
        <div className={styles.big} aria-hidden="true">{icon}</div>
        <h1 id="game-title">{title}</h1>
        <p>{rules}</p>
      </div>
      {children}
    </section>
  );
}
