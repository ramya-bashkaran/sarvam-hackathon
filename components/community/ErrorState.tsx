import type { ReactNode } from "react";
import { Bee } from "@/components/bee/Bee";
import styles from "./State.module.css";

interface Props {
  title?: string;
  message?: string;
  action?: ReactNode;
}

export function ErrorState({ title = "Something went wrong", message = "BookieBee couldn't load this right now.", action }: Props) {
  return (
    <div className={styles.state}>
      <Bee outfit="horror" size={80} action="sleep" />
      <h3>{title}</h3>
      <p>{message}</p>
      {action && <div className={styles.action}>{action}</div>}
    </div>
  );
}
