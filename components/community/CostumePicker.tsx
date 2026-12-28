"use client";
import { useState } from "react";
import { Bee } from "@/components/bee/Bee";
import { Glyph } from "@/components/Glyph";
import { createClient } from "@/lib/supabase/client";
import type { Costume } from "@/lib/types";
import styles from "./CostumePicker.module.css";

const ALL_COSTUMES: Costume[] = [
  { id: "wizard", name: "Wizard Hat", description: "A starry hat for curious minds and magic moments.", unlock_hint: "Finishing a first daily quest", created_at: "" },
  { id: "scholar", name: "Scholar's Cap", description: "A sleek cap for dedicated study and sprint streaks.", unlock_hint: "A two-week reading room attendance streak", created_at: "" },
  { id: "detective", name: "Detective Hat", description: "A deerstalker for keen puzzle and mystery solvers.", unlock_hint: "Solving 10 mystery challenges", created_at: "" },
  { id: "crown", name: "Little Crown", description: "A golden crown for reading champions and tournament winners.", unlock_hint: "Winning a competition", created_at: "" },
  { id: "cape", name: "Moonlight Cape", description: "A shimmering cape for cooperative team readers.", unlock_hint: "Finishing a first team quest", created_at: "" },
];

interface Props {
  unlocked: string[];
  equipped: string | null;
  onEquip?: (costumeId: string | null) => void;
  onClose?: () => void;
}

export function CostumePicker({ unlocked, equipped: initialEquipped, onEquip, onClose }: Props) {
  const [equipped, setEquipped] = useState<string | null>(initialEquipped);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const handleSelect = async (costumeId: string | null) => {
    if (costumeId !== null && !unlocked.includes(costumeId)) return;
    setSaving(true);
    setMessage(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("equip_costume", { p_costume_id: costumeId });
      if (error) throw error;
      setEquipped(costumeId);
      onEquip?.(costumeId);
      setMessage("Costume updated!");
    } catch (err) {
      setMessage((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={styles.modal}>
      <div className={styles.dialog} role="dialog" aria-label="BookieBee Wardrobe">
        <header className={styles.head}>
          <div>
            <h2>BookieBee Wardrobe</h2>
            <p className="muted small">Dress BookieBee in your unlocked achievements</p>
          </div>
          {onClose && (
            <button type="button" className="link" onClick={onClose} aria-label="Close wardrobe">
              Done
            </button>
          )}
        </header>

        {message && <div className={styles.status}>{message}</div>}

        <div className={styles.preview}>
          <Bee costume={equipped} size={110} animated action="dance" />
          <p>
            <strong>{equipped ? ALL_COSTUMES.find((c) => c.id === equipped)?.name : "Classic Outfit"}</strong>
          </p>
        </div>

        <ul className={styles.grid}>
          <li>
            <button
              type="button"
              className={`${styles.item} ${equipped === null ? styles.active : ""}`}
              onClick={() => handleSelect(null)}
              disabled={saving}
            >
              <Bee size={56} animated={false} />
              <div className={styles.itemMeta}>
                <strong>Classic</strong>
                <small>Default look</small>
              </div>
            </button>
          </li>
          {ALL_COSTUMES.map((c) => {
            const hasIt = unlocked.includes(c.id);
            const isEquipped = equipped === c.id;
            return (
              <li key={c.id}>
                <button
                  type="button"
                  className={`${styles.item} ${isEquipped ? styles.active : ""} ${!hasIt ? styles.locked : ""}`}
                  onClick={() => handleSelect(c.id)}
                  disabled={saving || !hasIt}
                >
                  <Bee costume={c.id} size={56} animated={false} />
                  <div className={styles.itemMeta}>
                    <strong>{c.name}</strong>
                    <small>{hasIt ? (isEquipped ? "Equipped" : "Unlocked") : `Unlock: ${c.unlock_hint}`}</small>
                  </div>
                  {!hasIt && (
                    <span className={styles.lockIcon} title="Locked">
                      <Glyph name="lock" size={16} />
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
