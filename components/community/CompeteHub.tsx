"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { EmptyState } from "@/components/community/EmptyState";
import { createClient } from "@/lib/supabase/client";
import { competitionMessage, TYPE_LABELS, type CompetitionCard, type Invite } from "@/lib/community/scoring";
import styles from "./Compete.module.css";

type Scope = "browse" | "mine" | "history";
const SCOPES: { id: Scope; label: string }[] = [
  { id: "browse", label: "Browse" },
  { id: "mine", label: "My competitions" },
  { id: "history", label: "History" },
];
const EMPTY: Record<Scope, { title: string; description: string }> = {
  browse: { title: "Nothing to join yet", description: "No public competitions are open right now. Start one and invite your club." },
  mine: { title: "You're not in any competition", description: "Join one from Browse, or start your own." },
  history: { title: "No finished competitions yet", description: "When a competition you're in ends, its results show up here." },
};

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });

export function CompetitionCardView({ item }: { item: CompetitionCard }) {
  return (
    <li className={styles.card}>
      <div className={styles.meta}>
        <span className={`${styles.pill} ${item.phase === "live" ? styles.live : ""}`}>{item.phase === "live" ? "Live" : item.phase === "upcoming" ? "Starts soon" : "Finished"}</span>
        <span className={styles.pill}>{TYPE_LABELS[item.type]}</span>
        {item.genre !== "general" && <span className={styles.pill}>{item.genre}</span>}
        {item.visibility === "private" && <span className={styles.pill}>Private</span>}
      </div>
      <h3>
        <Link href={`/community/compete/${item.id}`}>{item.title}</Link>
      </h3>
      <p className="muted">
        {day(item.startsAt)} to {day(item.endsAt)} · {item.members} {item.members === 1 ? "reader" : "readers"}
        {item.type === "club" ? ` · ${item.teams} clubs` : ""}
        {item.ownerName ? ` · by ${item.ownerName}` : ""}
      </p>
      {item.myRank !== null && <p>You finished #{item.myRank}.</p>}
      {item.joined && item.myRank === null && <p className="muted">You&apos;re in.</p>}
    </li>
  );
}

function InviteRow({ invite, onDone }: { invite: Invite; onDone: () => void }) {
  const [group, setGroup] = useState(invite.myClubs[0]?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function respond(accept: boolean) {
    setBusy(true);
    setError(null);
    const { error: failed } = await createClient().rpc("competition_respond", { p_invite: invite.id, p_accept: accept, p_group: invite.type === "club" ? group || null : null });
    setBusy(false);
    if (failed) setError(competitionMessage(failed));
    else onDone();
  }

  return (
    <li className={styles.card}>
      <h3>{invite.title}</h3>
      <p className="muted">
        {invite.inviterName ?? "A reader"} invited you to a {TYPE_LABELS[invite.type].toLowerCase()}. It ends {day(invite.endsAt)}.
      </p>
      {invite.type === "club" && (
        <label className={styles.field}>
          Enter as club
          <select value={group} onChange={(e) => setGroup(e.target.value)}>
            {invite.myClubs.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </label>
      )}
      {error && <p className={styles.error} role="alert">{error}</p>}
      <div className={styles.actions}>
        <button type="button" className="button" disabled={busy} onClick={() => respond(true)}>Accept</button>
        <button type="button" className="button quiet" disabled={busy} onClick={() => respond(false)}>Decline</button>
      </div>
    </li>
  );
}

interface Props {
  lists: Record<Scope, CompetitionCard[]>;
  invites: Invite[];
}

export function CompeteHub({ lists, invites }: Props) {
  const router = useRouter();
  const [scope, setScope] = useState<Scope>(invites.length > 0 ? "mine" : "browse");
  const items = lists[scope];

  return (
    <div className={styles.page}>
      <div className={styles.head}>
        <div>
          <h1>Compete</h1>
          <p className="muted">Race a friend, a club or the whole community. Points come only from real reading.</p>
        </div>
        <Link href="/community/compete/new" className="button">Start a competition</Link>
      </div>

      {invites.length > 0 && (
        <section aria-label="Invitations">
          <h2>Invitations</h2>
          <ul className={styles.grid}>
            {invites.map((invite) => (
              <InviteRow key={invite.id} invite={invite} onDone={() => router.refresh()} />
            ))}
          </ul>
        </section>
      )}

      <div className={styles.tabs} role="group" aria-label="Competition lists">
        {SCOPES.map((s) => (
          <button key={s.id} type="button" className={styles.tab} aria-pressed={scope === s.id} onClick={() => setScope(s.id)}>{s.label}</button>
        ))}
      </div>

      {items.length === 0 ? (
        <EmptyState {...EMPTY[scope]} />
      ) : (
        <ul className={styles.grid}>
          {items.map((item) => (
            <CompetitionCardView key={item.id} item={item} />
          ))}
        </ul>
      )}
    </div>
  );
}
