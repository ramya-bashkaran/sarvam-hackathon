"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Avatar } from "@/components/avatar/Avatar";
import { AvatarBuilder } from "@/components/avatar/AvatarBuilder";
import { ProfileForm } from "./ProfileForm";
import { Glyph } from "@/components/Glyph";
import { GENRES } from "@/lib/genres";
import { createClient } from "@/lib/supabase/client";
import type { Profile } from "@/lib/types";
import styles from "./ProfileHero.module.css";

const BIO_MAX = 160;
/** How long the saved avatar's celebration shows before its popup closes. */
const CELEBRATE_MS = 1100;

/** A popup that opens as soon as it is shown, and closes on Escape, on the backdrop or with its button. */
function Popup({ label, wide, onClose, children }: { label: string; wide?: boolean; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog ref={dialog} className={`${styles.popup} ${wide ? styles.wide : ""}`} aria-label={label} onClose={onClose} onClick={(e) => { if (e.target === dialog.current) dialog.current?.close(); }}>
      <button type="button" className={styles.close} aria-label="Close" onClick={() => dialog.current?.close()}>✕</button>
      {children}
    </dialog>
  );
}

function BioForm({ profileId, bio, visible, onDone }: { profileId: string; bio: string; visible: boolean; onDone: () => void }) {
  const router = useRouter();
  const [text, setText] = useState(bio);
  const [shown, setShown] = useState(visible);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setFailed(false);
    const { error } = await createClient().from("profiles").upsert({ id: profileId, bio: text.trim(), can_be_followed: shown });
    setBusy(false);
    if (error) return setFailed(true);
    router.refresh();
    onDone();
  }

  return (
    <form className="stack" onSubmit={save}>
      <h2>Edit your bio</h2>
      <label>
        About you (shown to people in your groups)
        <textarea rows={4} maxLength={BIO_MAX} autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="Tell your reading circle about yourself…" />
      </label>
      <p className="muted small">{text.length} / {BIO_MAX}</p>
      <div className={styles.visibility}>
        <span id="visibility-label">People in my groups can follow me and see my XP and streak</span>
        <span className={styles.answer}>{shown ? "Yes" : "No"}</span>
        <button type="button" role="switch" className="switch" aria-checked={shown} aria-labelledby="visibility-label" onClick={() => setShown(!shown)} />
      </div>
      {failed && <p className="error" role="alert">We couldn&apos;t save that. Try again.</p>}
      <div className="row">
        <button className="button" disabled={busy}>{busy ? "Saving…" : "Save changes"}</button>
        <button type="button" className="button quiet" disabled={busy} onClick={onDone}>Cancel</button>
      </div>
    </form>
  );
}

/** The reader's identity: their avatar, with a pencil that opens the avatar maker, and an "About you" card whose Edit opens the bio. */
export function ProfileHero({ profile }: { profile: Profile }) {
  const [editing, setEditing] = useState<"avatar" | "bio" | "personality" | null>(null);
  const close = () => setEditing(null);
  const genres = profile.favourite_genres.slice(0, 3);

  return (
    <>
      <section className={styles.hero} aria-label="Your reading identity">
        <div className={styles.avatarWrap}>
          <div className={styles.ring}><Avatar traits={profile.avatar} size={142} label="Your avatar" /></div>
          <button type="button" className={styles.pencil} aria-label="Edit your avatar" onClick={() => setEditing("avatar")}>✎</button>
        </div>
        <div className={styles.info}>
          <span className={styles.eyebrow}>YOUR READING IDENTITY</span>
          <h2>{profile.display_name}</h2>
          <div className={styles.tags}>
            {genres.map((g) => <span key={g}><Glyph name="book" size={14} /> {GENRES[g]}</span>)}
            <span><Glyph name="calendar" size={14} /> {profile.daily_minutes} min a day</span>
            {profile.can_be_followed && <span><Glyph name="users" size={14} /> Visible to your groups</span>}
          </div>
        </div>
      </section>

      <section className="card">
        <div className={styles.cardHead}>
          <h2>About you</h2>
          <button type="button" className={styles.editLink} onClick={() => setEditing("bio")}>Edit bio ↗</button>
        </div>
        <p className={profile.bio ? styles.bio : "muted"}>{profile.bio || "You haven't written a bio yet. Tell your reading circle about yourself."}</p>
      </section>

      <section className="card">
        <div className={styles.cardHead}>
          <h2>Reading personality</h2>
          <button type="button" className={styles.editLink} onClick={() => setEditing("personality")}>Edit ↗</button>
        </div>
        <p className={styles.label}>FAVOURITE GENRES</p>
        {profile.favourite_genres.length > 0 ? (
          <div className={styles.chips}>{profile.favourite_genres.map((g) => <span key={g}>{GENRES[g]}</span>)}</div>
        ) : <p className="muted">No favourite genres picked yet.</p>}
        <p className={styles.label}>DAILY GOAL</p>
        <p className={styles.value}>{profile.daily_minutes} minutes a day</p>
        <p className={styles.label}>READING EXPERIENCE</p>
        <p className={styles.value}>{profile.level === "experienced" ? "I read often" : "Getting into reading"}</p>
      </section>

      {editing === "avatar" && (
        <Popup label="Edit your avatar" wide onClose={close}>
          <AvatarBuilder readerId={profile.id} saved={profile.avatar} onSaved={() => setTimeout(close, CELEBRATE_MS)} />
        </Popup>
      )}
      {editing === "personality" && (
        <Popup label="Edit your reading personality" onClose={close}>
          <h2>Edit your reading personality</h2>
          <ProfileForm profile={profile} onSaved={close} />
        </Popup>
      )}
      {editing === "bio" && (
        <Popup label="Edit your bio" onClose={close}>
          <BioForm profileId={profile.id} bio={profile.bio ?? ""} visible={profile.can_be_followed} onDone={close} />
        </Popup>
      )}
    </>
  );
}
