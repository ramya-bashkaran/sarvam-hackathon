"use client";
import { useCallback, useEffect, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import { inOrder, percentRead } from "@/lib/reader";
import type { LibraryItem } from "@/lib/types";

// Shared by every chapter, because the next one opens before the last one's save has always arrived.
const queue = inOrder();

/** Remembers the reader's place: shortly after they stop scrolling, and when they leave. */
export function useProgress(item: LibraryItem, position: number, count: number, startAt: number, root: React.RefObject<HTMLElement | null>, keep = true) {
  const place = useRef(startAt);
  const saved = useRef(-1);

  /** Saves the place if it has changed. Settles once every earlier save has too. */
  const store = useCallback(() => {
    const paragraph = place.current;
    if (!keep || saved.current === paragraph) return queue(async () => {});
    const first = saved.current === -1;
    saved.current = paragraph;
    return queue(async () => {
      const update = (values: object) => createClient().from("library_entries").update(values)
        .eq("book_id", item.book_id).eq("user_id", item.user_id).abortSignal(AbortSignal.timeout(8000));
      const results = await Promise.all([
        update({
          chapter_position: position,
          paragraph,
          percent: percentRead(position, paragraph, count, item.books.chapter_count),
          last_opened_at: new Date().toISOString(),
          ...(item.shelf === "want" && { shelf: "reading" }),
        }),
        // Only ever moves forward. What this page knows can be old: another tab, another device, or the Back button.
        ...(first ? [update({ furthest_chapter: position }).lt("furthest_chapter", position)] : []),
      ]);
      if (results.some((r) => r.error)) saved.current = -1; // Try again on the next scroll.
    });
  }, [item, position, count, keep]);

  const locate = useCallback(() => {
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) {
      place.current = count - 1;
      return;
    }
    for (const element of root.current?.querySelectorAll<HTMLElement>("[data-p]") ?? []) {
      if (element.getBoundingClientRect().bottom > 90) {
        place.current = Number(element.dataset.p);
        return;
      }
    }
  }, [root, count]);

  const save = useCallback(() => {
    locate();
    return store();
  }, [locate, store]);

  useEffect(() => {
    if (startAt > 0) root.current?.querySelector(`[data-p="${startAt}"]`)?.scrollIntoView({ block: "start" });
    void store();

    let timer: ReturnType<typeof setTimeout>;
    const onScroll = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void save(), 800);
    };
    const onHide = () => {
      if (document.visibilityState === "hidden") void save();
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("visibilitychange", onHide);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [root, save, store, startAt]);

  return { place, save };
}
