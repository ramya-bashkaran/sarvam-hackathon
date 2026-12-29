"use client";
import { useEffect, useRef, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Glyph } from "@/components/Glyph";
import { Bee } from "@/components/bee/Bee";
import { ChatRoom } from "@/components/community/ChatRoom";
import { createClient } from "@/lib/supabase/client";
import { channelForRoom, trackPresence } from "@/lib/community/realtime";
import {
  formatTime,
  remainingSeconds,
  timerProgress,
  isAttendanceCounted,
  roomMessage,
  type ReadingRoomDetail,
  type RoomParticipant,
  type RoomSessionStatus,
} from "@/lib/community/rooms";
import { THEMES, type ThemeKey } from "@/lib/themes";
import styles from "./ReadingRoomView.module.css";

interface Props {
  initialDetail: ReadingRoomDetail;
}

export function ReadingRoomView({ initialDetail }: Props) {
  const router = useRouter();
  const [detail, setDetail] = useState<ReadingRoomDetail>(initialDetail);
  const [elapsed, setElapsed] = useState<number>(initialDetail.session?.elapsedSeconds ?? 0);
  const [status, setStatus] = useState<RoomSessionStatus>(initialDetail.session?.status ?? "idle");
  const [actionLoading, setActionLoading] = useState(false);
  const [problem, setProblem] = useState("");
  const [closed, setClosed] = useState(false);
  const [showCelebration, setShowCelebration] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [presenceList, setPresenceList] = useState<Set<string>>(new Set());
  const [attendanceSecs, setAttendanceSecs] = useState(initialDetail.attendance.secondsPresent);

  const room = detail.room;
  const session = detail.session;
  const targetSeconds = session?.targetSeconds ?? 1500;
  const isHost = room.isHost;

  // Kept in a ref, so a change of status doesn't rebuild refetchRoom and, with it, the live connection.
  const lastStatus = useRef(status);
  const refetchRoom = useCallback(async () => {
    const { data, error } = await createClient().rpc("reading_room_home", { p_room_id: room.id });
    if (error || !data) return console.error("Failed to refetch room:", error?.message);
    const d = data as ReadingRoomDetail;
    setDetail(d);
    setAttendanceSecs(d.attendance.secondsPresent);
    if (!d.session) return;
    if (d.session.status === "completed" && lastStatus.current !== "completed" && lastStatus.current !== "idle") setShowCelebration(true);
    lastStatus.current = d.session.status;
    setElapsed(d.session.elapsedSeconds);
    setStatus(d.session.status);
  }, [room.id]);

  // Timer tick for running sessions
  useEffect(() => {
    if (status !== "running") return;

    const interval = setInterval(() => {
      setElapsed((prev) => {
        const next = prev + 1;
        if (next >= targetSeconds) {
          // Timer reached target
          return targetSeconds;
        }
        return next;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [status, targetSeconds]);

  // Periodic heartbeat every 15s to update presence and record attendance
  useEffect(() => {
    const supabase = createClient();

    let beats = 0;
    const doHeartbeat = async () => {
      const { data, error } = await supabase.rpc("room_heartbeat", { p_room_id: room.id, p_session_id: session?.id ?? null });
      if (error) return console.error("Heartbeat error:", error.message);
      const beat = data as { ok: boolean; secondsPresent?: number; closed?: boolean };
      if (beat.closed) return setClosed(true);
      if (beat.ok && typeof beat.secondsPresent === "number") setAttendanceSecs(beat.secondsPresent);
      // Once a minute, catch up on anything the live connection missed.
      if (++beats % 4 === 0) void refetchRoom();
    };

    doHeartbeat();
    const timer = setInterval(doHeartbeat, 15000);
    return () => clearInterval(timer);
  }, [room.id, session?.id, refetchRoom]);

  // Realtime channel subscription for Room presence and postgres updates
  useEffect(() => {
    const supabase = createClient();
    let here = "";
    const chan = supabase.channel(channelForRoom(room.id), {
      config: { presence: { key: room.id } },
    });

    chan
      .on("presence", { event: "sync" }, () => {
        const state = chan.presenceState();
        const userIds = new Set<string>();
        for (const key of Object.keys(state)) {
          for (const item of state[key]) {
            const u = item as { userId?: string };
            if (u.userId) userIds.add(u.userId);
          }
        }
        setPresenceList(userIds);
        // Someone came in or left.
        const now = [...userIds].sort().join();
        if (now !== here) refetchRoom();
        here = now;
      })
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "room_sessions",
          filter: `room_id=eq.${room.id}`,
        },
        () => {
          refetchRoom();
        }
      )
      .subscribe(async (subStatus) => {
        if (subStatus === "SUBSCRIBED") {
          const { data: userData } = await supabase.auth.getUser();
          if (userData?.user?.id) {
            await trackPresence(chan, {
              userId: userData.user.id,
              displayName: "Reader",
              onlineAt: new Date().toISOString(),
            });
          }
        }
      });

    return () => {
      supabase.removeChannel(chan);
    };
  }, [room.id, refetchRoom]);

  /** One step of the host's timer. The database checks that it is the host, and that the step makes sense. */
  const timer = async (step: "start" | "pause" | "resume" | "complete") => {
    if (step === "complete" && !confirm("Finish this sprint for everyone?")) return;
    setActionLoading(true);
    setProblem("");
    const { error } = await createClient().rpc(`room_timer_${step}`, { p_room_id: room.id, ...(step !== "start" && { p_session_id: session?.id }) });
    if (error) setProblem(roomMessage(error));
    await refetchRoom();
    setActionLoading(false);
  };

  const handleClose = async () => {
    if (!confirm("Close this room for everyone? You can't open it again.")) return;
    const { error } = await createClient().rpc("close_reading_room", { p_room_id: room.id });
    if (error) return setProblem(roomMessage(error));
    router.push("/community/rooms");
  };

  const handleLeave = async () => {
    if (!confirm("Leave this reading room?")) return;
    try {
      const supabase = createClient();
      await supabase.rpc("leave_reading_room", { p_room_id: room.id });
      router.push("/community/rooms");
    } catch (err) {
      console.error("Failed to leave room:", err);
      router.push("/community/rooms");
    }
  };

  const copyInviteCode = () => {
    if (!room.inviteCode) return;
    navigator.clipboard.writeText(room.inviteCode).then(() => {
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2500);
    }, () => setProblem(`We couldn't copy the code. It is ${room.inviteCode}.`));
  };

  // Timer ring SVG calculations
  const remaining = remainingSeconds(targetSeconds, elapsed);
  const progress = timerProgress(elapsed, targetSeconds);
  const radius = 96;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - progress * circumference;

  const attendanceCounted = isAttendanceCounted(attendanceSecs, targetSeconds);
  const thresholdSecs = Math.max(300, Math.floor(targetSeconds * 0.5));

  return (
    <div className={styles.roomContainer}>
      {/* Top Header */}
      <div className={styles.topBar}>
        <div className={styles.roomTitleGroup}>
          <Link href="/community/rooms" className="button quiet" aria-label="Back to rooms">
            <span aria-hidden="true">←</span>
          </Link>
          <h1>{room.name}</h1>
          <span className={styles.genreTag}>{THEMES[room.genre as ThemeKey]?.name || room.genre}</span>
          {room.bookTitle && <span className="badge muted">📖 {room.bookTitle}</span>}
          {room.groupName && <span className="badge muted">👥 {room.groupName}</span>}
        </div>

        <div className={styles.topActions}>
          {room.inviteCode && (
            <button
              type="button"
              className={styles.inviteBadge}
              onClick={copyInviteCode}
              title="Click to copy invite code"
            >
              <Glyph name="link" size={14} />
              <span>{copiedCode ? "Copied!" : `Code: ${room.inviteCode}`}</span>
            </button>
          )}

          <button type="button" className="button quiet" onClick={handleLeave}>
            Leave room
          </button>
          {isHost && (
            <button type="button" className="button quiet" onClick={handleClose}>
              Close room
            </button>
          )}
        </div>
      </div>

      {closed && (
        <p className="notice" role="alert">The host has closed this room. <Link href="/community/rooms">Find another room</Link></p>
      )}
      {problem && <p className="error" role="alert">{problem}</p>}

      {/* Main Layout: Timer + Participants on Left, Chat on Right */}
      <div className={styles.layout}>
        <div className={styles.mainCol}>
          {/* Timer Card */}
          <div className={styles.timerCard}>
            <div className={styles.timerRingWrapper}>
              <svg className={styles.timerSvg} viewBox="0 0 220 220">
                <circle
                  className={styles.timerBgCircle}
                  cx="110"
                  cy="110"
                  r={radius}
                />
                <circle
                  className={styles.timerProgressCircle}
                  cx="110"
                  cy="110"
                  r={radius}
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeDashoffset}
                />
              </svg>

              <div className={styles.timerCenter}>
                <div className={styles.timerTime}>{formatTime(remaining)}</div>
                <div className={styles.timerLabel}>
                  {status === "running" && "In Sprint"}
                  {status === "paused" && "Sprint Paused"}
                  {status === "completed" && "Sprint Complete"}
                  {status === "idle" && "Ready to Sprint"}
                </div>
              </div>
            </div>

            {/* Host Controls */}
            {isHost && (
              <div className={styles.hostControls}>
                {(status === "idle" || status === "completed") && (
                  <button
                    type="button"
                    className="button primary"
                    onClick={() => void timer("start")}
                    disabled={actionLoading}
                  >
                    <Glyph name="target" size={16} /> Start the {Math.round(targetSeconds / 60)}-minute sprint
                  </button>
                )}

                {status === "running" && (
                  <>
                    <button
                      type="button"
                      className="button quiet"
                      onClick={() => void timer("pause")}
                      disabled={actionLoading}
                    >
                      ❚❚ Pause
                    </button>
                    <button
                      type="button"
                      className="button primary"
                      onClick={() => void timer("complete")}
                      disabled={actionLoading}
                    >
                      ✓ Complete Sprint
                    </button>
                  </>
                )}

                {status === "paused" && (
                  <>
                    <button
                      type="button"
                      className="button primary"
                      onClick={() => void timer("resume")}
                      disabled={actionLoading}
                    >
                      ▶ Resume Sprint
                    </button>
                    <button
                      type="button"
                      className="button quiet"
                      onClick={() => void timer("complete")}
                      disabled={actionLoading}
                    >
                      ✓ Complete Sprint
                    </button>
                  </>
                )}
              </div>
            )}

            {/* Attendance tracking for this reader */}
            <div className={styles.attendanceBanner}>
              <div className={styles.attendanceHeader}>
                <span>
                  <strong>Your Sprint Attendance:</strong> {formatTime(attendanceSecs)} / {formatTime(thresholdSecs)} required
                </span>
                {attendanceCounted ? (
                  <span className={styles.attendanceCounted}>
                    <Glyph name="check" size={14} /> Credit Earned (50 XP)
                  </span>
                ) : (
                  <span className="muted small">Stay present to earn XP</span>
                )}
              </div>
              <div className={styles.attendanceProgress}>
                <div
                  className={styles.attendanceBar}
                  style={{ width: `${Math.min(100, (attendanceSecs / thresholdSecs) * 100)}%` }}
                />
              </div>
            </div>
          </div>

          {/* Participants Card */}
          <div className={styles.participantsCard}>
            <div className={styles.participantsHead}>
              <h2>Readers in Room ({detail.members.length} / {room.capacity})</h2>
              <span className="muted small">🔥 {detail.weeklyStreak}-Week Streak</span>
            </div>

            <ul className={styles.participantsGrid}>
              {detail.members.map((m: RoomParticipant) => {
                const isOnline = presenceList.has(m.id) || m.isMe;

                return (
                  <li key={m.id} className={styles.participantItem}>
                    <div className={styles.participantAvatar}>
                      <Bee
                        outfit="general"
                        costume={m.costume ? (m.costume as "wizard" | "scholar" | "detective" | "crown" | "cape") : undefined}
                        action={status === "running" ? "flutter" : "idle"}
                        size={42}
                      />
                      {isOnline && <span className={styles.presenceDot} title="Online now" />}
                    </div>

                    <span className={styles.participantName}>
                      {m.displayName} {m.isMe && "(You)"}
                    </span>

                    {m.isHost && <span className={styles.participantBadge}>👑 Host</span>}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>

        {/* Embedded Chat Column */}
        {detail.channelId && (
          <div className={styles.chatCol}>
            <ChatRoom
              channelId={detail.channelId}
              title={`${room.name} Chat`}
              subtitle="Quiet room discussions and notes"
              canModerate={isHost}
              canPoll={isHost}
            />
          </div>
        )}
      </div>

      {/* Completion Celebration Overlay */}
      {showCelebration && (
        <div className={styles.celebrationOverlay} onClick={() => setShowCelebration(false)}>
          <div className={styles.celebrationModal} onClick={(e) => e.stopPropagation()}>
            <Bee
              outfit="general"
              costume="scholar"
              action="dance"
              size={96}
            />

            <h2>Sprint Completed! 🎉</h2>
            <p className="muted">
              {detail.attendance.counted
                ? "A good, quiet stretch of reading. Your reward is saved."
                : `You read along for ${formatTime(attendanceSecs)}. Stay for ${formatTime(thresholdSecs)} next time to earn a reward.`}
            </p>

            {detail.attendance.counted && (
              <div className={styles.celebrationRewards}>
                <span className={styles.rewardPill}>+50 XP</span>
                <span className={styles.rewardPill}>+25 Points</span>
              </div>
            )}

            {detail.weeklyStreak > 0 && (
              <p className="small text-amber-600 font-semibold">
                🔥 Weekly Sprint Streak Active: {detail.weeklyStreak} week{detail.weeklyStreak > 1 ? "s" : ""}!
              </p>
            )}

            <button
              type="button"
              className="button primary"
              onClick={() => setShowCelebration(false)}
            >
              Continue Reading
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
