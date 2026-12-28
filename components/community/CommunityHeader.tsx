"use client";
import { useState } from "react";
import { Bee } from "@/components/bee/Bee";
import { Glyph } from "@/components/Glyph";
import type { CommunityProfile } from "@/lib/types";
import { CostumePicker } from "./CostumePicker";
import styles from "./CommunityHeader.module.css";

interface Props {
  profile: CommunityProfile;
}

export function CommunityHeader({ profile }: Props) {
  const [showWardrobe, setShowWardrobe] = useState(false);
  const [equipped, setEquipped] = useState(profile.equipped_costume);

  return (
    <div className={styles.header}>
      <div className={styles.profileStrip}>
        <div className={styles.beeAvatar}>
          <Bee costume={equipped} size={64} animated wander={false} />
          <button
            type="button"
            className={styles.pencil}
            aria-label={showWardrobe ? "Close costumes" : "Edit costume"}
            aria-expanded={showWardrobe}
            onClick={() => setShowWardrobe(!showWardrobe)}
          >
            ✎
          </button>
        </div>
        <div className={styles.info}>
          <div className={styles.titleRow}>
            <h2>{profile.display_name || "Community Reader"}</h2>
            <span className={styles.levelBadge}>Level {profile.level}</span>
          </div>
          <div className={styles.stats}>
            <span className={styles.statItem} title="Total Community XP">
              <Glyph name="sparkle" size={16} /> <strong>{profile.xp}</strong> XP
            </span>
            <span className={styles.statItem} title="Reward Points">
              <Glyph name="star" size={16} /> <strong>{profile.points}</strong> pts
            </span>
            {profile.week_xp > 0 && (
              <span className={styles.statItem} title="This Week's XP">
                <Glyph name="flame" size={16} /> <strong>+{profile.week_xp}</strong> this week
              </span>
            )}
          </div>
        </div>
      </div>

      {showWardrobe && (
        <div className={styles.wardrobeDrawer}>
          <CostumePicker
            unlocked={profile.costumes ?? []}
            equipped={equipped}
            onEquip={(costume) => setEquipped(costume)}
            onClose={() => setShowWardrobe(false)}
          />
        </div>
      )}
    </div>
  );
}
