import type { ReactNode } from "react";
import { Bee } from "@/components/bee/Bee";
import styles from "./State.module.css";

interface Props {
  title: string;
  description: string;
  action?: ReactNode;
}

export function EmptyState({ title, description, action }: Props) {
  return (
    <div className={styles.state}>
      <Bee outfit="general" size={80} action="flutter" />
      <h3>{title}</h3>
      <p>{description}</p>
      {action && <div className={styles.action}>{action}</div>}
    </div>
  );
}
