"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Avatar } from "@/components/avatar/Avatar";
import { SayIt } from "@/components/voice/SayIt";
import { toTraits } from "@/lib/avatar/traits";
import { MAX_POST, type Post } from "@/lib/groups/types";
import { createClient } from "@/lib/supabase/client";

interface Props {
  groupId: string;
  chapter: number;
  initial: Post[];
  cards: { id: string; name: string }[];
  isOwner: boolean;
  language: "en" | "ta";
}

const when = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

/** One chapter's thread. New posts appear within a few seconds while the page is open. */
export function Discussion({ groupId, chapter, initial, cards, isOwner, language }: Props) {
  const [posts, setPosts] = useState(initial);
  const [text, setText] = useState("");
  const [card, setCard] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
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
    if (error) setProblem(error.message.includes("too_many_posts") ? "That's a lot of posts for one day. Come back tomorrow." : failed);
    else {
      await load();
      setAsking(null);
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
                <p className="post-body">{p.body}</p>
                {p.card && (
                  <div className="model-card" lang={p.card.language}>
                    <strong className="model-name">{p.card.name}</strong>
                    <span className="model-idea">{p.card.idea}</span>
                    {p.card.useWhen && <span className="small"><b lang="en">Use it when:</b> {p.card.useWhen}</span>}
                    {p.card.failsWhen && <span className="small"><b lang="en">It doesn&apos;t work when:</b> {p.card.failsWhen}</span>}
                  </div>
                )}
                {asking?.id === p.id ? (
                  <span className="row">
                    <button className="link danger" disabled={busy} onClick={() => void change(asking.what === "delete" ? "remove_post" : "report_post", { post: p.id }, "That didn't work. Try again.")}>{asking.what === "delete" ? "Yes, delete it" : "Report and hide it"}</button>
                    <button className="link" onClick={() => setAsking(null)}>Cancel</button>
                  </span>
                ) : (
                  <span className="row">
                    {(p.isMine || isOwner) && <button className="link small" onClick={() => setAsking({ id: p.id, what: "delete" })}>Delete</button>}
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
