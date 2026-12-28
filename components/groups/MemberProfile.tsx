"use client";
import { useId, useRef } from "react";
import { Avatar } from "@/components/avatar/Avatar";
import { toTraits } from "@/lib/avatar/traits";
import styles from "./Circle.module.css";

export interface ProfileCard {
  name: string;
  avatar: unknown;
  bio: string;
  /** "Creator", "Admin" or "Member". */
  role: string;
  /** How far they have read, in words. */
  progress: string;
}

/** A button that opens a small popup with a member's avatar, bio and progress. */
export function MemberProfile({ card, className, children }: { card: ProfileCard; className?: string; children: React.ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  return (
    <>
      <button type="button" className={className ?? styles.profileButton} onClick={() => dialog.current?.showModal()}>{children}</button>
      <dialog ref={dialog} className={styles.dialog} aria-labelledby={title} onClick={(e) => { if (e.target === dialog.current) dialog.current?.close(); }}>
        <div className={styles.profile}>
          <Avatar traits={toTraits(card.avatar)} size={120} />
          <h2 id={title}>{card.name}</h2>
          <span className={styles.role}>{card.role}</span>
          <p className={card.bio ? styles.bio : styles.noBio}>{card.bio || "They haven't written a bio yet."}</p>
          <p className={styles.progress}>{card.progress}</p>
          <button type="button" className={styles.close} onClick={() => dialog.current?.close()}>Close</button>
        </div>
      </dialog>
    </>
  );
}
