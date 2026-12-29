"use client";
import { useState } from "react";
import Link from "next/link";
import { Glyph } from "@/components/Glyph";
import { EmptyState } from "@/components/community/EmptyState";
import { CreateRoomModal, type RoomBook } from "@/components/community/CreateRoomModal";
import { JoinRoomByCode } from "@/components/community/JoinRoomByCode";
import { formatTime, remainingSeconds, type ReadingRoomSummary } from "@/lib/community/rooms";
import { THEMES, type ThemeKey } from "@/lib/themes";
import styles from "@/app/(shell)/community/rooms/rooms.module.css";

interface Props {
  initialRooms: ReadingRoomSummary[];
  weeklyStreak: number;
  myBooks: RoomBook[];
  myGroups: { id: string; name: string }[];
}

export function RoomsHub({ initialRooms, weeklyStreak, myBooks, myGroups }: Props) {
  const [rooms] = useState<ReadingRoomSummary[]>(initialRooms);
  const [selectedGenre, setSelectedGenre] = useState<string>("all");
  const [showCreateModal, setShowCreateModal] = useState(false);

  const filteredRooms = selectedGenre === "all"
    ? rooms
    : rooms.filter((r) => r.genre === selectedGenre);

  const genreList: { key: string; label: string }[] = [
    { key: "all", label: "All genres" },
    ...Object.entries(THEMES).map(([k, t]) => ({ key: k, label: t.name })),
  ];

  return (
    <div className={styles.container}>
      <header className={styles.header}>
        <div>
          <h1>Reading rooms</h1>
          <p className="muted">
            Read quietly together. Set a timer, see who&apos;s here, and come back each week to keep a streak.
          </p>
        </div>
        <button
          type="button"
          className="button primary"
          onClick={() => setShowCreateModal(true)}
        >
          <Glyph name="plus" size={16} /> Open a room
        </button>
      </header>

      {/* Streak banner */}
      <div className={styles.streakBanner}>
        <div className={styles.streakInfo}>
          <span className={styles.streakIcon}>🔥</span>
          <div className={styles.streakText}>
            <h3>
              {weeklyStreak > 0
                ? `${weeklyStreak}-week reading streak`
                : "Start a weekly reading streak"}
            </h3>
            <p>
              {weeklyStreak >= 2
                ? "You've won the Scholar Cap for your bee. Join a room each week to keep your streak."
                : "Join a room two weeks in a row to win a badge and a Scholar Cap for your bee."}
            </p>
          </div>
        </div>
        <JoinRoomByCode />
      </div>

      {/* Action and Filter bar */}
      <div className={styles.actionBar}>
        <nav className={styles.genres} aria-label="Filter rooms by genre">
          {genreList.map((g) => (
            <button
              key={g.key}
              type="button"
              className={`${styles.genreChip} ${selectedGenre === g.key ? styles.active : ""}`}
              onClick={() => setSelectedGenre(g.key)}
            >
              {g.label}
            </button>
          ))}
        </nav>
      </div>

      {/* Room list */}
      {filteredRooms.length === 0 ? (
        <EmptyState
          title="No reading rooms right now"
          description={
            selectedGenre === "all"
              ? "Open the first one, and others can join you."
              : `No rooms for ${THEMES[selectedGenre as keyof typeof THEMES]?.name.toLowerCase()} books yet. Open one, or pick another genre.`
          }
          action={
            <button
              type="button"
              className="button primary"
              onClick={() => setShowCreateModal(true)}
            >
              <Glyph name="plus" size={16} /> Open a room
            </button>
          }
        />
      ) : (
        <ul className={styles.grid}>
          {filteredRooms.map((room) => {
            const isRunning = room.sessionStatus === "running";
            const isPaused = room.sessionStatus === "paused";
            const isCompleted = room.sessionStatus === "completed";
            const remaining = remainingSeconds(room.targetSeconds, room.elapsedSeconds);

            return (
              <li key={room.id} className={styles.card}>
                <div className={styles.cardHead}>
                  <span className={styles.badge}>{THEMES[room.genre as ThemeKey]?.name || room.genre}</span>
                  {isRunning && (
                    <span className={`${styles.badge} ${styles.running}`}>
                      ● In Sprint ({formatTime(remaining)})
                    </span>
                  )}
                  {isPaused && (
                    <span className={`${styles.badge} ${styles.paused}`}>
                      ❚❚ Paused
                    </span>
                  )}
                  {isCompleted && (
                    <span className={`${styles.badge} ${styles.completed}`}>
                      ✓ Completed
                    </span>
                  )}
                  {!isRunning && !isPaused && !isCompleted && (
                    <span className={styles.badge}>
                      Ready to sprint
                    </span>
                  )}
                </div>

                <div className={styles.cardBody}>
                  <h2>{room.name}</h2>
                  {room.about && <p>{room.about}</p>}

                  <div className={styles.cardMeta}>
                    {room.bookTitle && (
                      <span className={styles.metaItem}>
                        <Glyph name="book" size={14} /> {room.bookTitle}
                      </span>
                    )}
                    {room.groupName && (
                      <span className={styles.metaItem}>
                        <Glyph name="users" size={14} /> {room.groupName}
                      </span>
                    )}
                  </div>
                </div>

                <div className={styles.cardFoot}>
                  <span className={styles.metaItem}>
                    <Glyph name="users" size={15} />
                    <span>{room.memberCount} / {room.capacity} readers</span>
                  </span>

                  <Link href={`/community/rooms/${room.id}`} className="button quiet">
                    Enter Room <span aria-hidden="true">→</span>
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {showCreateModal && (
        <CreateRoomModal
          books={myBooks}
          groups={myGroups}
          onClose={() => setShowCreateModal(false)}
        />
      )}
    </div>
  );
}
