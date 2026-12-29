"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { readPages, type PagesRead } from "@/lib/pages/read";
import { createClient } from "@/lib/supabase/client";
import type { Language } from "@/lib/languages";

/** Reads pages with Sarvam, and knows how many are left today. */
export function useReadPages() {
  const [left, setLeft] = useState<number | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const stop = useRef<AbortController | null>(null);

  const refresh = useCallback(async () => {
    const { data, error } = await createClient().rpc("pages_left");
    // The server checks again, so a failed count only means the number isn't shown exactly.
    setLeft(error ? 10 : (data as number));
  }, []);
  useEffect(() => () => stop.current?.abort(), []);

  /** Returns null when the reader stops it. */
  async function read(pictures: AsyncIterable<Blob>, total: number, language: Language): Promise<PagesRead | null> {
    const controller = new AbortController();
    stop.current = controller;
    setProgress({ done: 0, total });
    try {
      return await readPages(pictures, { total, language, signal: controller.signal, onProgress: (done) => setProgress({ done, total }) });
    } catch (error) {
      if (controller.signal.aborted) return null;
      throw error;
    } finally {
      setProgress(null);
      void refresh();
    }
  }

  return { left, refresh, progress, read, cancel: () => stop.current?.abort() };
}
