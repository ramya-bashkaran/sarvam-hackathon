import type { Metadata } from "next";
import Link from "next/link";
import { Glyph } from "@/components/Glyph";
import { requireFullReader } from "@/lib/community/guard";
import { THEMES, type ThemeKey } from "@/lib/themes";
import styles from "./chat.module.css";

export const metadata: Metadata = { title: "Community Chat" };

export default async function CommunityChatHubPage() {
  const { supabase, reader } = await requireFullReader();

  const [booksRes, groupsRes, dmsRes, unreadRes] = await Promise.all([
    // Only ready books have public rooms. Uploaded books are private.
    supabase.from("books").select("id, title, author, genre").is("owner_id", null).order("title").limit(30),
    supabase.rpc("groups_list"),
    supabase
      .from("chat_channels")
      .select("id, kind, user1_id, user2_id, created_at")
      .eq("kind", "dm")
      .or(`user1_id.eq.${reader.id},user2_id.eq.${reader.id}`)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase.rpc("unread_chats"),
  ]);

  const readyBooks = booksRes.data ?? [];
  const groupsData = (groupsRes.data ?? { mine: [] }) as { mine: { id: string; name: string }[] };
  const dms = dmsRes.data ?? [];
  const unread = (unreadRes.data ?? []) as { channelId: string; groupId: string | null; unread: number }[];
  const unreadFor = (match: (u: (typeof unread)[number]) => boolean) => unread.find(match)?.unread ?? 0;
  const badge = (n: number) =>
    n > 0 && (
      <span className={styles.unread} role="status">
        {n > 98 ? "99+" : n}<span className="sr-only"> unread messages</span>
      </span>
    );

  return (
    <div className={styles.chatHub}>
      <header className={styles.hubHeader}>
        <div>
          <h1>Chat</h1>
          <p className="muted">Talk about a book with everyone reading it, with your group, or with a friend.</p>
        </div>
      </header>

      <section className={styles.section}>
        <div className={styles.sectionHead}>
          <h2>Book rooms</h2>
          <p className="muted small">One open room for each free book</p>
        </div>
        <ul className={styles.roomGrid}>
          {readyBooks.map((b) => (
            <li key={b.id} className={styles.roomCard}>
              <div className={styles.cardInfo}>
                <span className={styles.genreTag}>{THEMES[b.genre as ThemeKey]?.name ?? "General"}</span>
                <h3>{b.title}</h3>
                <small className="muted">by {b.author || "Unknown"}</small>
              </div>
              <Link href={`/community/chat/book_${b.id}`} className="button quiet">
                <Glyph name="chat" size={16} /> Open room
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {groupsData.mine.length > 0 && (
        <section className={styles.section}>
          <div className={styles.sectionHead}>
            <h2>Your Club Chats</h2>
            <p className="muted small">General discussions with your reading groups</p>
          </div>
          <ul className={styles.roomGrid}>
            {groupsData.mine.map((g) => (
              <li key={g.id} className={styles.roomCard}>
                <div className={styles.cardInfo}>
                  <span className={styles.genreTag}>Club</span>
                  <h3>{g.name} {badge(unreadFor((u) => u.groupId === g.id))}</h3>
                  <small className="muted">Group Discussion</small>
                </div>
                <Link href={`/community/chat/group_${g.id}`} className="button quiet">
                  <Glyph name="chat" size={16} /> Club Chat
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {dms.length > 0 && (
        <section className={styles.section}>
          <div className={styles.sectionHead}>
            <h2>Direct Messages</h2>
            <p className="muted small">Private 1-on-1 reading chats</p>
          </div>
          <ul className={styles.roomGrid}>
            {dms.map((dm) => (
              <li key={dm.id} className={styles.roomCard}>
                <div className={styles.cardInfo}>
                  <span className={styles.genreTag}>Direct Message</span>
                  <h3>Chat {badge(unreadFor((u) => u.channelId === dm.id))}</h3>
                </div>
                <Link href={`/community/chat/${dm.id}`} className="button quiet">
                  <Glyph name="chat" size={16} /> Open Chat
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
