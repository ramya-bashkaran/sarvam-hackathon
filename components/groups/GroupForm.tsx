"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { addDays } from "@/lib/groups/types";
import { createClient } from "@/lib/supabase/client";
import { NameFields, type Shown } from "./NameFields";

interface Props {
  readerId: string;
  books: { id: string; title: string; ready: boolean }[];
  today: string;
  shown: Shown;
}

export function GroupForm({ readerId, books, today, shown: saved }: Props) {
  const router = useRouter();
  const [form, setForm] = useState({ name: "", about: "", book: books[0].id, open: false, date: addDays(today, 14) });
  const [shown, setShown] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const change = (part: Partial<typeof form>) => setForm({ ...form, ...part });
  const ready = books.find((b) => b.id === form.book)?.ready;

  async function create(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setProblem("");
    const supabase = createClient();
    const profile = await supabase.from("profiles").upsert({ id: readerId, display_name: shown.name.trim(), can_be_followed: shown.canBeFollowed });
    const { data, error } = profile.error ? profile : await supabase.rpc("create_group", { group_name: form.name, group_about: form.about, open_to_all: form.open, book: form.book, finish_by: form.date });
    if (error || !data) {
      setProblem(error?.message.includes("too_many_groups") ? "You already run ten groups. Close one first." : "We couldn't start the group. Check the details and try again.");
      setBusy(false);
    } else router.push(`/community/${data as string}`);
  }

  return (
    <form className="card stack" onSubmit={(e) => void create(e)}>
      <label>
        Group name
        <input required maxLength={60} pattern=".*\S.*" value={form.name} onChange={(e) => change({ name: e.target.value })} />
      </label>
      <label>
        Book
        <select value={form.book} onChange={(e) => change({ book: e.target.value })}>
          {books.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}
        </select>
      </label>
      <p className="muted small">{ready ? "This is a ready book, so everyone can open it at once." : "Your copy stays private. Each person adds their own copy of this book."}</p>
      <label>
        Finish by
        <input type="date" required min={today} max={addDays(today, 365)} value={form.date} onChange={(e) => change({ date: e.target.value })} />
      </label>
      <label>
        About this group (optional)
        <textarea rows={2} maxLength={300} value={form.about} onChange={(e) => change({ about: e.target.value })} />
      </label>
      <label className="check"><input type="checkbox" checked={form.open} onChange={(e) => change({ open: e.target.checked })} />Anyone on Readora can find and join it</label>
      <NameFields value={shown} onChange={setShown} />
      {problem && <p className="error" role="alert">{problem}</p>}
      <button className="button" disabled={busy}>{busy ? "Starting…" : "Start the group"}</button>
    </form>
  );
}
