"use client";
import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { Glyph } from "@/components/Glyph";
import { createClient } from "@/lib/supabase/client";
import type { Book } from "@/lib/types";
import styles from "./GroupShelf.module.css";

interface ShelfBook {
  id: string;
  title: string;
  author: string;
  genre: string;
  chapterCount: number;
  addedAt: string;
  addedBy: string;
  addedByName: string;
}

const PROBLEMS: Record<string, string> = {
  not_allowed: "Only this group's admins can change the shelf.",
  rights_must_be_confirmed: "Confirm that you may share this book first.",
  book_not_found: "We couldn't find that book. It may have been removed from your library.",
  shelf_full: "The shelf is full at 12 books. Remove one to add another.",
};
const inWords = (err: unknown) => PROBLEMS[(err as { message?: string })?.message ?? ""] ?? "That didn't work. Check your connection and try again.";

interface Props {
  groupId: string;
  isAdmin: boolean;
}

export function GroupShelf({ groupId, isAdmin }: Props) {
  const [shelf, setShelf] = useState<ShelfBook[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [myBooks, setMyBooks] = useState<Book[]>([]);
  const [selectedBook, setSelectedBook] = useState<string>("");
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadShelf = useCallback(async () => {
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("group_shelf", { this_group: groupId });
      if (error) throw error;
      setShelf((data ?? []) as ShelfBook[]);
    } catch (err) {
      console.error("Failed to load group shelf:", err);
    } finally {
      setLoading(false);
    }
  }, [groupId]);

  useEffect(() => {
    let active = true;
    const fetchShelf = async () => {
      try {
        const supabase = createClient();
        const { data, error } = await supabase.rpc("group_shelf", { this_group: groupId });
        if (error) throw error;
        if (active) setShelf((data ?? []) as ShelfBook[]);
      } catch (err) {
        console.error("Failed to load group shelf:", err);
      } finally {
        if (active) setLoading(false);
      }
    };
    fetchShelf();
    return () => { active = false; };
  }, [groupId]);

  const loadMyBooks = async () => {
    try {
      const supabase = createClient();
      const { data } = await supabase
        .from("books")
        .select("*")
        .gt("chapter_count", 0)
        .order("created_at", { ascending: false });
      setMyBooks((data ?? []) as Book[]);
    } catch (err) {
      console.error("Failed to load personal books:", err);
    }
  };

  const handleOpenAdd = () => {
    setShowAddModal(true);
    setError(null);
    setRightsConfirmed(false);
    setSelectedBook("");
    loadMyBooks();
  };

  const handleAddBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBook || !rightsConfirmed) return;
    setSaving(true);
    setError(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("add_group_book", {
        this_group: groupId,
        this_book: selectedBook,
        rights_confirmed: true,
      });
      if (error) throw error;
      setShowAddModal(false);
      loadShelf();
    } catch (err) {
      setError(inWords(err));
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveBook = async (bookId: string) => {
    if (!confirm("Remove this book from the group shelf?")) return;
    setError(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("remove_group_book", {
        this_group: groupId,
        this_book: bookId,
      });
      if (error) throw error;
      loadShelf();
    } catch (err) {
      setError(inWords(err));
    }
  };

  if (loading) return null;

  return (
    <section className={styles.shelfSection}>
      <div className={styles.head}>
        <div>
          <h3>Group Shelf</h3>
          <p className="muted small">Books shared with this group</p>
        </div>
        {isAdmin && (
          <button type="button" className="button quiet" onClick={handleOpenAdd}>
            <Glyph name="plus" size={16} /> Add a book
          </button>
        )}
      </div>

      {error && !showAddModal && <p className="error" role="alert">{error}</p>}
      {shelf.length === 0 ? (
        <div className={styles.emptyShelf}>
          <p className="muted">No additional books on the shelf yet.</p>
        </div>
      ) : (
        <ul className={styles.bookGrid}>
          {shelf.map((book) => (
            <li key={book.id} className={styles.bookCard}>
              <div className={styles.bookInfo}>
                <Link href={`/read/${book.id}`} className={styles.bookTitle}>
                  {book.title}
                </Link>
                <small className="muted">by {book.author || "Unknown"}</small>
                <span className={styles.genreBadge}>{book.genre}</span>
              </div>
              <div className={styles.bookActions}>
                <Link href={`/read/${book.id}`} className="button quiet">
                  <Glyph name="book" size={16} /> Read
                </Link>
                {isAdmin && (
                  <button
                    type="button"
                    className="link danger"
                    onClick={() => handleRemoveBook(book.id)}
                    title="Remove from shelf"
                  >
                    Remove
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {showAddModal && (
        <div className={styles.modalBackdrop}>
          <div className={styles.modal}>
            <header className={styles.modalHead}>
              <h4>Add a Book to Group Shelf</h4>
              <button type="button" className="link" onClick={() => setShowAddModal(false)}>
                Close
              </button>
            </header>

            {error && <div className={styles.error} role="alert">{error}</div>}

            <form onSubmit={handleAddBook} className={styles.form}>
              <label>
                Select from your library:
                <select
                  value={selectedBook}
                  onChange={(e) => setSelectedBook(e.target.value)}
                  required
                >
                  <option value="">-- Choose a book --</option>
                  {myBooks.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.title} ({b.chapter_count} chapters)
                    </option>
                  ))}
                </select>
              </label>

              <label className={styles.checkboxLabel}>
                <input
                  type="checkbox"
                  checked={rightsConfirmed}
                  onChange={(e) => setRightsConfirmed(e.target.checked)}
                  required
                />
                <span>
                  I confirm that I have the right to share this book with this reading group.
                </span>
              </label>

              <div className={styles.modalActions}>
                <button
                  type="button"
                  className="button quiet"
                  onClick={() => setShowAddModal(false)}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="button"
                  disabled={saving || !selectedBook || !rightsConfirmed}
                >
                  {saving ? "Adding..." : "Add to Shelf"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
