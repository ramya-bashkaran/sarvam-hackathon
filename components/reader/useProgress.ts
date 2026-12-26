"use client";
import { useCallback, useEffect, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import { percentRead } from "@/lib/reader";
import type { LibraryItem } from "@/lib/types";

/** Remembers the reader's place: shortly after they turn a page, and when they leave. */
export function useProgress(item: LibraryItem, position: number, count: number, startAt: number, keep = true) {
  const place = useRef(startAt);
  const saved = useRef(-1);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const save = useCallback(async () => {
    const paragraph = place.current;
    if (!keep || saved.current === paragraph) return;
    const before = saved.current;
    saved.current = paragraph;
    const { error } = await createClient().from("library_entries").update({
      chapter_position: position,
      paragraph,
      furthest_chapter: Math.max(item.furthest_chapter, position),
      percent: percentRead(position, paragraph, count, item.books.chapter_count),
      last_opened_at: new Date().toISOString(),
      ...(item.shelf === "want" && { shelf: "reading" }),
    }).eq("book_id", item.book_id).eq("user_id", item.user_id);
    if (error) saved.current = before; // Try again on the next page turn.
  }, [item, position, count, keep]);

  /** The reader turned to a page that starts at this paragraph. */
  const move = useCallback((paragraph: number) => {
    place.current = paragraph;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(), 800);
  }, [save]);

  useEffect(() => {
    void save();
    const onHide = () => {
      if (document.visibilityState === "hidden") void save();
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      clearTimeout(timer.current);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [save]);

  return { place, save, move };
}
