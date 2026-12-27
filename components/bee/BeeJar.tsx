"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ThemeKey } from "@/lib/themes";
import { Bee, type BeeAction } from "./Bee";

interface Props {
  outfit: ThemeKey;
  /** True when the reader has sent the bee back to its jar. */
  home: boolean;
  onHome: (home: boolean) => void;
  onOpen: () => void;
  hidden: boolean;
}

const REACTIONS: BeeAction[] = ["flutter", "dance", "spin", "hearts"];
const SAY: Partial<Record<BeeAction, string>> = { surprise: "Hello there!", dance: "Dance party!", hearts: "Bee hugs!", sleep: "Zzz… dreaming about books" };
const SLEEP_AFTER = 30_000;
const SPARKS = ["s1", "s2", "s3", "s4"];

/** The bee makes its entrance once a visit, not at every chapter. */
let entered = false;

/** BookieBee beside the page. The lid of a honey jar pops off and the bee flies out. Tap the bee to ask it something. */
export function BeeJar({ outfit, home, onHome, onOpen, hidden }: Props) {
  const [stage, setStage] = useState<"jar" | "popping" | "out">(() => (entered && !home ? "out" : "jar"));
  const [action, setAction] = useState<BeeAction>("idle");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const inJar = home || stage === "jar";

  const act = useCallback((next: BeeAction, ms: number) => {
    clearTimeout(timer.current);
    setAction(next);
    timer.current = setTimeout(() => {
      setAction("idle");
      timer.current = setTimeout(() => setAction("sleep"), SLEEP_AFTER);
    }, ms);
  }, []);

  useEffect(() => {
    if (entered || home) return;
    const wait = setTimeout(() => setStage("popping"), 900);
    return () => clearTimeout(wait);
  }, [home]);

  useEffect(() => {
    if (stage !== "popping") return;
    const wait = setTimeout(() => {
      entered = true;
      setStage("out");
      act("surprise", 1800);
    }, 700);
    return () => clearTimeout(wait);
  }, [stage, act]);

  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <div className="bee-spot" hidden={hidden}>
      {inJar || stage === "popping" ? (
        <button type="button" className="jar" data-popping={(!inJar && stage === "popping") || undefined} aria-label="Call BookieBee out of the jar" onClick={() => { onHome(false); setStage("popping"); }}>
          <i className="lid" /><i className="glass" /><i className="honey" /><i className="tag" />
        </button>
      ) : (
        <>
          {SAY[action] && <p className="bee-bubble" aria-hidden="true">{SAY[action]}</p>}
          <span className="sparks" aria-hidden="true">{SPARKS.map((s) => <i key={s} className={s}>✦</i>)}</span>
          <button type="button" className="bee-button" onClick={onOpen} onPointerEnter={() => act(REACTIONS[Math.floor(Math.random() * REACTIONS.length)], 2000)}>
            <Bee outfit={outfit} size={52} action={action} />Ask BookieBee
          </button>
          <button type="button" className="bee-home" aria-label="Send BookieBee back to the jar" title="Back to the jar" onClick={() => { onHome(true); setStage("jar"); }}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d="M7 3h10v4H7ZM6 7h12l1.5 4v8a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2v-8ZM5 13h14" /></svg>
          </button>
        </>
      )}
    </div>
  );
}
