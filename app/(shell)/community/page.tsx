import type { Metadata } from "next";
import Link from "next/link";
import { Bee } from "@/components/bee/Bee";
import { Glyph, type GlyphName } from "@/components/Glyph";
import { GroupSearch } from "@/components/groups/GroupSearch";
import { GroupTile } from "@/components/groups/GroupTile";
import tile from "@/components/groups/GroupTile.module.css";
import type { Group } from "@/lib/groups/types";
import { requireReader } from "@/lib/supabase/server";
import styles from "./community.module.css";

export const metadata: Metadata = { title: "Community" };

export default async function CommunityPage() {
  const { supabase } = await requireReader();
  const { data, error } = await supabase.rpc("groups_list");
  if (error) throw new Error(`Could not load the groups: ${error.message}`);
  const { mine, open } = data as { mine: Group[]; open: Group[] };
  const readers = mine.reduce((sum, group) => sum + group.members, 0);
  const stats: { icon: GlyphName; value: number; label: string }[] = [
    { icon: "users", value: mine.length, label: mine.length === 1 ? "Group you are in" : "Groups you are in" },
    { icon: "book", value: readers, label: "Readers in your groups" },
    { icon: "sparkle", value: open.length, label: open.length === 1 ? "Group you can join" : "Groups you can join" },
  ];

  return (
    <div className={styles.page}>
      <header>
        <h1>Community</h1>
        <p className="muted">Find your people. Share your stories. Grow together.</p>
      </header>

      <section className={styles.hero}>
        <div className={styles.heroBody}>
          <h2>Read a book together</h2>
          <p>Pick a book and a date, and send your friends a link. Each chapter&apos;s discussion opens when you reach it, so nobody spoils the story.</p>
          <Link className="button" href="/community/new"><Glyph name="plus" size={18} /> Start a group</Link>
        </div>
        <div className={styles.heroArt}><Bee outfit="children" size={120} wander /></div>
      </section>

      <ul className={styles.stats}>
        {stats.map((s) => (
          <li key={s.label} className={styles.stat}>
            <span className={styles.statIcon}><Glyph name={s.icon} size={22} /></span>
            <span>
              <strong>{s.value}</strong>
              <small>{s.label}</small>
            </span>
          </li>
        ))}
      </ul>

      {mine.length > 0 && (
        <section className="stack">
          <div className={styles.head}><h2>Your groups</h2><p className="muted small">Pick up where your group has got to</p></div>
          <ul className={tile.grid}>{mine.map((group) => <li key={group.id}><GroupTile group={group} /></li>)}</ul>
        </section>
      )}

      {open.length > 0 && (
        <section className="stack">
          <div className={styles.head}><h2>Groups you can join</h2><p className="muted small">Find a group reading something you like</p></div>
          <GroupSearch groups={open} />
        </section>
      )}

      <section className={styles.tip}>
        <Bee size={64} animated={false} />
        <div>
          <h2>Reading is even sweeter together</h2>
          <p>Invite a friend, share your favourite book and make new reading memories.</p>
        </div>
      </section>
    </div>
  );
}
