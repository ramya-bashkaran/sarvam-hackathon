/** Genre looks. Shared file: agree in chat before changing keys, and keep them in step with the database check. */

export interface Palette {
  bg: string;
  surface: string;
  ink: string;
  muted: string;
  line: string;
  accent: string;
  onAccent: string;
  mark: string;
}

export interface Theme {
  name: string;
  /** What BookieBee wears, in words, for screen readers. */
  bee: string;
  light: Palette;
  dark: Palette;
}

const palette = (bg: string, surface: string, ink: string, muted: string, line: string, accent: string, onAccent: string, mark: string): Palette =>
  ({ bg, surface, ink, muted, line, accent, onAccent, mark });

export const THEMES = {
  general: {
    name: "General",
    bee: "BookieBee holding a book",
    light: palette("#f6f8f7", "#ffffff", "#1c2826", "#55635f", "#d5dedb", "#8a4b00", "#ffffff", "#ffe08a"),
    dark: palette("#131a19", "#1c2624", "#e6edeb", "#a0b0ac", "#33413e", "#ffc247", "#241800", "#6b4c00"),
  },
  scifi: {
    name: "Science fiction",
    bee: "BookieBee in a glowing visor",
    light: palette("#eef3fb", "#ffffff", "#121a33", "#4c587d", "#cbd6ec", "#3a3fd0", "#ffffff", "#b9e8ff"),
    dark: palette("#080b1c", "#11162e", "#e2e9ff", "#9aa7d6", "#28315a", "#5ff0e0", "#04211f", "#26407e"),
  },
  fantasy: {
    name: "Fantasy",
    bee: "BookieBee in a wizard's hat",
    light: palette("#f1f6ee", "#fbfdf8", "#1d2a1c", "#52634f", "#cddbc8", "#2f6b3a", "#ffffff", "#d9ecae"),
    dark: palette("#101a14", "#18261d", "#e4efe2", "#9db59f", "#2e4434", "#d9b95b", "#231a00", "#3f5a2a"),
  },
  romance: {
    name: "Romance",
    bee: "BookieBee in heart-shaped glasses",
    light: palette("#fdf1f3", "#ffffff", "#3a1822", "#7b4f5c", "#f0d0d8", "#b3224f", "#ffffff", "#ffd0db"),
    dark: palette("#22121a", "#301a25", "#fbe6ec", "#cfa3b1", "#50303e", "#ff9db4", "#3a0a1b", "#742f4a"),
  },
  horror: {
    name: "Horror",
    bee: "BookieBee in a dark cape",
    light: palette("#efedee", "#f9f8f8", "#1d1719", "#5e5256", "#d3cbce", "#8c1420", "#ffffff", "#e8c4c4"),
    dark: palette("#0d0b0d", "#181417", "#e6dfe1", "#a3979b", "#372e33", "#f0666a", "#2a0304", "#5a1c22"),
  },
  children: {
    name: "Children's",
    bee: "BookieBee in a party hat",
    light: palette("#eef8ff", "#ffffff", "#17304a", "#48637f", "#c5e1f5", "#c02c4b", "#ffffff", "#ffe66b"),
    dark: palette("#10233a", "#19314d", "#eaf5ff", "#a6c2dc", "#2f4e70", "#ffd34d", "#2b1f00", "#7a4a12"),
  },
  study: {
    name: "Study and health",
    bee: "BookieBee in round glasses with a stethoscope",
    light: palette("#f7f9fa", "#ffffff", "#15232b", "#4d606b", "#d4dee3", "#00667a", "#ffffff", "#c6ecf0"),
    dark: palette("#101719", "#182124", "#e3edf0", "#9bb0b7", "#2c3b40", "#6fd3e3", "#00272f", "#1d5560"),
  },
  mystery: {
    name: "Mystery and thriller",
    bee: "BookieBee in a detective's hat",
    light: palette("#f2f1ec", "#fcfbf8", "#191a1c", "#575a5e", "#d3d1c8", "#7a3d00", "#ffffff", "#f3dc8c"),
    dark: palette("#111315", "#1b1e21", "#ebe9e2", "#a5a59d", "#34383c", "#f2c230", "#211900", "#5e4a0a"),
  },
  history: {
    name: "History",
    bee: "BookieBee with a feather quill",
    light: palette("#f3eee2", "#fbf8f0", "#2c2318", "#695a45", "#d9cdb5", "#7d3b1d", "#ffffff", "#ecd59a"),
    dark: palette("#1a1611", "#26201a", "#efe6d6", "#b7a78d", "#443a2d", "#e2a86a", "#2a1600", "#61451d"),
  },
} as const satisfies Record<string, Theme>;

export type ThemeKey = keyof typeof THEMES;
export const THEME_KEYS = Object.keys(THEMES) as ThemeKey[];

/** CSS variables that follow the page's light or dark mode. */
export function themeStyle(key: ThemeKey): Record<string, string> {
  const { light, dark } = THEMES[key];
  return Object.fromEntries(
    (Object.keys(light) as (keyof Palette)[]).map((name) => [
      `--${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`,
      `light-dark(${light[name]}, ${dark[name]})`,
    ]),
  );
}
