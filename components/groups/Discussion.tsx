"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Avatar } from "@/components/avatar/Avatar";
import { SayIt } from "@/components/voice/SayIt";
import { toTraits } from "@/lib/avatar/traits";
import { MAX_POST, type Post } from "@/lib/groups/types";
import { createClient } from "@/lib/supabase/client";
import type { Language } from "@/lib/languages";

interface Props {
  groupId: string;
  chapter: number;
  initial: Post[];
  cards: { id: string; name: string }[];
  isAdmin: boolean;
  language: Language;
}

const EMOJIS = ["❤️", "✨", "💡", "👏"];

const when = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

/** One chapter's thread. New posts appear within a few seconds while the page is open. */
export function Discussion({ groupId, chapter, initial, cards, isAdmin, language }: Props) {
  const [posts, setPosts] = useState(initial);
  const [text, setText] = useState("");
  const [card, setCard] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [editing, setEditing] = useState<{ id: number; text: string } | null>(null);
  const [asking, setAsking] = useState<{ id: number; what: "delete" | "report" } | null>(null);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const turn = ++latest.current;
    const { data, error } = await createClient().rpc("group_talk", { this_group: groupId, chapter });
    // A slower, older answer must not replace a newer one.
    if (!error && Array.isArray(data) && turn === latest.current) setPosts(data as Post[]);
    return !error;
  }, [groupId, chapter]);

  useEffect(() => {
    const look = () => { if (document.visibilityState === "visible") void load(); };
    const timer = setInterval(look, 10_000);
    document.addEventListener("visibilitychange", look);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, [load]);

  async function change(name: string, args: Record<string, unknown>, failed: string) {
    setBusy(true);
    setProblem("");
    const { error } = await createClient().rpc(name, args);
    if (error) setProblem(error.message.includes("too_many_posts") ? "That's a lot of posts for one day. Come back tomorrow." : error.message.includes("edit_window_expired") ? "Posts can be edited for 15 minutes." : failed);
    else {
      await load();
      setAsking(null);
      setEditing(null);
    }
    setBusy(false);
    return !error;
  }

  async function post(event: React.FormEvent) {
    event.preventDefault();
    if (!text.trim() || busy) return;
    if (await change("add_post", { this_group: groupId, chapter, words: text, ...(card && { shared_card: card }) }, "We couldn't post that. Try again.")) {
      setText("");
      setCard("");
    }
  }

  return (
    <>
      {posts.length === 0 ? <p className="notice">Nobody has written here yet. What stayed with you from this chapter?</p> : (
        <ol className="posts" aria-label="Posts">
          {posts.map((p) => (
            <li key={p.id} className="card">
              <Avatar traits={toTraits(p.avatar)} size={40} />
              <div className="stack tight">
                <span className="row spread"><strong>{p.name}{p.isMine && " (you)"}</strong><time className="muted small" dateTime={p.at}>{when.format(new Date(p.at))}</time></span>
                {editing?.id === p.id ? (
                  <span className="stack tight">
                    <textarea rows={3} maxLength={MAX_POST} value={editing.text} aria-label="Edit your post" onChange={(e) => setEditing({ id: p.id, text: e.target.value })} />
                    <span className="row">
                      <button className="button" disabled={busy || !editing.text.trim()} onClick={() => void change("edit_post", { p_post_id: p.id, p_body: editing.text }, "We couldn't save that. Try again.")}>Save</button>
                      <button className="link" onClick={() => setEditing(null)}>Cancel</button>
                    </span>
                  </span>
                ) : (
                  <p className="post-body">{p.body}{p.editedAt && <span className="muted small"> (edited)</span>}</p>
                )}
                {p.card && (
                  <div className="model-card" lang={p.card.language}>
                    <strong className="model-name">{p.card.name}</strong>
                    <span className="model-idea">{p.card.idea}</span>
                    {p.card.useWhen && <span className="small"><b lang="en">Use it when:</b> {p.card.useWhen}</span>}
                    {p.card.failsWhen && <span className="small"><b lang="en">It doesn&apos;t work when:</b> {p.card.failsWhen}</span>}
                  </div>
                )}
                <span className="row" role="group" aria-label="Reactions">
                  {EMOJIS.map((emoji) => {
                    const mine = p.reactions.find((r) => r.emoji === emoji)?.mine ?? false;
                    const count = p.reactions.find((r) => r.emoji === emoji)?.count ?? 0;
                    return (
                      <button key={emoji} className="link small" aria-pressed={mine} disabled={busy} onClick={() => void change(mine ? "unreact_post" : "react_post", { p_post_id: p.id, p_emoji: emoji }, "That didn't work. Try again.")}>
                        {emoji}{count > 0 && ` ${count}`}
                      </button>
                    );
                  })}
                </span>
                {asking?.id === p.id ? (
                  <span className="row">
                    <button className="link danger" disabled={busy} onClick={() => void change(asking.what === "delete" ? "remove_post" : "report_post", { post: p.id }, "That didn't work. Try again.")}>{asking.what === "delete" ? "Yes, delete it" : "Report and hide it"}</button>
                    <button className="link" onClick={() => setAsking(null)}>Cancel</button>
                  </span>
                ) : (
                  <span className="row">
                    {p.isMine && <button className="link small" onClick={() => setEditing({ id: p.id, text: p.body })}>Edit</button>}
                    {(p.isMine || isAdmin) && <button className="link small" onClick={() => setAsking({ id: p.id, what: "delete" })}>Delete</button>}
                    {!p.isMine && <button className="link small" onClick={() => setAsking({ id: p.id, what: "report" })}>Report</button>}
                  </span>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
      <form className="card stack" onSubmit={(e) => void post(e)}>
        <label>
          Your thoughts
          <textarea rows={3} maxLength={MAX_POST} value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        {cards.length > 0 && (
          <label>
            Share a card with it (optional)
            <select value={card} onChange={(e) => setCard(e.target.value)}>
              <option value="">No card</option>
              {cards.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
        )}
        {card && <p className="muted small">The group sees the card&apos;s name, idea, and when it helps or fails. Your example and what you&apos;ll do stay private.</p>}
        {problem && <p className="error" role="alert">{problem}</p>}
        <div className="row">
          <button className="button" disabled={busy || !text.trim()}>{busy ? "Sending…" : "Post"}</button>
          <SayIt language={language} disabled={busy} onText={(said) => setText((t) => `${t} ${said}`.trim().slice(0, MAX_POST))} />
        </div>
      </form>
    </>
  );
}
