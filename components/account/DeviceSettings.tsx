"use client";
import { useSyncExternalStore } from "react";
import { Icon } from "@/components/account/SettingsSection";
import { type Mode, useSettings } from "@/components/reader/useSettings";

const MODES: { key: Mode; label: string; hint: string; icon: string }[] = [
  { key: "auto", label: "Automatic", hint: "Follows your device", icon: "M4 5h16v10H4Zm-2 14h20" },
  { key: "light", label: "Light", hint: "Bright", icon: "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm0-13v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" },
  { key: "dark", label: "Dark", hint: "Easy on the eyes", icon: "M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5Z" },
];

export function DeviceSettings() {
  const { settings, change, mode, changeMode } = useSettings();
  const inside = useSyncExternalStore(() => () => {}, () => window.top !== window, () => false);

  /** The phone is an iframe, so leaving means turning the setting off and reloading this page in the full window. */
  function leave() {
    change({ phone: false });
    window.top?.location.assign(window.location.pathname + window.location.search);
  }

  return (
    <>
      <div>
        <h3>Theme</h3>
        <p className="muted small">Choose your preferred appearance.</p>
        <div className="theme-options" role="group" aria-label="Light or dark">
          {MODES.map(({ key, label, hint, icon }) => (
            <button key={key} type="button" className="option" aria-pressed={mode === key} onClick={() => changeMode(key)}>
              {mode === key && <span className="tick"><Icon d="m5 12 5 5 9-10" size={16} /></span>}
              <Icon d={icon} size={24} />
              <strong>{label}</strong>
              <small>{hint}</small>
            </button>
          ))}
        </div>
      </div>
      <div className={inside ? "settings-row" : "settings-row wide-only"}>
        <div>
          <h3 id="phone-label">Show Readora in a phone</h3>
          <p className="muted small">Preview the mobile layout on a big screen.</p>
        </div>
        <button type="button" role="switch" className="switch" aria-checked={settings.phone} aria-labelledby="phone-label" onClick={() => (inside ? leave() : change({ phone: !settings.phone }))} />
      </div>
    </>
  );
}
