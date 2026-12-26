"use client";
import { useCallback, useSyncExternalStore } from "react";

export type Mode = "auto" | "light" | "dark";
export type View = "book" | "phone";
export interface Settings {
  size: number;
  spacing: number;
  width: number;
  /** A two-page book, or one page in a phone frame. Narrow screens always show one page, with no frame. */
  view: View;
}

const DEFAULTS: Settings = { size: 19, spacing: 1.7, width: 38, view: "book" };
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

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

const within = (value: unknown, low: number, high: number, fallback: number) =>
  typeof value === "number" && value >= low && value <= high ? value : fallback;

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
    view: parsed.view === "phone" ? "phone" : "book",
  };
  const change = useCallback((part: Partial<Settings>) => write(KEY, JSON.stringify({ ...JSON.parse(read(KEY) ?? "{}"), ...part })), []);
  const changeMode = useCallback((next: Mode) => {
    if (next === "auto") delete document.documentElement.dataset.mode;
    else document.documentElement.dataset.mode = next;
    write(MODE_KEY, next);
  }, []);
  return { settings, change, mode: (mode === "light" || mode === "dark" ? mode : "auto") as Mode, changeMode };
}
