"use client";
import { useEffect, useRef, useState } from "react";
import { THEMES, type ThemeKey } from "@/lib/themes";
import { Bee, type BeeAction } from "./Bee";

interface Props {
  outfit?: ThemeKey;
  onOpen: () => void;
}

const REACTIONS: BeeAction[] = ["flutter", "dance", "spin", "hearts", "surprise"];

/** An interactive BookieBee capsule in the reader. Summons the bee with a burst, reacts to taps, falls asleep when idle. */
export function BeeCapsule({ outfit = "general", onOpen }: Props) {
  const [summoned, setSummoned] = useState(true);
  const [bursting, setBursting] = useState(false);
  const [action, setAction] = useState<BeeAction>("idle");
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const actionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    idleTimer.current = setTimeout(() => {
      setAction("sleep");
    }, 18000);

    const onUserActivity = () => {
      if (idleTimer.current) clearTimeout(idleTimer.current);
      setAction((prev) => (prev === "sleep" ? "idle" : prev));
      idleTimer.current = setTimeout(() => {
        setAction("sleep");
      }, 18000);
    };

    window.addEventListener("pointerdown", onUserActivity, { passive: true });
    window.addEventListener("keydown", onUserActivity, { passive: true });
    return () => {
      if (idleTimer.current) clearTimeout(idleTimer.current);
      if (actionTimer.current) clearTimeout(actionTimer.current);
      window.removeEventListener("pointerdown", onUserActivity);
      window.removeEventListener("keydown", onUserActivity);
    };
  }, []);

  function summon() {
    setBursting(true);
    setSummoned(true);
    setAction("surprise");
    if (idleTimer.current) clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => setAction("sleep"), 18000);
    setTimeout(() => {
      setBursting(false);
      setAction("flutter");
      setTimeout(() => setAction("idle"), 1200);
    }, 700);
  }

  function react(e: React.MouseEvent) {
    e.stopPropagation();
    if (idleTimer.current) clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => setAction("sleep"), 18000);
    if (!summoned) {
      summon();
      return;
    }
    const next = REACTIONS[Math.floor(Math.random() * REACTIONS.length)];
    setAction(next);
    if (actionTimer.current) clearTimeout(actionTimer.current);
    actionTimer.current = setTimeout(() => {
      setAction("idle");
    }, 2000);
  }

  return (
    <div className={`bee-capsule-widget ${summoned ? "is-summoned" : "is-docked"}`}>
      {bursting && (
        <div className="bee-burst-effect" aria-hidden="true">
          <div className="burst-ring" />
          <div className="burst-sparkle s1">✨</div>
          <div className="burst-sparkle s2">⭐</div>
          <div className="burst-sparkle s3">✨</div>
          <div className="burst-sparkle s4">⭐</div>
        </div>
      )}

      {summoned ? (
        <div className="bee-floating-hub">
          <button
            type="button"
            className="bee-summoned-btn"
            onClick={onOpen}
            onPointerEnter={react}
            title={`Ask BookieBee (${THEMES[outfit].name})`}
            aria-label={`Ask BookieBee (${THEMES[outfit].name})`}
          >
            <Bee outfit={outfit} size={54} action={action} />
            <span className="bee-btn-text">Ask BookieBee</span>
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="bee-capsule-orb"
          onClick={summon}
          title="Summon BookieBee"
          aria-label="Summon BookieBee"
        >
          <div className="capsule-glass">
            <span className="capsule-icon">🐝</span>
          </div>
          <span className="capsule-pulse" />
        </button>
      )}
    </div>
  );
}
