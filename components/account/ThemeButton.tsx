"use client";
import { useSettings } from "@/components/reader/useSettings";

/** Switches the whole app between light and dark. The choice is saved on this device. */
export function ThemeButton({ className = "auth-theme" }: { className?: string }) {
  const { mode, changeMode } = useSettings();
  function toggle() {
    const dark = mode === "auto" ? window.matchMedia("(prefers-color-scheme: dark)").matches : mode === "dark";
    changeMode(dark ? "light" : "dark");
  }
  return (
    <button type="button" className={className} onClick={toggle} aria-label="Switch between light and dark" title="Switch between light and dark">
      ◐
    </button>
  );
}
