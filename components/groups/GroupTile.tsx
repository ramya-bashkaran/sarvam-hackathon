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

/** A group in a list: a cover in the colours of its book, then what it reads and when it finishes. */
export function GroupTile({ group }: { group: Group }) {
  const percent = Math.round(((group.reach + 1) / group.chapterCount) * 100);
  return (
    <article className={styles.card} data-theme={group.genre} style={themeStyle(group.genre)}>
      <div className={styles.cover}>
        <span className={styles.icon}><Glyph name={ICONS[group.genre]} size={30} /></span>
        <span className={styles.tag}>{THEMES[group.genre].name}</span>
      </div>
      <div className={styles.body}>
        <h3 className={styles.name}>{group.name}</h3>
        <p className={styles.book}>{group.title}{group.author && ` · ${group.author}`}</p>
        {group.about && <p className={styles.about}>{group.about}</p>}
        <p className={styles.meta}>
          <span><Glyph name="users" size={15} /> {group.members === 1 ? "1 reader" : `${group.members} readers`}</span>
          <span><Glyph name="calendar" size={15} /> Finish by {niceDate(group.targetDate)}</span>
        </p>
        {group.isMember && <progress max={100} value={percent} aria-label={`You have read ${percent}%`} />}
        <Link className={styles.go} href={`/community/${group.id}`}>{group.isMember ? "Open group" : "Join group"} →</Link>
      </div>
    </article>
  );
}
