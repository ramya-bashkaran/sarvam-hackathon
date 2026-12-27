"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { soundOn } from "@/components/reader/useSettings";
import { tone } from "@/components/shell/audio";
import type { BeeAction } from "./Bee";

type Play = "dance" | "sing" | "fly" | "spin" | "hearts" | "sleep" | "hide";

const PLAYS: Play[] = ["dance", "sing", "fly", "spin", "hearts", "sleep", "hide"];
/** How long each one lasts, in milliseconds. */
const LASTS: Record<Play, number> = { dance: 2600, sing: 2500, fly: 1800, spin: 650, hearts: 2200, sleep: 2500, hide: 850 };
const SAY: Record<Play, string[]> = {
  dance: ["Look at my moves!", "Bzz bzz boogie!", "Am I a good dancer?"],
  sing: ["La la laaa!", "Bzzzzzz!", "My favourite song!"],
  fly: ["Catch me if you can!", "Wheeeee!", "I'll be right back!"],
  spin: ["Round and round!", "Ta-da!", "I'm getting dizzy!"],
  hearts: ["Sending you bee hugs!", "You're my favourite reader!", "Mwah!"],
  sleep: ["Just a tiny nap...", "Zzzzz...", "Wake me for story time!"],
  hide: ["You can't find me!", "Peekaboo!", "Hehe!"],
};
const IDLE_EVERY = 11_000;

const buzz = () => { tone(220, 0.12, 0.025, "sawtooth"); tone(300, 0.12, 0.02, "sawtooth", 0.12); };
const sparkle = () => [880, 1100, 1320].forEach((pitch, i) => tone(pitch, 0.16, 0.025, "sine", i * 0.09));
const song = () => [523, 659, 784, 659, 880, 784, 659].forEach((pitch, i) => tone(pitch, 0.22, 0.035, "sine", i * 0.22));

/** The sound for each play. Silent when the reader has turned sound off. */
function sound(play: Play) {
  if (!soundOn()) return;
  if (play === "dance" || play === "fly") buzz();
  else if (play === "sing") song();
  else if (play === "hide") tone(500, 0.12, 0.025);
  else if (play !== "sleep") sparkle();
}

const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)];

/**
 * What a bee does when it is hovered or tapped: dance, sing, fly off, spin, blow kisses, nap or hide, and say a word.
 * `wander` also lets it play by itself now and then, unless the reader likes things still.
 */
export function useBeePlay(wander: boolean) {
  const [played, setPlayed] = useState<BeeAction>("idle");
  const [said, setSaid] = useState("");
  const [show, setShow] = useState(false);
  const busy = useRef(false);
  const last = useRef<Play | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const later = useCallback((run: () => void, ms: number) => {
    timers.current.push(setTimeout(run, ms));
  }, []);

  const say = useCallback((text: string) => {
    setSaid(text);
    setShow(true);
    later(() => setShow(false), 2200);
  }, [later]);

  const play = useCallback((next?: Play) => {
    if (busy.current) return;
    busy.current = true;
    const chosen = next ?? pick(PLAYS.filter((p) => p !== last.current));
    last.current = chosen;
    setPlayed(chosen);
    say(pick(SAY[chosen]));
    sound(chosen);
    later(() => {
      setPlayed("idle");
      busy.current = false;
      if (chosen === "fly") { say("I'm back! Did you miss me?"); if (soundOn()) sparkle(); }
      if (chosen === "sleep") say("Good morning!");
      if (chosen === "hide") { say("Peekaboo!"); if (soundOn()) sparkle(); }
    }, LASTS[chosen]);
  }, [later, say]);

  useEffect(() => {
    const pending = timers.current;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    const every = wander
      ? setInterval(() => {
          if (!busy.current && !still.matches && Math.random() < 0.4) play(pick<Play>(["dance", "sing", "hearts", "spin"]));
        }, IDLE_EVERY)
      : undefined;
    return () => {
      clearInterval(every);
      pending.forEach(clearTimeout);
    };
  }, [wander, play]);

  return { played, said, show, play: () => play() };
}
