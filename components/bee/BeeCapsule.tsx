"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { THEMES, type ThemeKey } from "@/lib/themes";
import { Bee, type BeeAction } from "./Bee";

interface Props {
  outfit?: ThemeKey;
  onOpen: () => void;
}

type Stage = "docked" | "shaking" | "out";

const REACTIONS: BeeAction[] = ["flutter", "dance", "spin", "hearts", "surprise"];
const SAY: Partial<Record<BeeAction, string>> = {
  flutter: "Bzzz!",
  dance: "Dance party!",
  spin: "Wheee!",
  hearts: "Sending you bee hugs!",
  surprise: "Oh! Hello there!",
  sleep: "Zzz… dreaming about books",
};
const SLEEP_AFTER = 18000;
const SPARKLES = [
  { id: "s1", tx: "-26px", ty: "-34px" },
  { id: "s2", tx: "30px", ty: "-24px" },
  { id: "s3", tx: "-30px", ty: "20px" },
  { id: "s4", tx: "26px", ty: "30px" },
];

/** BookieBee in the reader. A capsule shakes, pops open and the bee flies out. Tap the bee to ask it a question. */
export function BeeCapsule({ outfit = "general", onOpen }: Props) {
  const [stage, setStage] = useState<Stage>("docked");
  const [bursting, setBursting] = useState(false);
  const [action, setAction] = useState<BeeAction>("idle");
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const actionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stageTimers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const later = useCallback((run: () => void, ms: number) => {
    stageTimers.current.push(setTimeout(run, ms));
  }, []);

  const restartSleepTimer = useCallback(() => {
    if (idleTimer.current) clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => setAction("sleep"), SLEEP_AFTER);
  }, []);

  const summon = useCallback(() => {
    setStage("shaking");
    later(() => {
      setStage("out");
      setBursting(true);
      setAction("surprise");
      restartSleepTimer();
      later(() => {
        setAction("flutter");
        later(() => setAction("idle"), 1200);
      }, 700);
      later(() => setBursting(false), 1300);
    }, 900);
  }, [later, restartSleepTimer]);

  // The capsule drops in when the reader opens, then pops open by itself.
  useEffect(() => {
    later(summon, 800);
    const timers = stageTimers.current;
    return () => {
      timers.forEach(clearTimeout);
      if (idleTimer.current) clearTimeout(idleTimer.current);
      if (actionTimer.current) clearTimeout(actionTimer.current);
    };
  }, [later, summon]);

  useEffect(() => {
    const onUserActivity = () => {
      setAction((prev) => (prev === "sleep" ? "idle" : prev));
      if (idleTimer.current) restartSleepTimer();
    };
    window.addEventListener("pointerdown", onUserActivity, { passive: true });
    window.addEventListener("keydown", onUserActivity, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", onUserActivity);
      window.removeEventListener("keydown", onUserActivity);
    };
  }, [restartSleepTimer]);

  function react(e: React.SyntheticEvent) {
    e.stopPropagation();
    restartSleepTimer();
    const next = REACTIONS[Math.floor(Math.random() * REACTIONS.length)];
    setAction(next);
    if (actionTimer.current) clearTimeout(actionTimer.current);
    actionTimer.current = setTimeout(() => setAction("idle"), 2000);
  }

  function sendHome() {
    if (idleTimer.current) clearTimeout(idleTimer.current);
    if (actionTimer.current) clearTimeout(actionTimer.current);
    setBursting(false);
    setAction("idle");
    setStage("docked");
  }

  const say = stage === "out" ? SAY[action] : undefined;

  return (
    <div className={`bee-capsule-widget stage-${stage}`}>
      {bursting && (
        <div className="bee-burst-effect" aria-hidden="true">
          <div className="burst-ring" />
          {SPARKLES.map(({ id, tx, ty }) => (
            <span key={id} className={`burst-sparkle ${id}`} style={{ "--tx": tx, "--ty": ty } as React.CSSProperties}>✦</span>
          ))}
          <div className="pokeball-ghost">
            <i className="top" />
            <i className="bottom" />
          </div>
        </div>
      )}

      {stage === "out" ? (
        <div className="bee-floating-hub">
          {say && <p className="bee-bubble" role="status">{say}</p>}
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
          <button type="button" className="bee-home-btn" onClick={sendHome} title="Send BookieBee home" aria-label="Send BookieBee home">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
              <path d="M3 11 12 4l9 7v9h-6v-6H9v6H3Z" />
            </svg>
          </button>
        </div>
      ) : (
        <button
          type="button"
          className={`pokeball ${stage === "shaking" ? "is-shaking" : ""}`}
          onClick={summon}
          disabled={stage === "shaking"}
          title="Summon BookieBee"
          aria-label="Summon BookieBee"
        >
          <span className="pokeball-top" />
          <span className="pokeball-bottom" />
          <span className="pokeball-button" />
        </button>
      )}
    </div>
  );
}
