import type { ReactNode } from "react";

export const ICONS = {
  display: "M3 5h18v11H3Zm6 15h6m-3-4v4",
  language: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm-9-9h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18",
  sound: "M4 9v6h4l5 4V5L8 9Zm12.5 0a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11",
  voice: "M12 14a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v5a3 3 0 0 0 3 3Zm-6-3a6 6 0 0 0 12 0m-6 6v4",
  whatsapp: "M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z",
  account: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-8 9a8 8 0 0 1 16 0",
};

export const Icon = ({ d, size = 20 }: { d: string; size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d={d} /></svg>
);

/** One card on the Settings page: an icon, a title and a line about what it does. */
export function SettingsSection({ id, icon, title, subtitle, children }: { id: string; icon: string; title: string; subtitle: string; children: ReactNode }) {
  return (
    <section className="card settings-card" id={id}>
      <div className="settings-card-head">
        <span className="settings-icon"><Icon d={icon} /></span>
        <div>
          <h2>{title}</h2>
          <p>{subtitle}</p>
        </div>
      </div>
      {children}
    </section>
  );
}
