"use client";
import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";

const EVERY = 30_000;
/** Someone who hasn't touched the page for this long has probably put the book down. */
const STILL = 3 * 60_000;

/** Tells the server the reader is still here. The server measures the time itself. */
export function useKeepReading() {
  useEffect(() => {
    let touched = Date.now();
    const touch = () => { touched = Date.now(); };
    const signal = () => {
      if (document.visibilityState === "visible" && Date.now() - touched < STILL) void createClient().rpc("keep_reading").then(() => {});
    };
    const events = ["scroll", "pointerdown", "pointermove", "keydown", "touchstart"] as const;
    events.forEach((name) => window.addEventListener(name, touch, { passive: true }));
    signal();
    const timer = setInterval(signal, EVERY);
    return () => {
      clearInterval(timer);
      events.forEach((name) => window.removeEventListener(name, touch));
    };
  }, []);
}
