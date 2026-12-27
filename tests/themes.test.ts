import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { THEMES, THEME_KEYS } from "@/lib/themes";

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe.each(THEME_KEYS)("%s theme", (key) => {
  it.each(["light", "dark"] as const)("is readable in %s mode", (mode) => {
    const p = THEMES[key][mode];
    for (const [text, on] of [
      [p.ink, p.bg], [p.ink, p.surface], [p.ink, p.mark], [p.muted, p.bg], [p.muted, p.surface],
      [p.accent, p.bg], [p.accent, p.surface], [p.onAccent, p.accent],
    ]) {
      expect(contrast(text, on), `${text} on ${on}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});

it("matches the genres the database accepts", () => {
  const dir = "supabase/migrations";
  const sql = readFileSync(`${dir}/${readdirSync(dir).find((f) => f.endsWith("_foundation.sql"))}`, "utf8");
  const list = /check \(genre in \(([^)]+)\)/.exec(sql)![1];
  expect([...list.matchAll(/'([a-z]+)'/g)].map((m) => m[1]).sort()).toEqual([...THEME_KEYS].sort());
});
