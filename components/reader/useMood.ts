"use client";
import { useEffect, useState } from "react";
import { moodAt, type Mood, type Scene } from "@/lib/mood";

/** The mood of the open page. A nice extra, so when it can't be loaded the book just keeps its usual colours. */
export function useMood(bookId: string, chapter: number, paragraph: number, on: boolean): Mood | null {
  const [scenes, setScenes] = useState<Scene[] | null>(null);

  useEffect(() => {
    if (!on || scenes) return;
    const stop = new AbortController();
    fetch("/api/mood", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bookId, chapter }), signal: stop.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { scenes?: Scene[] } | null) => setScenes(data?.scenes ?? []))
      .catch(() => {});
    return () => stop.abort();
  }, [bookId, chapter, on, scenes]);

  return on && scenes ? moodAt(scenes, paragraph) : null;
}
