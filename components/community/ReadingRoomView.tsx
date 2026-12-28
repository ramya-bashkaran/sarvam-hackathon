"use client";
import { useEffect, useState, useCallback } from "react";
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
  const [showCelebration, setShowCelebration] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [presenceList, setPresenceList] = useState<Set<string>>(new Set());
  const [attendanceSecs, setAttendanceSecs] = useState(initialDetail.attendance.secondsPresent);

  const room = detail.room;
  const session = detail.session;
  const targetSeconds = session?.targetSeconds ?? 1500;
  const isHost = room.isHost;

  const refetchRoom = useCallback(async () => {
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("reading_room_home", { p_room_id: room.id });
      if (error) throw error;
      if (data) {
        const d = data as ReadingRoomDetail;
        setDetail(d);
        if (d.session) {
          setElapsed(d.session.elapsedSeconds);
          setStatus(d.session.status);
          if (d.session.status === "completed" && status !== "completed") {
            setShowCelebration(true);
          }
        }
        setAttendanceSecs(d.attendance.secondsPresent);
      }
    } catch (err) {
      console.error("Failed to refetch room:", err);
    }
  }, [room.id, status]);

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

    const doHeartbeat = async () => {
      try {
        const { data } = await supabase.rpc("room_heartbeat", {
          p_room_id: room.id,
          p_session_id: session?.id ?? null,
        });
        if (data && typeof (data as { secondsPresent?: number }).secondsPresent === "number") {
          setAttendanceSecs((data as { secondsPresent: number }).secondsPresent);
        }
      } catch (err) {
        console.error("Heartbeat error:", err);
      }
    };

    doHeartbeat();
    const timer = setInterval(doHeartbeat, 15000);
    return () => clearInterval(timer);
  }, [room.id, session?.id]);

  // Realtime channel subscription for Room presence and postgres updates
  useEffect(() => {
    const supabase = createClient();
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
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "room_members",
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

  // Host Controls
  const handleStart = async () => {
    setActionLoading(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("room_timer_start", { p_room_id: room.id });
      if (error) throw error;
      setStatus("running");
      await refetchRoom();
    } catch (err) {
      alert((err as { message?: string })?.message || "Failed to start sprint.");
    } finally {
      setActionLoading(false);
    }
  };

  const handlePause = async () => {
    if (!session?.id) return;
    setActionLoading(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("room_timer_pause", {
        p_room_id: room.id,
        p_session_id: session.id,
      });
      if (error) throw error;
      setStatus("paused");
      await refetchRoom();
    } catch (err) {
      alert((err as { message?: string })?.message || "Failed to pause sprint.");
    } finally {
      setActionLoading(false);
    }
  };

  const handleResume = async () => {
    if (!session?.id) return;
    setActionLoading(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("room_timer_resume", {
        p_room_id: room.id,
        p_session_id: session.id,
      });
      if (error) throw error;
      setStatus("running");
      await refetchRoom();
    } catch (err) {
      alert((err as { message?: string })?.message || "Failed to resume sprint.");
    } finally {
      setActionLoading(false);
    }
  };

  const handleComplete = async () => {
    if (!session?.id) return;
    if (!confirm("Complete this reading sprint and award attendance XP to participants?")) return;

    setActionLoading(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("room_timer_complete", {
        p_room_id: room.id,
        p_session_id: session.id,
      });
      if (error) throw error;
      setStatus("completed");
      setShowCelebration(true);
      await refetchRoom();
    } catch (err) {
      alert((err as { message?: string })?.message || "Failed to complete sprint.");
    } finally {
      setActionLoading(false);
    }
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
    navigator.clipboard.writeText(room.inviteCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2500);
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
            Leave Room
          </button>
        </div>
      </div>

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
                    onClick={handleStart}
                    disabled={actionLoading}
                  >
                    <Glyph name="target" size={16} /> Start 25m Sprint
                  </button>
                )}

                {status === "running" && (
                  <>
                    <button
                      type="button"
                      className="button quiet"
                      onClick={handlePause}
                      disabled={actionLoading}
                    >
                      ❚❚ Pause
                    </button>
                    <button
                      type="button"
                      className="button primary"
                      onClick={handleComplete}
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
                      onClick={handleResume}
                      disabled={actionLoading}
                    >
                      ▶ Resume Sprint
                    </button>
                    <button
                      type="button"
                      className="button quiet"
                      onClick={handleComplete}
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
              Great quiet reading sprint! Attendance has been counted and rewards have been recorded to your community ledger.
            </p>

            <div className={styles.celebrationRewards}>
              <span className={styles.rewardPill}>+50 XP</span>
              <span className={styles.rewardPill}>+25 Points</span>
            </div>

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
