"use client";
import { useEffect, useRef } from "react";

/** A side panel that closes with Escape and returns focus to where it came from. */
export function Panel({ title, className, onClose, children }: { title: string; className?: string; onClose: () => void; children: React.ReactNode }) {
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    return () => before?.focus();
  }, []);
  return (
    <aside className={className ? `panel ${className}` : "panel"} ref={panel} tabIndex={-1} aria-label={title} onKeyDown={(event) => event.key === "Escape" && onClose()}>
      <div className="row spread">
        <h2>{title}</h2>
        <button className="link" onClick={onClose}>Close</button>
      </div>
      {children}
    </aside>
  );
}
