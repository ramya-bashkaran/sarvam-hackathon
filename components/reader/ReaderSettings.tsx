"use client";
import { THEMES, THEME_KEYS, type ThemeKey } from "@/lib/themes";
import { Panel } from "./Panel";
import type { Mode, Settings, View } from "./useSettings";

interface Props {
  settings: Settings;
  change: (part: Partial<Settings>) => void;
  mode: Mode;
  changeMode: (mode: Mode) => void;
  genre: ThemeKey;
  override: ThemeKey | null;
  changeTheme: (theme: ThemeKey | null) => void;
  onClose: () => void;
}

const MODES: { key: Mode; label: string }[] = [{ key: "auto", label: "Automatic" }, { key: "light", label: "Light" }, { key: "dark", label: "Dark" }];
const VIEWS: { key: View; label: string }[] = [{ key: "book", label: "Book" }, { key: "phone", label: "Phone" }];

export function ReaderSettings({ settings, change, mode, changeMode, genre, override, changeTheme, onClose }: Props) {
  return (
    <Panel title="Display" onClose={onClose}>
      <div className="stack">
        <div className="tabs" role="group" aria-label="Light or dark">
          {MODES.map(({ key, label }) => <button key={key} aria-pressed={mode === key} onClick={() => changeMode(key)}>{label}</button>)}
        </div>
        <label>Text size<input type="range" min={14} max={30} step={1} value={settings.size} onChange={(e) => change({ size: Number(e.target.value) })} /></label>
        <label>Line spacing<input type="range" min={1.3} max={2.4} step={0.1} value={settings.spacing} onChange={(e) => change({ spacing: Number(e.target.value) })} /></label>
        <div className="tabs" role="group" aria-label="Book or phone">
          {VIEWS.map(({ key, label }) => <button key={key} aria-pressed={settings.view === key} onClick={() => change({ view: key })}>{label}</button>)}
        </div>
        <p className="muted">Phone shows one page in a phone frame. On a small screen you always get one page.</p>
        <label>
          Look for this book
          <select value={override ?? ""} onChange={(e) => changeTheme((e.target.value || null) as ThemeKey | null)}>
            <option value="">Match the genre ({THEMES[genre].name})</option>
            {THEME_KEYS.map((key) => <option key={key} value={key}>{THEMES[key].name}</option>)}
          </select>
        </label>
      </div>
    </Panel>
  );
}
