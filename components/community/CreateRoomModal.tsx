"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { roomMessage } from "@/lib/community/rooms";
import { createClient } from "@/lib/supabase/client";
import styles from "./CreateRoomModal.module.css";

/** `ready` books are the ones in every library. Only those can be named in a public room. */
export interface RoomBook { id: string; title: string; author: string; ready: boolean }

interface Props {
  books: RoomBook[];
  groups: { id: string; name: string }[];
  onClose: () => void;
}

export function CreateRoomModal({ books, groups, onClose }: Props) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [about, setAbout] = useState("");
  const [isPublic, setIsPublic] = useState(true);
  const [capacity, setCapacity] = useState(12);
  const [targetMinutes, setTargetMinutes] = useState(25);
  const [bookId, setBookId] = useState<string>("");
  const [groupId, setGroupId] = useState<string>("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A club's room is for the club, so it is never in the public list.
  const open = isPublic && !groupId;
  const choices = open ? books.filter((b) => b.ready) : books;
  const chosen = choices.some((b) => b.id === bookId) ? bookId : "";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    setSaving(true);
    setError(null);

    try {
      const supabase = createClient();
      const targetSeconds = targetMinutes * 60;
      const { data, error: rpcError } = await supabase.rpc("create_reading_room", {
        p_name: name.trim(),
        p_about: about.trim(),
        p_is_public: open,
        p_capacity: capacity,
        p_book_id: chosen || null,
        p_group_id: groupId ? groupId : null,
        p_target_seconds: targetSeconds,
      });

      if (rpcError) throw rpcError;

      const roomData = data as { id: string };
      if (roomData?.id) {
        onClose();
        router.push(`/community/rooms/${roomData.id}`);
      }
    } catch (err) {
      console.error("Failed to create reading room:", err);
      setError(roomMessage(err));
      setSaving(false);
    }
  };

  return (
    <div className={styles.backdrop} onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="create-room-title">
      <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
        <header className={styles.head}>
          <div>
            <h2 id="create-room-title">Create a Reading Room</h2>
            <p className="muted small">Host a quiet reading sprint with friends or your club</p>
          </div>
          <button type="button" className="link" onClick={onClose} aria-label="Close dialog">
            <span aria-hidden="true">✕</span>
          </button>
        </header>

        {error && <div className={styles.error} role="alert">{error}</div>}

        <form onSubmit={handleSubmit} className={styles.form}>
          <div className={styles.field}>
            <label htmlFor="room-name">Room Name *</label>
            <input
              id="room-name"
              type="text"
              className={styles.input}
              placeholder="e.g. Evening Chapter Sprint"
              value={name}
              onChange={(e) => setName(e.target.value)}
              minLength={2}
              maxLength={60}
              required
            />
          </div>

          <div className={styles.field}>
            <label htmlFor="room-about">Description (Optional)</label>
            <textarea
              id="room-about"
              className={styles.textarea}
              placeholder="What are we reading today?"
              value={about}
              onChange={(e) => setAbout(e.target.value)}
              maxLength={300}
            />
          </div>

          <div className={styles.row}>
            <div className={styles.field}>
              <label htmlFor="room-duration">Sprint Duration</label>
              <select
                id="room-duration"
                className={styles.select}
                value={targetMinutes}
                onChange={(e) => setTargetMinutes(Number(e.target.value))}
              >
                <option value={15}>15 minutes</option>
                <option value={25}>25 minutes (Standard)</option>
                <option value={45}>45 minutes</option>
                <option value={60}>60 minutes</option>
              </select>
            </div>

            <div className={styles.field}>
              <label htmlFor="room-capacity">Capacity (Readers)</label>
              <input
                id="room-capacity"
                type="number"
                className={styles.input}
                min={2}
                max={50}
                value={capacity}
                onChange={(e) => setCapacity(Number(e.target.value))}
              />
            </div>
          </div>

          <div className={styles.field}>
            <label>Visibility</label>
            <div className={styles.radioGroup}>
              <label className={styles.radioLabel}>
                <input
                  type="radio"
                  name="visibility"
                  checked={isPublic}
                  onChange={() => setIsPublic(true)}
                />
                Public (Listed in directory)
              </label>
              <label className={styles.radioLabel}>
                <input
                  type="radio"
                  name="visibility"
                  checked={!isPublic}
                  onChange={() => setIsPublic(false)}
                />
                Private (Invite code only)
              </label>
            </div>
          </div>

          {books.length > 0 && (
            <div className={styles.field}>
              <label htmlFor="room-book">Associated Book (Optional)</label>
              <select
                id="room-book"
                className={styles.select}
                value={chosen}
                onChange={(e) => setBookId(e.target.value)}
              >
                <option value="">No specific book</option>
                {choices.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.title} by {b.author || "Unknown"}
                  </option>
                ))}
              </select>
              {open && books.some((b) => !b.ready) && <p className="muted small">Your own books can be picked in a private room.</p>}
            </div>
          )}

          {groups.length > 0 && (
            <div className={styles.field}>
              <label htmlFor="room-group">Reading Club (Optional)</label>
              <select
                id="room-group"
                className={styles.select}
                value={groupId}
                onChange={(e) => setGroupId(e.target.value)}
              >
                <option value="">No club</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
              {groupId && <p className="muted small">Only this club&apos;s members can see and join the room.</p>}
            </div>
          )}

          <div className={styles.actions}>
            <button type="button" className="button quiet" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="button primary" disabled={saving || !name.trim()}>
              {saving ? "Creating..." : "Create Room"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
