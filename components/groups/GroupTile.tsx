import Link from "next/link";
import { Glyph, type GlyphName } from "@/components/Glyph";
import { niceDate, type Group } from "@/lib/groups/types";
import { THEMES, themeStyle, type ThemeKey } from "@/lib/themes";
import styles from "./GroupTile.module.css";

const ICONS: Record<ThemeKey, GlyphName> = {
  general: "book",
  scifi: "orb",
  fantasy: "sparkle",
  romance: "heart",
  horror: "flame",
  children: "star",
  study: "target",
  mystery: "search",
  history: "book",
};

/** A group in a list, in the colours of its book. */
export function GroupTile({ group }: { group: Group }) {
  const percent = Math.round(((group.reach + 1) / group.chapterCount) * 100);
  return (
    <Link className={styles.tile} href={`/community/${group.id}`} data-theme={group.genre} style={themeStyle(group.genre)}>
      <span className={styles.top}>
        <span className={styles.icon}><Glyph name={ICONS[group.genre]} size={24} /></span>
        <span className={styles.tag}>{THEMES[group.genre].name}</span>
      </span>
      <strong className={styles.name}>{group.name}</strong>
      <span className={styles.book}>{group.title}</span>
      <span className={styles.meta}>
        <span><Glyph name="users" size={15} /> {group.members === 1 ? "1 reader" : `${group.members} readers`}</span>
        <span><Glyph name="calendar" size={15} /> Finish by {niceDate(group.targetDate)}</span>
      </span>
      {group.isMember && <progress max={100} value={percent} aria-label={`You have read ${percent}%`} />}
      <span className={styles.go}>{group.isMember ? "Open group" : "See the group"}</span>
    </Link>
  );
}
