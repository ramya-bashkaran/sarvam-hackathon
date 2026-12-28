"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Bee } from "@/components/bee/Bee";
import { Glyph } from "@/components/Glyph";
import { EmptyState } from "@/components/community/EmptyState";
import { ProgressBar } from "@/components/community/ProgressBar";
import { daysLeft, newlyFinished, type Quest, type QuestBoard } from "@/lib/community/quests";
import styles from "./QuestBoardView.module.css";

const REFRESH_MS = 30_000;

function rewardText(q: Quest): string {
  const parts = [`${q.reward.xp} XP`, `${q.reward.points} points`];
  if (q.reward.badge) parts.push(`${q.reward.badge} badge`);
  if (q.reward.costume) parts.push(`${q.reward.costume} for BookieBee`);
  return parts.join(" · ");
}

function QuestCard({ quest, today }: { quest: Quest; today: string }) {
  const done = Boolean(quest.completedAt);
  const left = daysLeft(quest.endsOn, today);
  const team = quest.audience === "team";

  return (
    <li className={`${styles.card} ${done ? styles.done : ""}`}>
      <div className={styles.cardHead}>
        <span className={styles.badge}>{team ? quest.groupName ?? "Club" : quest.scope === "daily" ? "Daily" : "Weekly"}</span>
        <span className={styles.badge}>{done ? "Finished" : left <= 1 ? "Ends tonight" : `${left} days left`}</span>
      </div>
      <h3>{quest.title}</h3>
      <p className={styles.about}>{quest.description}</p>
      <ProgressBar value={quest.progress} max={quest.goal} label={`${quest.progress} of ${quest.goal}`} />
      {team && (
        <>
          <p className={styles.about}>
            You added {quest.myContribution}
            {quest.memberCap ? ` of up to ${quest.memberCap}` : ""}.
          </p>
          {quest.contributors.length > 0 && (
            <ul className={styles.people} aria-label="Who helped">
              {quest.contributors.map((c) => (
                <li key={c.name + c.contribution}>
                  {c.isMe ? "You" : c.name}: {c.contribution}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <p className={styles.reward}>
        {quest.claimedAt ? (
          <>
            <Glyph name="check" size={16} /> Earned {quest.xpGranted ?? 0} XP and {quest.pointsGranted ?? 0} points
          </>
        ) : done ? (
          <>This quest finished without your help, so it paid you nothing.</>
        ) : (
          <>
            <Glyph name="sparkle" size={16} /> {rewardText(quest)}
          </>
        )}
      </p>
    </li>
  );
}

export function QuestBoardView({ initial }: { initial: QuestBoard }) {
  const [board, setBoard] = useState(initial);
  const [celebrate, setCelebrate] = useState<Quest[]>([]);
  const [stale, setStale] = useState(false);
  const latest = useRef(initial.quests);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/community/quests", { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const next = (await res.json()) as QuestBoard;
      const finished = newlyFinished(latest.current, next.quests).filter((q) => q.claimedAt);
      latest.current = next.quests;
      setBoard(next);
      setStale(false);
      if (finished.length > 0) setCelebrate(finished);
    } catch {
      setStale(true);
    }
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, REFRESH_MS);
    const onShow = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onShow);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [refresh]);

  const groups: { title: string; quests: Quest[] }[] = [
    { title: "Today", quests: board.quests.filter((q) => q.scope === "daily") },
    { title: "This week", quests: board.quests.filter((q) => q.scope === "weekly" && q.audience === "individual") },
    { title: "Your clubs this week", quests: board.quests.filter((q) => q.audience === "team") },
  ].filter((g) => g.quests.length > 0);

  return (
    <div className={styles.container}>
      <header className={styles.header}>
        <div>
          <h1>Reading Quests</h1>
          <p className="muted">Read, take quizzes, join sprints and help other readers. Your progress is counted for you.</p>
        </div>
        <div className={styles.totals} aria-label="Your community totals">
          <span>Level {board.totals.level}</span>
          <span>{board.totals.xp} XP</span>
          <span>{board.totals.points} points</span>
        </div>
      </header>

      {stale && (
        <p role="status" className={styles.stale}>
          Couldn&apos;t refresh just now. What you see may be a little behind.{" "}
          <button type="button" className="button quiet" onClick={() => void refresh()}>
            Try again
          </button>
        </p>
      )}

      <div aria-live="polite">
        {celebrate.length > 0 && (
          <section className={styles.reveal}>
            <Bee outfit="general" size={88} action="dance" />
            <div>
              <h2>{celebrate.length === 1 ? "Quest finished!" : "Quests finished!"}</h2>
              <ul>
                {celebrate.map((q) => (
                  <li key={q.id}>
                    {q.title}: +{q.xpGranted ?? 0} XP, +{q.pointsGranted ?? 0} points
                    {q.reward.badge ? `, ${q.reward.badge} badge` : ""}
                    {q.reward.costume ? `, ${q.reward.costume}` : ""}
                  </li>
                ))}
              </ul>
              <button type="button" className="button quiet" onClick={() => setCelebrate([])}>
                Close
              </button>
            </div>
          </section>
        )}
      </div>

      {groups.length === 0 ? (
        <EmptyState title="No quests right now" description="Check back soon. New quests start every day." />
      ) : (
        groups.map((g) => (
          <section key={g.title} aria-labelledby={`quests-${g.title}`}>
            <h2 id={`quests-${g.title}`} className={styles.sectionTitle}>{g.title}</h2>
            <ul className={styles.grid}>
              {g.quests.map((q) => (
                <QuestCard key={q.id} quest={q} today={board.today} />
              ))}
            </ul>
          </section>
        ))
      )}

      <section aria-labelledby="quest-history">
        <h2 id="quest-history" className={styles.sectionTitle}>Recent rewards</h2>
        {board.history.length === 0 ? (
          <p className="muted">Finish a quest and it will show up here.</p>
        ) : (
          <ul className={styles.history}>
            {board.history.map((h) => (
              <li key={`${h.id}`}>
                <span>
                  {h.title}
                  {h.groupName ? ` (${h.groupName})` : ""}
                </span>
                <span className="muted">
                  +{h.xpGranted ?? 0} XP, +{h.pointsGranted ?? 0} points · {new Date(h.claimedAt).toLocaleDateString()}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
