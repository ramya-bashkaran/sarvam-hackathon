"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { NameFields, type Shown } from "./NameFields";

/** Joins with an invite code, or by the group's id when it is public. */
export function JoinGroup({ readerId, groupId, code, shown: saved }: { readerId: string; groupId: string; code?: string; shown: Shown }) {
  const router = useRouter();
  const [shown, setShown] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  async function join(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setProblem("");
    const supabase = createClient();
    const profile = await supabase.from("profiles").upsert({ id: readerId, display_name: shown.name.trim(), can_be_followed: shown.canBeFollowed });
    const { data, error } = profile.error ? profile : await supabase.rpc("join_group", code ? { code } : { this_group: groupId });
    if (error || !data) {
      setProblem(error?.message.includes("group_full") ? "This group is full, or you're already in thirty groups." : "We couldn't add you to the group. Try again.");
      setBusy(false);
    } else {
      router.replace(`/community/${data as string}`);
      router.refresh();
    }
  }

  return (
    <form className="card stack" onSubmit={(e) => void join(e)}>
      <h2>Join in</h2>
      <NameFields value={shown} onChange={setShown} />
      {problem && <p className="error" role="alert">{problem}</p>}
      <button className="button" disabled={busy}>{busy ? "Joining…" : "Join the group"}</button>
    </form>
  );
}
