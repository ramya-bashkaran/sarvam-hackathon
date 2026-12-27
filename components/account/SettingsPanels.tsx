"use client";
import { useState, type ReactNode } from "react";
import { Icon } from "@/components/account/SettingsSection";

interface Panel { id: string; label: string; icon: string; content: ReactNode }

/** The Settings menu and its cards. On wide screens the menu picks which card shows. Narrow screens have no menu, so every card shows. */
export function SettingsPanels({ panels, first }: { panels: Panel[]; first?: string }) {
  const [active, setActive] = useState(first ?? panels[0].id);
  return (
    <div className="settings-grid">
      <nav className="settings-nav" aria-label="Settings sections">
        {panels.map(({ id, label, icon }) => (
          <button key={id} type="button" aria-current={active === id ? "true" : undefined} onClick={() => setActive(id)}>
            <Icon d={icon} />{label}
          </button>
        ))}
      </nav>
      <div className="stack">
        {panels.map(({ id, content }) => <div key={id} className="settings-panel" data-active={active === id ? "" : undefined}>{content}</div>)}
      </div>
    </div>
  );
}
