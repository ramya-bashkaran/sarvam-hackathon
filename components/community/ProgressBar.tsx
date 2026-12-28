import styles from "./ProgressBar.module.css";

interface Props {
  value: number;
  max: number;
  label?: string;
  showPercent?: boolean;
}

export function ProgressBar({ value, max, label, showPercent = false }: Props) {
  const percent = max > 0 ? Math.min(100, Math.max(0, Math.round((value / max) * 100))) : 0;

  return (
    <div className={styles.wrapper}>
      {(label || showPercent) && (
        <div className={styles.info}>
          {label && <span className={styles.label}>{label}</span>}
          {showPercent && <span className={styles.percent}>{percent}%</span>}
        </div>
      )}
      <div
        className={styles.track}
        role="progressbar"
        aria-valuenow={value}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-label={label ?? "Progress"}
      >
        <div className={styles.fill} style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}
