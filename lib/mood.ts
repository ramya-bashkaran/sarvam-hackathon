import { THEMES, type Palette, type ThemeKey } from "./themes";
import { isIndian } from "@/lib/languages";

export const MOODS = ["calm", "joyful", "tense", "sad", "wonder", "dark"] as const;
export type Mood = (typeof MOODS)[number];
/** From this paragraph on, until the next scene. Null keeps the book's usual colours. */
export interface Scene {
  from: number;
  mood: Mood | null;
}

/** What each answer means, for Sarvam. "neutral" is for passages with no clear feeling. */
export const MOOD_MEANINGS: Record<Mood | "neutral", string> = {
  calm: "Peaceful, gentle or restful",
  joyful: "Happy, funny, loving or triumphant",
  tense: "Danger, conflict, a chase or suspense",
  sad: "Loss, loneliness or grief",
  wonder: "Awe, magic, discovery or great beauty",
  dark: "Fear, cruelty, death or dread",
  neutral: "Plain explanation, or no clear feeling",
};

const MOST_SCENES = 40;
const SHORTEST = 1200;
/** Below this, Sarvam is guessing, and the page stays as it is. */
const SURE = 0.4;

/** Groups paragraphs into scenes of a page or so. Returns the first paragraph of each. */
export function scenesOf(paragraphs: string[]): number[] {
  const size = Math.max(SHORTEST, paragraphs.reduce((sum, p) => sum + p.length, 0) / MOST_SCENES);
  const starts: number[] = [];
  let length = Infinity;
  paragraphs.forEach((paragraph, i) => {
    if (length >= size) {
      starts.push(i);
      length = 0;
    }
    length += paragraph.length;
  });
  return starts;
}

/** The chapter as Sarvam reads it. Long scenes are shortened evenly, to stay under its limit in any script. */
export function sceneText(paragraphs: string[], starts: number[]): string {
  const indian = isIndian(paragraphs.join(" ").slice(0, 5000));
  const share = Math.floor((indian ? 20_000 : 60_000) / Math.max(1, starts.length));
  return starts.map((from, i) => `[Scene ${i + 1}]\n${paragraphs.slice(from, starts[i + 1]).join("\n").slice(0, share)}`).join("\n\n");
}

/** Turns Sarvam's answers into scenes. Neighbours with the same mood become one. */
export function moodsFrom(starts: number[], answers: (Record<string, number> | undefined)[]): Scene[] {
  const scenes: Scene[] = [];
  starts.forEach((from, i) => {
    const [choice, sure] = Object.entries(answers[i] ?? {}).sort((a, b) => b[1] - a[1])[0] ?? ["neutral", 0];
    const mood = sure >= SURE ? MOODS.find((m) => m === choice) ?? null : null;
    if (!scenes.length || scenes.at(-1)!.mood !== mood) scenes.push({ from, mood });
  });
  return scenes;
}

export const moodAt = (scenes: Scene[], paragraph: number): Mood | null => scenes.findLast((s) => s.from <= paragraph)?.mood ?? null;

/** The colour each mood leans towards. The book's own colours stay in charge. */
const LEAN: Record<Mood, { light: string; dark: string }> = {
  calm: { light: "#7fc4e8", dark: "#1c5a80" },
  joyful: { light: "#ffc93c", dark: "#8a6410" },
  tense: { light: "#ff8255", dark: "#8c2c14" },
  sad: { light: "#7f93c4", dark: "#33477c" },
  wonder: { light: "#b07dff", dark: "#5730a3" },
  dark: { light: "#7d7486", dark: "#000000" },
};
const STRENGTH = { bg: 0.32, surface: 0.17 };

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const blend = (from: string, to: string, amount: number) => {
  const target = channels(to);
  return `#${channels(from).map((c, i) => Math.round(c + (target[i] - c) * amount).toString(16).padStart(2, "0")).join("")}`;
};

/** How readable one colour is on another, from 1 to 21. Text needs 4.5. */
export function contrast(a: string, b: string): number {
  const [low, high] = [a, b].map((hex) => {
    const [r, g, bl] = channels(hex).map((c) => c / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  }).sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

/** Leans a paper colour towards a mood, as far as every kind of text on it stays readable. */
function lean(palette: Palette, part: "bg" | "surface", towards: string): string {
  for (let amount = STRENGTH[part]; amount > 0; amount -= 0.01) {
    const paper = blend(palette[part], towards, amount);
    if ([palette.ink, palette.muted, palette.accent].every((text) => contrast(text, paper) >= 4.55)) return paper;
  }
  return palette[part];
}

export function moodPaper(theme: ThemeKey, mood: Mood, mode: "light" | "dark") {
  const palette = THEMES[theme][mode];
  return { bg: lean(palette, "bg", LEAN[mood][mode]), surface: lean(palette, "surface", LEAN[mood][mode]) };
}

/** Replaces the paper colours of `themeStyle` for one mood. */
export function moodStyle(theme: ThemeKey, mood: Mood): Record<string, string> {
  const light = moodPaper(theme, mood, "light");
  const dark = moodPaper(theme, mood, "dark");
  return { "--bg": `light-dark(${light.bg}, ${dark.bg})`, "--surface": `light-dark(${light.surface}, ${dark.surface})` };
}
