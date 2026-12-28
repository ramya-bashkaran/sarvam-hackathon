import type { Group } from "@/lib/groups/types";
import { GroupTile } from "./GroupTile";
import tile from "./GroupTile.module.css";
import styles from "./GroupBrowser.module.css";

/** Your groups and the ones you can join. */
export function GroupBrowser({ mine, open }: { mine: Group[]; open: Group[] }) {
  return (
    <>
      {mine.length > 0 && (
        <section className={styles.section}>
          <div className={styles.head}><h2>Your reading circles</h2></div>
          <ul className={tile.grid}>{mine.map((group) => <li key={group.id}><GroupTile group={group} /></li>)}</ul>
        </section>
      )}

      {open.length > 0 && (
        <section className={styles.section}>
          <div className={styles.head}><h2>Popular reading circles</h2></div>
          <ul className={tile.grid}>{open.map((group) => <li key={group.id}><GroupTile group={group} /></li>)}</ul>
        </section>
      )}

      {mine.length + open.length === 0 && <p className={styles.empty}>No groups yet. Start the first one and invite your friends.</p>}
    </>
  );
}
