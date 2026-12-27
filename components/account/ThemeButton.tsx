"use client";
import { useSettings } from "@/components/reader/useSettings";

/** Switches the whole app between light and dark. The choice is saved on this device. */
export function ThemeButton({ className }: { className: string }) {
  const { mode, changeMode } = useSettings();
  function toggle() {
    const dark = mode === "auto" ? window.matchMedia("(prefers-color-scheme: dark)").matches : mode === "dark";
    changeMode(dark ? "light" : "dark");
  }
  return (
    <button type="button" className={className} onClick={toggle} title="Switch between light and dark">
      <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="12" cy="12" r="8.5" /><path d="M12 3.5a8.5 8.5 0 0 1 0 17Z" fill="currentColor" /></svg>
      <span className="nav-label">Light or dark</span>
    </button>
  );
}
