"use client";
import { useState } from "react";
import { Glyph } from "@/components/Glyph";
import type { Group } from "@/lib/groups/types";
import { THEMES } from "@/lib/themes";
import { GroupTile } from "./GroupTile";
import styles from "./GroupTile.module.css";

/** A grid of groups with a box to narrow them down by name, book or genre. */
export function GroupSearch({ groups }: { groups: Group[] }) {
  const [query, setQuery] = useState("");
  const words = query.trim().toLowerCase();
  const shown = groups.filter((g) => `${g.name} ${g.title} ${g.author} ${THEMES[g.genre].name}`.toLowerCase().includes(words));

  return (
    <div className="stack">
      <label className={styles.search}>
        <Glyph name="search" size={18} />
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search groups, books or genres" aria-label="Search groups" />
      </label>
      {shown.length > 0
        ? <ul className={styles.grid}>{shown.map((group) => <li key={group.id}><GroupTile group={group} /></li>)}</ul>
        : <p className="muted">No groups match that. Try another word.</p>}
    </div>
  );
}
