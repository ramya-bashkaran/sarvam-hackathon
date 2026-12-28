import Link from "next/link";
import { Avatar } from "@/components/avatar/Avatar";
import { toTraits } from "@/lib/avatar/traits";
import type { Person } from "@/lib/groups/types";
import type { Ranked } from "@/lib/play/badges";
import styles from "./Circle.module.css";
import { TrophyIcon } from "./GroupIcons";
import { MemberProfile } from "./MemberProfile";

const MEDALS = ["🥇", "🥈", "🥉"];

/** Who has earned the most XP in this group only, this week or this month. Tap a reader to see their profile. */
export function GroupLeaderboard({ groupId, ranked, people, numbers, month }: { groupId: string; ranked: Ranked[]; people: Person[]; numbers: number[]; month: boolean }) {
  const byId = new Map(people.map((p) => [p.id, p]));
  const other = `/community/${groupId}?tab=ranks${month ? "" : "&by=month"}`;
  return (
    <section className={styles.panel}>
      <div className={styles.sectionHead}>
        <h2><TrophyIcon /> Group champions</h2>
        <Link className={styles.pill} href={other}>{month ? "This month · show week" : "This week · show month"}</Link>
      </div>
      <p className={styles.hint}>Rankings use only what this group&apos;s readers earned. XP comes from quizzes, conversations, cards, recall and games. Reading faster doesn&apos;t earn more.</p>
      <ol className={styles.list}>
        {ranked.map((r) => {
          const person = byId.get(r.id);
          const read = person ? numbers.filter((n) => n <= person.reach).length : 0;
          const role = person?.isOwner ? "Creator" : person?.isAdmin ? "Admin" : "Member";
          const progress = read === 0 ? "Not started" : `Chapter ${read} of ${numbers.length}`;
          return (
            <li key={r.id} className={styles.item} data-me={r.isMe || undefined}>
              <span className={styles.rank}>{MEDALS[r.rank - 1] ?? r.rank}</span>
              <div className={styles.who}>
                <MemberProfile card={{ name: r.name, avatar: r.avatar, bio: person?.bio ?? "", role, progress }}>
                  <Avatar traits={toTraits(r.avatar)} size={44} />
                  <span className={styles.who}>
                    <strong className={styles.name}>{r.name}{r.isMe && " (you)"}</strong>
                    <span className={styles.sub}>{role}</span>
                  </span>
                </MemberProfile>
              </div>
              <span className={styles.score}>{r.xp.toLocaleString("en-IN")}<small>XP</small></span>
            </li>
          );
        })}
      </ol>
      {ranked.length < 2 && <p className={styles.empty}>Nobody else has joined yet. Invite people to start the race.</p>}
    </section>
  );
}
