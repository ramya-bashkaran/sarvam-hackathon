"use client";
import { useCallback, useEffect, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import { percentRead } from "@/lib/reader";
import type { LibraryItem } from "@/lib/types";

/** Remembers the reader's place: shortly after they stop scrolling, and when they leave. */
export function useProgress(item: LibraryItem, position: number, count: number, startAt: number, root: React.RefObject<HTMLElement | null>, keep = true) {
  const place = useRef(startAt);
  const saved = useRef(-1);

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
    if (error) saved.current = before; // Try again on the next scroll.
  }, [item, position, count, keep]);

  useEffect(() => {
    if (startAt > 0) root.current?.querySelector(`[data-p="${startAt}"]`)?.scrollIntoView({ block: "start" });
    void save();

    let timer: ReturnType<typeof setTimeout>;
    const locate = () => {
      const atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      const all = root.current?.querySelectorAll<HTMLElement>("[data-p]") ?? [];
      if (atEnd) {
        place.current = count - 1;
        return;
      }
      for (const element of all) {
        if (element.getBoundingClientRect().bottom > 90) {
          place.current = Number(element.dataset.p);
          return;
        }
      }
    };
    const onScroll = () => {
      clearTimeout(timer);
      timer = setTimeout(() => { locate(); void save(); }, 800);
    };
    const onHide = () => {
      if (document.visibilityState === "hidden") { locate(); void save(); }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("visibilitychange", onHide);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [root, save, startAt, count]);

  return { place, save };
}
