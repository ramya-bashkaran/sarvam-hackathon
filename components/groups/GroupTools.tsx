"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Avatar } from "@/components/avatar/Avatar";
import { toTraits } from "@/lib/avatar/traits";
import type { Person, Reported } from "@/lib/groups/types";
import { createClient } from "@/lib/supabase/client";

/** Runs one database function, then shows the page as it now is. */
function useChange() {
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const [problem, setProblem] = useState("");
  async function change(key: string, name: string, args: Record<string, unknown>, failed: string): Promise<boolean> {
    setBusy(key);
    setProblem("");
    const { error } = await createClient().rpc(name, args);
    if (error) setProblem(failed);
    else router.refresh();
    setBusy("");
    return !error;
  }
  return { busy, problem, change };
}

export function Invite({ code, name }: { code: string; name: string }) {
  const [said, setSaid] = useState("");
  async function share() {
    const url = `${window.location.origin}/join/${code}`;
    if (navigator.share && matchMedia("(pointer: coarse)").matches) {
      await navigator.share({ title: name, text: `Read with me in "${name}" on Readora.`, url }).catch(() => {});
      return;
    }
    await navigator.clipboard.writeText(url).then(() => setSaid("Link copied."), () => setSaid(url));
  }
  return (
    <span className="row">
      <button className="button quiet" onClick={() => void share()}>Invite people</button>
      <span role="status" className="muted small">{said}</span>
    </span>
  );
}

export function People({ groupId, people, numbers, canRemove }: { groupId: string; people: Person[]; numbers: number[]; canRemove: boolean }) {
  const { busy, problem, change } = useChange();
  const [removing, setRemoving] = useState("");
  return (
    <section className="card stack">
      <h2>Readers</h2>
      {problem && <p className="error" role="alert">{problem}</p>}
      <ul className="people">
        {people.map((p) => {
          const read = numbers.filter((n) => n <= p.reach).length;
          return (
            <li key={p.id}>
              <Avatar traits={toTraits(p.avatar)} size={44} />
              <div className="stack tight">
                <span className="row spread">
                  <strong>{p.name}{p.isMe && " (you)"}</strong>
                  <span className="muted small">{read === 0 ? "Not started" : `Chapter ${read} of ${numbers.length}`}</span>
                </span>
                <progress max={numbers.length} value={read} aria-label={`${p.name}'s progress`} />
                {!p.isMe && (p.canFollow || p.following || canRemove) && (
                  <span className="row">
                    {(p.canFollow || p.following) && (
                      <button className="link" disabled={busy !== ""} onClick={() => void change(p.id, "follow_reader", { other: p.id, wanted: !p.following }, "We couldn't change that. Try again.")}>
                        {p.following ? "Unfollow" : "Follow"}<span className="sr-only"> {p.name}</span>
                      </button>
                    )}
                    {canRemove && (removing === p.id ? (
                      <>
                        <button className="link danger" disabled={busy !== ""} onClick={() => void change(p.id, "remove_member", { this_group: groupId, member: p.id }, "We couldn't remove them. Try again.")}>Remove, with their posts</button>
                        <button className="link" onClick={() => setRemoving("")}>Cancel</button>
                      </>
                    ) : <button className="link" onClick={() => setRemoving(p.id)}>Remove<span className="sr-only"> {p.name}</span></button>)}
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function LinkCopy({ groupId, title, books }: { groupId: string; title: string; books: { id: string; title: string }[] }) {
  const { busy, problem, change } = useChange();
  const [book, setBook] = useState(books.find((b) => b.title.toLowerCase() === title.toLowerCase())?.id ?? books[0]?.id ?? "");
  return (
    <section className="card stack">
      <h2>Add your copy</h2>
      <p>This group reads <strong>{title}</strong>. Nobody&apos;s file is shared, so everyone reads their own copy. Discussions open as you reach each chapter.</p>
      {books.length > 0 && (
        <>
          <label>
            Your copy
            <select value={book} onChange={(e) => setBook(e.target.value)}>{books.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}</select>
          </label>
          <button className="button" disabled={busy !== ""} onClick={() => void change("link", "link_copy", { this_group: groupId, book }, "We couldn't link that book. Try again.")}>{busy ? "Linking…" : "Use this copy"}</button>
        </>
      )}
      {problem && <p className="error" role="alert">{problem}</p>}
      <p className="small"><Link href="/library">Add the book to your library</Link>, then come back here.</p>
    </section>
  );
}

export function ReportedPosts({ posts, label }: { posts: Reported[]; label: Record<number, string> }) {
  const { busy, problem, change } = useChange();
  return (
    <details className="card reported">
      <summary>{posts.length === 1 ? "1 post was reported" : `${posts.length} posts were reported`}</summary>
      <p className="muted small">Only you can see this. A post with three reports is hidden from the group until you decide.</p>
      {problem && <p className="error" role="alert">{problem}</p>}
      <ul className="stack">
        {posts.map((p) => (
          <li key={p.id} className="stack tight">
            <span className="muted small">{p.name}, {label[p.chapter] ?? "an earlier part"}. {p.reports === 1 ? "1 report" : `${p.reports} reports`}.</span>
            <details><summary className="small">Show it (it may contain spoilers)</summary><p className="post-body">{p.body}</p></details>
            <span className="row">
              <button className="link danger" disabled={busy !== ""} onClick={() => void change(`${p.id}`, "remove_post", { post: p.id }, "We couldn't remove it. Try again.")}>Remove it</button>
              <button className="link" disabled={busy !== ""} onClick={() => void change(`${p.id}`, "clear_reports", { post: p.id }, "We couldn't save that. Try again.")}>Keep it</button>
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function Leave({ groupId, isOwner }: { groupId: string; isOwner: boolean }) {
  const router = useRouter();
  const { busy, problem, change } = useChange();
  const [asking, setAsking] = useState(false);
  if (!asking) return <p><button className="link" onClick={() => setAsking(true)}>{isOwner ? "Close this group" : "Leave this group"}</button></p>;
  return (
    <div className="card stack">
      <p>{isOwner ? "This closes the group for everyone and deletes its discussions. It can't be undone." : "You'll stop seeing this group. What you wrote stays, unless you delete it first."}</p>
      {problem && <p className="error" role="alert">{problem}</p>}
      <div className="row">
        <button className="button danger" disabled={busy !== ""} onClick={() => void change("leave", "leave_group", { this_group: groupId }, "That didn't work. Try again.").then((done) => done && router.replace("/community"))}>{isOwner ? "Close it" : "Leave"}</button>
        <button className="button quiet" onClick={() => setAsking(false)}>Stay</button>
      </div>
    </div>
  );
}
