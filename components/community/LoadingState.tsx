import { Bee } from "@/components/bee/Bee";
import styles from "./State.module.css";

export function LoadingState({ message = "BookieBee is loading..." }: { message?: string }) {
  return (
    <div className={styles.state}>
      <Bee outfit="general" size={80} action="spin" />
      <p className="muted">{message}</p>
    </div>
  );
}
