"use client";
import { useEffect } from "react";
import { soundOn } from "@/components/reader/useSettings";
import { getAudio } from "./audio";

const CLICKABLE = "button, a[href], [role='button'], [role='switch']";

// A rising C major 9 arpeggio: C6, E6, G6, C7, E7.
const NOTES = [1046.5, 1318.51, 1567.98, 2093, 2637.02];
const STEP = 0.04;
const RING = 0.32;

/** A short, soft chime made in the browser, so there is no sound file to load. */
function chime() {
  const context = getAudio();
  if (!context) return;
  const now = context.currentTime;
  NOTES.forEach((pitch, i) => {
    const start = now + i * STEP;
    // Each note is a sine plus a quiet octave above it, which gives the bell its shimmer.
    for (const [ratio, level] of [[1, 0.05], [2, 0.012]] as const) {
      const tone = context.createOscillator();
      const gain = context.createGain();
      tone.type = "sine";
      tone.frequency.value = pitch * ratio;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(level, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + RING);
      tone.connect(gain);
      gain.connect(context.destination);
      tone.start(start);
      tone.stop(start + RING + 0.02);
    }
  });
}

function sparkle(x: number, y: number) {
  for (let i = 0; i < 6; i++) {
    const star = document.createElement("span");
    star.className = "click-spark";
    const angle = (Math.PI * 2 * i) / 6 + Math.random() * 0.6;
    const distance = 28 + Math.random() * 26;
    star.style.left = `${x}px`;
    star.style.top = `${y}px`;
    star.style.setProperty("--dx", `${Math.cos(angle) * distance}px`);
    star.style.setProperty("--dy", `${Math.sin(angle) * distance}px`);
    document.body.appendChild(star);
    setTimeout(() => star.remove(), 800);
  }
}

/** A click sound and a small burst of stars on every button and link. The sound follows the Sound effects setting. */
export function ClickEffects() {
  useEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    function onClick(event: MouseEvent) {
      const target = (event.target as Element | null)?.closest<HTMLElement>(CLICKABLE);
      if (!target || target.matches(":disabled, [aria-disabled='true']")) return;
      // Only while playing games or making an avatar.
      if (!target.closest(".av") && !window.location.pathname.startsWith("/play")) return;
      if (soundOn()) chime();
      if (still.matches) return;
      const box = target.getBoundingClientRect();
      sparkle(event.clientX || box.left + box.width / 2, event.clientY || box.top + box.height / 2);
      target.classList.remove("click-pop");
      void target.offsetWidth;
      target.classList.add("click-pop");
    }
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);
  return null;
}
