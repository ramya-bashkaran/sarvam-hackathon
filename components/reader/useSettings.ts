"use client";
import { useCallback, useSyncExternalStore } from "react";

export type Mode = "auto" | "light" | "dark";
export interface Settings {
  size: number;
  spacing: number;
  width: number;
  /** Turning pages like a book, or one long page. */
  view: "pages" | "scroll";
  /** BookieBee waits in its honey jar instead of sitting beside the page. */
  jar: boolean;
  /** Shows the app inside a drawn phone, on wide screens. */
  phone: boolean;
  /** The paper shifts a little with the mood of each scene. */
  moods: boolean;
  /** Buttons and links make a soft sound when pressed. */
  sound: boolean;
  /** The id of the copied voice that reads books aloud, or empty for the storyteller. */
  loved: string;
}

const DEFAULTS: Settings = { size: 19, spacing: 1.7, width: 38, view: "pages", jar: false, phone: false, moods: true, sound: true, loved: "" };
const KEY = "readora-reader";
const MODE_KEY = "readora-mode";
const listeners = new Set<() => void>();

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // Private browsing can block storage. Settings then last for this page only.
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {}
  listeners.forEach((listener) => listener());
}

// Another tab can change these too, and so can the app inside the phone frame.
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
};

const within = (value: unknown, low: number, high: number, fallback: number) =>
  typeof value === "number" && value >= low && value <= high ? value : fallback;

/** Reads the sound setting outside React, for event handlers that must see the latest value. */
export function soundOn(): boolean {
  try {
    return JSON.parse(read(KEY) ?? "{}")?.sound !== false;
  } catch {
    return true;
  }
}

export function useSettings() {
  const saved = useSyncExternalStore(subscribe, () => read(KEY), () => null);
  const mode = useSyncExternalStore(subscribe, () => read(MODE_KEY), () => null);
  let parsed: Partial<Settings> = {};
  try {
    parsed = JSON.parse(saved ?? "{}") ?? {};
  } catch {}
  const settings: Settings = {
    size: within(parsed.size, 14, 30, DEFAULTS.size),
    spacing: within(parsed.spacing, 1.3, 2.4, DEFAULTS.spacing),
    width: within(parsed.width, 26, 56, DEFAULTS.width),
    view: parsed.view === "scroll" ? "scroll" : "pages",
    jar: parsed.jar === true,
    phone: parsed.phone === true,
    moods: parsed.moods !== false,
    sound: parsed.sound !== false,
    loved: typeof parsed.loved === "string" ? parsed.loved : "",
  };
  const change = useCallback((part: Partial<Settings>) => write(KEY, JSON.stringify({ ...JSON.parse(read(KEY) ?? "{}"), ...part })), []);
  const changeMode = useCallback((next: Mode) => {
    if (next === "auto") delete document.documentElement.dataset.mode;
    else document.documentElement.dataset.mode = next;
    write(MODE_KEY, next);
  }, []);
  return { settings, change, mode: (mode === "light" || mode === "dark" ? mode : "auto") as Mode, changeMode };
}
