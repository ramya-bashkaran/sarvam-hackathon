"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { BattlePlayer } from "@/components/community/BattlePlayer";
import { ChatRoom } from "@/components/community/ChatRoom";
import { createClient } from "@/lib/supabase/client";
import { competitionMessage, TYPE_LABELS, type CompetitionView } from "@/lib/community/scoring";
import styles from "./Compete.module.css";

const SCORING_LABELS: Record<string, string> = {
  chapter: "chapter", quiz: "quiz", mystery: "mystery", room: "room session", battle: "right answer", speed: "speed bonus",
};
const stamp = (iso: string) => new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

interface Props {
  initial: CompetitionView;
  myClubs: { id: string; name: string }[];
}

export function CompetitionPage({ initial, myClubs }: Props) {
  const router = useRouter();
  const [view, setView] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [group, setGroup] = useState(myClubs[0]?.id ?? "");
  const [people, setPeople] = useState<{ id: string; name: string }[] | null>(null);
  const [invitee, setInvitee] = useState("");
  const [note, setNote] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const { data } = await createClient().rpc("competition_view", { p_id: initial.id });
    if (data) setView(data as CompetitionView);
  }, [initial.id]);

  // Live ranks: any score change in this competition refreshes the board.
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`competition-scores-${initial.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "competition_scores", filter: `competition_id=eq.${initial.id}` }, () => void refresh())
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [initial.id, refresh]);

  useEffect(() => {
    if (!view.isOwner || view.status !== "open" || people) return;
    void createClient().rpc("competition_people").then(({ data }) => setPeople((data as { id: string; name: string }[]) ?? []));
  }, [view.isOwner, view.status, people]);

  async function act(run: () => PromiseLike<{ error: unknown }>, done?: string) {
    setBusy(true);
    setError(null);
    setNote(null);
    const { error: failed } = await run();
    setBusy(false);
    if (failed) return setError(competitionMessage(failed));
    if (done) setNote(done);
    await refresh();
    router.refresh();
  }

  const supabase = createClient();
  const joined = view.joined && !view.disqualified;
  const live = view.phase === "live";
  const needsClub = view.type === "club";

  return (
    <div className={styles.page}>
      <div className={styles.head}>
        <div>
          <h2>{view.title}</h2>
          <div className={styles.meta}>
            <span className={`${styles.pill} ${live ? styles.live : ""}`}>{live ? "Live" : view.phase === "upcoming" ? "Starts soon" : "Finished"}</span>
            <span className={styles.pill}>{TYPE_LABELS[view.type]}</span>
            {view.genre !== "general" && <span className={styles.pill}>{view.genre}</span>}
            {view.visibility === "private" && <span className={styles.pill}>Private</span>}
          </div>
          <p className="muted">{stamp(view.startsAt)} to {stamp(view.endsAt)} · {view.members} {view.members === 1 ? "reader" : "readers"}</p>
          {view.about && <p>{view.about}</p>}
          <p className="muted">
            Points: {Object.entries(view.scoring).filter(([, v]) => v).map(([k, v]) => `${v} per ${SCORING_LABELS[k]}`).join(", ")}.
          </p>
        </div>
        {(view.canJoin || (view.invited && !view.joined)) && view.phase !== "ended" && (
          <div className={styles.actions}>
            {needsClub && (
              <select aria-label="Enter as club" value={group} onChange={(e) => setGroup(e.target.value)}>
                {myClubs.length === 0 && <option value="">No clubs yet</option>}
                {myClubs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            )}
            <button
              type="button" className="button" disabled={busy || (needsClub && !group)}
              onClick={() => view.invited && !view.canJoin ? setError("Accept the invitation on the Compete page.") : act(() => supabase.rpc("competition_join", { p_id: view.id, p_group: needsClub ? group : null }), "You're in. Good luck!")}
            >
              Join
            </button>
          </div>
        )}
      </div>

      {error && <p className={styles.error} role="alert">{error}</p>}
      {note && <p role="status">{note}</p>}
      {view.disqualified && <p className={styles.error}>You were removed from the standings by the organiser.</p>}

      {view.type === "quiz_battle" && joined && live && <BattlePlayer competitionId={view.id} onScored={() => void refresh()} />}

      {view.phase === "ended" && view.results.length > 0 && (
        <section className={styles.panel} aria-label="Results">
          <h3>Results</h3>
          <ol className={styles.board}>
            {view.results.map((r) => (
              <li key={`${r.rank}-${r.name}`} className={styles.row}>
                <span className={styles.rank}>#{r.rank}</span>
                <span>{r.name}{r.isClub ? " (club)" : ""}{r.xp > 0 ? ` · +${r.xp} XP` : ""}</span>
                <span className={styles.points}>{r.points}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <div className={styles.split}>
        <section className={styles.panel} aria-label="Leaderboard">
          <h3>Leaderboard</h3>
          {view.leaders.length === 0 ? (
            <p className="muted">No one has scored yet.</p>
          ) : (
            <ol className={styles.board}>
              {view.leaders.map((l) => (
                <li key={l.userId} className={`${styles.row} ${l.isMe ? styles.me : ""}`}>
                  <span className={styles.rank}>#{l.rank}</span>
                  <span>
                    {l.isMe ? "You" : l.name}
                    {l.clubName ? <span className="muted"> · {l.clubName}</span> : null}
                  </span>
                  <span className={styles.points}>
                    {l.points}
                    {view.isOwner && !l.isMe && view.status === "open" && (
                      <button
                        type="button" className="button quiet" disabled={busy} aria-label={`Remove ${l.name} from the standings`}
                        onClick={() => confirm(`Remove ${l.name} from the standings?`) && act(() => supabase.rpc("competition_disqualify", { p_id: view.id, p_user: l.userId }))}
                      >
                        Remove
                      </button>
                    )}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>

        <div className={styles.page}>
          {view.type === "club" && (
            <section className={styles.panel} aria-label="Clubs">
              <h3>Clubs</h3>
              <ol className={styles.board}>
                {view.teams.map((t) => (
                  <li key={t.groupId} className={`${styles.row} ${t.groupId === view.myGroupId ? styles.me : ""}`}>
                    <span className={styles.rank}>#{t.rank}</span>
                    <span>{t.name} <span className="muted">· {t.members} readers</span></span>
                    <span className={styles.points}>{t.points}</span>
                  </li>
                ))}
              </ol>
            </section>
          )}

          {view.isOwner && view.status === "open" && (
            <section className={styles.panel} aria-label="Invite">
              <h3>Invite a reader</h3>
              {people && people.length === 0 ? (
                <p className="muted">You can invite people from your clubs. Join or start a club first.</p>
              ) : (
                <div className={styles.actions}>
                  <select aria-label="Reader to invite" value={invitee} onChange={(e) => setInvitee(e.target.value)}>
                    <option value="">Choose a reader</option>
                    {(people ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                  <button type="button" className="button" disabled={busy || !invitee} onClick={() => act(() => supabase.rpc("competition_invite", { p_id: view.id, p_user: invitee }), "Invitation sent.")}>
                    Invite
                  </button>
                </div>
              )}
            </section>
          )}

          {view.isOwner && view.flags.length > 0 && (
            <section className={styles.panel} aria-label="Review">
              <h3>Worth a look</h3>
              <ul className={styles.board}>
                {view.flags.map((f) => (
                  <li key={`${f.userId}-${f.reason}-${f.day}`} className={styles.row}>
                    <span />
                    <span>{f.name}: {f.reason === "too_fast" ? "chapters too close together" : "hit the daily limit"}</span>
                    <span className="muted">{f.day}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>

      {view.channelId && <ChatRoom channelId={view.channelId} title="Competition chat" subtitle="Results and cheers from the people in it" />}
    </div>
  );
}
