"use client";
import { useSettings } from "@/components/reader/useSettings";

export function SoundSettings() {
  const { settings, change } = useSettings();
  return (
    <div className="settings-row first">
      <div>
        <h3 id="sound-label">Sound effects</h3>
        <p className="muted small">A soft chime when you press buttons while playing games and making your avatar.</p>
      </div>
      <button type="button" role="switch" className="switch" aria-checked={settings.sound} aria-labelledby="sound-label" onClick={() => change({ sound: !settings.sound })} />
    </div>
  );
}
