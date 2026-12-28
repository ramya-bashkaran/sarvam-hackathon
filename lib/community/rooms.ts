import type { ThemeKey } from "@/lib/themes";
import type { CostumeKey } from "@/lib/types";

export type RoomSessionStatus = "idle" | "running" | "paused" | "completed" | "abandoned";

export interface ReadingRoomSummary {
  id: string;
  name: string;
  about: string;
  isPublic: boolean;
  capacity: number;
  genre: ThemeKey;
  memberCount: number;
  bookId: string | null;
  bookTitle: string | null;
  bookAuthor: string | null;
  groupId: string | null;
  groupName: string | null;
  sessionStatus: RoomSessionStatus;
  targetSeconds: number;
  elapsedSeconds: number;
  createdAt: string;
}

export interface RoomParticipant {
  id: string;
  displayName: string;
  avatar?: unknown;
  costume?: CostumeKey | string | null;
  isHost: boolean;
  isMe: boolean;
  joinedAt: string;
  lastSeenAt: string;
}

export interface ReadingRoomDetail {
  room: {
    id: string;
    name: string;
    about: string;
    isPublic: boolean;
    capacity: number;
    genre: ThemeKey;
    inviteCode: string | null;
    bookId: string | null;
    bookTitle: string | null;
    bookAuthor: string | null;
    groupId: string | null;
    groupName: string | null;
    ownerId: string;
    isHost: boolean;
    isMember: boolean;
    createdAt: string;
  };
  session: {
    id: string;
    hostId: string;
    status: RoomSessionStatus;
    targetSeconds: number;
    elapsedSeconds: number;
    startedAt: string | null;
    pausedAt: string | null;
    completedAt: string | null;
  } | null;
  channelId: string | null;
  members: RoomParticipant[];
  attendance: {
    secondsPresent: number;
    counted: boolean;
  };
  weeklyStreak: number;
}

/** Formats a second count as mm:ss (e.g. 1500 -> "25:00", 65 -> "01:05"). */
export function formatTime(seconds: number): string {
  const safeSec = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safeSec / 60);
  const secs = safeSec % 60;
  return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
}

/** Calculates remaining seconds from target and elapsed. */
export function remainingSeconds(target: number, elapsed: number): number {
  return Math.max(0, target - elapsed);
}

/** Calculates progress ratio 0..1 from elapsed and target seconds. */
export function timerProgress(elapsed: number, target: number): number {
  if (target <= 0) return 1;
  return Math.min(1, Math.max(0, elapsed / target));
}

/** Determines if attendance reaches the rewarded threshold (at least 50% or 300s). */
export function isAttendanceCounted(secondsPresent: number, targetSeconds = 1500): boolean {
  const threshold = Math.max(300, Math.floor(targetSeconds * 0.5));
  return secondsPresent >= threshold;
}
