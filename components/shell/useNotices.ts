"use client";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { loadNotices, type Notice } from "@/lib/notices";
import { createClient } from "@/lib/supabase/client";

const KEY = "readora-seen-notices";
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
function read(): string {
  try {
    return localStorage.getItem(KEY) ?? "";
  } catch {
    return ""; // Private browsing can block storage. The dot then comes back on the next visit.
  }
}

/** The bell's notices, read again on each page. `unseen` is true until the reader opens the bell. */
export function useNotices(path: string) {
  const [notices, setNotices] = useState<Notice[]>([]);
  const seen = useSyncExternalStore(subscribe, read, () => "").split(" ");

  useEffect(() => {
    let current = true;
    // A notice is a nicety, so a failed read just leaves the bell as it was.
    loadNotices(createClient()).then((list) => current && setNotices(list), () => {});
    return () => { current = false; };
  }, [path]);

  const markSeen = useCallback(() => {
    try {
      localStorage.setItem(KEY, notices.map((n) => n.key).join(" "));
    } catch {}
    listeners.forEach((listener) => listener());
  }, [notices]);

  return { notices, unseen: notices.some((n) => !seen.includes(n.key)), markSeen };
}
