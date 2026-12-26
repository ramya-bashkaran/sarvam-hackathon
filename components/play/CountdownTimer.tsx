"use client";
import { useEffect, useRef, useState } from "react";
import { formatCountdown } from "@/lib/play/rules";
import styles from "./play.module.css";

interface Props {
  /** Seconds left, as the server counted them. The browser's clock is only used to count down from here. */
  secondsLeft: number;
  /** Called once when the time is up. */
  onDone: () => void;
  className?: string;
}

export function CountdownTimer({ secondsLeft, onDone, className }: Props) {
  const [left, setLeft] = useState(secondsLeft);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });

  useEffect(() => {
    const end = Date.now() + secondsLeft * 1000;
    let finished = false;
    const tick = () => {
      const now = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setLeft(now);
      if (now === 0 && !finished) {
        finished = true;
        clearInterval(timer);
        done.current();
      }
    };
    const timer = setInterval(tick, 1000);
    tick();
    return () => clearInterval(timer);
  }, [secondsLeft]);

  return <span role="timer" className={`${styles.timer} ${className ?? ""}`}>{formatCountdown(left)}</span>;
}
