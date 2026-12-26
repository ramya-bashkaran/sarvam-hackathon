import type { Theme } from "@/lib/api";

// "system" removes the attribute so the CSS follows the operating system setting.
export function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  if (theme === "system") {
    root.removeAttribute("data-theme");
  } else {
    root.setAttribute("data-theme", theme);
  }
}
