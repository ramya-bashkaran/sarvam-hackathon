"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Bee } from "@/components/bee/Bee";
import { CardTile } from "@/components/cards/CardTile";
import { SayIt } from "@/components/voice/SayIt";
import { CARD_COLUMNS, type Card } from "@/lib/cards/types";
import { comesBack, MAX_REPLY, type Recall, type Recalled } from "@/lib/recall/types";
import { createClient } from "@/lib/supabase/client";

/** BookieBee describes a situation, the reader picks the card that helps, then says how they would use it. */
export function CardRecall({ due, total }: { due: number; total: number }) {
  const router = useRouter();
  const [recall, setRecall] = useState<Recall | null>(null);
  const [result, setResult] = useState<(Recalled & { choice: number }) | null>(null);
  const [card, setCard] = useState<Card | null>(null);
  const [reply, setReply] = useState("");
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState<"next" | "answer" | "reply" | "voice" | null>(null);
  const [problem, setProblem] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const verdict = useRef<HTMLParagraphElement>(null);
  const work = useRef<AbortController | null>(null);

  useEffect(() => () => work.current?.abort(), []);
  useEffect(() => { if (recall) heading.current?.focus(); }, [recall]);
  useEffect(() => { if (result) verdict.current?.focus(); }, [result]);

  async function send(path: string, body?: unknown) {
    work.current = new AbortController();
    const { signal } = work.current;
    try {
      const response = await fetch(path, { method: "POST", signal, ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
      const data = await response.json().catch(() => null);
      if (response.ok) return data;
      setProblem(data?.message ?? "Something went wrong. Try again.");
    } catch {
      if (!signal.aborted) setProblem("We couldn't reach Readora. Check your connection and try again.");
    }
    return null;
  }

  async function next() {
    setBusy("next");
    setProblem("");
    const data = (await send("/api/recall")) as Recall | null;
    if (data) {
      setRecall(data);
      setResult(null);
      setCard(null);
      setReply("");
      setFeedback("");
    }
    setBusy(null);
  }

  async function answer(choice: number) {
    if (!recall || busy || result) return;
    setBusy("answer");
    setProblem("");
    const supabase = createClient();
    const { data, error } = await supabase.rpc("answer_recall", { recall: recall.id, choice });
    if (error || !data) setProblem("We couldn't check that. Try again.");
    else {
      const marked = data as Recalled;
      setResult({ ...marked, choice });
      const { data: found } = await supabase.from("cards").select(CARD_COLUMNS).eq("id", marked.cardId).maybeSingle();
      setCard(found as unknown as Card | null);
      router.refresh();
    }
    setBusy(null);
  }

  async function explain(event: React.FormEvent) {
    event.preventDefault();
    if (!recall || !result || !reply.trim() || busy) return;
    setBusy("reply");
    setProblem("");
    const data = await send(`/api/recall/${recall.id}/reply`, { cardId: result.cardId, reply: reply.trim() });
    if (data) setFeedback(data.feedback);
    setBusy(null);
  }

  if (!recall) {
    return (
      <section className="card stack practise-start">
        <h2>Your cards</h2>
        {total === 0 ? (
          <>
            <p>Finish a chapter and talk it through with BookieBee. The card you keep will come back here, so the idea stays with you.</p>
            <Link className="button quiet" href="/home">Keep reading</Link>
          </>
        ) : (
          <>
            <p>
              {due > 0 ? <strong>{due === 1 ? "1 card is ready." : `${due} cards are ready.`}</strong> : "Nothing is due today, but you can practise any time."}{" "}
              BookieBee describes a situation, and you pick the card that helps.
            </p>
            {problem && <p className="error" role="alert">{problem}</p>}
            <button className="button" disabled={busy !== null} onClick={() => void next()}>{busy ? "Thinking of a situation…" : "Practise now"}</button>
          </>
        )}
      </section>
    );
  }

  const back = result && comesBack(result.due);
  return (
    <section className="card stack recall" aria-busy={busy !== null}>
      <div className="recall-ask">
        <Bee outfit={card?.books?.genre ?? "general"} size={84} />
        <p className="situation" lang={recall.language}>{recall.situation}</p>
      </div>
      <h2 ref={heading} tabIndex={-1}>Which card would help?</h2>
      <div className="options">
        {recall.options.map((option, i) => {
          const state = !result ? undefined : i === result.answer ? "right" : i === result.choice ? "wrong" : undefined;
          return (
            <button key={i} lang={recall.language} disabled={busy !== null || result !== null} data-state={state} onClick={() => void answer(i)}>
              {option}
              {state && <span lang="en">{state === "right" ? "This one fits" : "Your choice"}</span>}
            </button>
          );
        })}
      </div>
      {result && (
        <>
          <p ref={verdict} tabIndex={-1} className="notice">
            <strong>{result.correct ? "Yes." : "Not quite."}</strong>{result.xp > 0 && <strong> +{result.xp} XP.</strong>}{" "}
            {result.why && <span lang={recall.language}>{result.why} </span>}
            {back ? `This card comes back ${back}.` : "You've learnt this one."}
          </p>
          {card && <CardTile card={card} />}
          {feedback ? (
            <div className="talk-lines">
              <div className="message from-reader"><p lang={recall.language}>{reply}</p></div>
              <div className="message from-bee" role="status"><p lang={recall.language}>{feedback}</p></div>
            </div>
          ) : (
            <form className="stack tight" onSubmit={(e) => void explain(e)}>
              <label>
                How would you use it here?
                <textarea rows={3} maxLength={MAX_REPLY} value={reply} disabled={busy === "reply"} onChange={(e) => setReply(e.target.value)} />
              </label>
              <div className="row">
                <button className="button" disabled={!reply.trim() || busy !== null}>{busy === "reply" ? "Reading…" : "Tell BookieBee"}</button>
                <SayIt language={recall.language} disabled={busy !== null} onBusy={(b) => setBusy(b ? "voice" : null)} onText={(text) => setReply((r) => `${r} ${text}`.trim().slice(0, MAX_REPLY))} />
              </div>
            </form>
          )}
        </>
      )}
      {problem && <p className="error" role="alert">{problem}</p>}
      {result && <button className="button quiet" disabled={busy !== null} onClick={() => void next()}>{busy === "next" ? "Thinking of a situation…" : "Another one"}</button>}
    </section>
  );
}
