"use client";
import type { Mood } from "@/lib/mood";
import { THEMES, THEME_KEYS, type ThemeKey } from "@/lib/themes";
import { Panel } from "./Panel";
import type { Mode, Settings } from "./useSettings";

interface Props {
  settings: Settings;
  change: (part: Partial<Settings>) => void;
  changeView: (view: Settings["view"]) => void;
  mode: Mode;
  changeMode: (mode: Mode) => void;
  genre: ThemeKey;
  override: ThemeKey | null;
  changeTheme: (theme: ThemeKey | null) => void;
  /** The mood of the open page, if it has one. */
  mood: Mood | null;
  /** Opens the page in another language. Missing when the book's language isn't one we know. */
  onSide?: () => void;
  onClose: () => void;
}

const MODES: { key: Mode; label: string }[] = [{ key: "auto", label: "Automatic" }, { key: "light", label: "Light" }, { key: "dark", label: "Dark" }];

const FEELS: Record<Mood, string> = { calm: "calm", joyful: "joyful", tense: "tense", sad: "sad", wonder: "full of wonder", dark: "dark" };

export function ReaderSettings({ settings, change, changeView, mode, changeMode, genre, override, changeTheme, mood, onSide, onClose }: Props) {
  return (
    <Panel title="Display" onClose={onClose}>
      <div className="stack">
        <div className="tabs" role="group" aria-label="How to read">
          <button aria-pressed={settings.view === "pages"} onClick={() => changeView("pages")}>Turn pages</button>
          <button aria-pressed={settings.view === "scroll"} onClick={() => changeView("scroll")}>Scroll</button>
        </div>
        {onSide && <button className="button quiet" onClick={onSide}>Read side by side</button>}
        <div className="tabs" role="group" aria-label="Light or dark">
          {MODES.map(({ key, label }) => <button key={key} aria-pressed={mode === key} onClick={() => changeMode(key)}>{label}</button>)}
        </div>
        <label>Text size<input type="range" min={14} max={30} step={1} value={settings.size} onChange={(e) => change({ size: Number(e.target.value) })} /></label>
        <label>Line spacing<input type="range" min={1.3} max={2.4} step={0.1} value={settings.spacing} onChange={(e) => change({ spacing: Number(e.target.value) })} /></label>
        {settings.view === "scroll" && <label>Page width<input type="range" min={26} max={56} step={2} value={settings.width} onChange={(e) => change({ width: Number(e.target.value) })} /></label>}
        <label>
          Look for this book
          <select value={override ?? ""} onChange={(e) => changeTheme((e.target.value || null) as ThemeKey | null)}>
            <option value="">Match the genre ({THEMES[genre].name})</option>
            {THEME_KEYS.map((key) => <option key={key} value={key}>{THEMES[key].name}</option>)}
          </select>
        </label>
        <label className="check"><input type="checkbox" checked={settings.moods} onChange={(e) => change({ moods: e.target.checked })} /> Let the colours follow the story</label>
        <p className="muted small">{genre === "study" ? "Study books keep the same colours." : mood ? `This page feels ${FEELS[mood]}.` : "The paper shifts a little as scenes turn calm, tense or joyful."}</p>
        <label className="check wide-only"><input type="checkbox" checked={settings.phone} onChange={(e) => change({ phone: e.target.checked })} /> Show Readora in a phone</label>
      </div>
    </Panel>
  );
}
