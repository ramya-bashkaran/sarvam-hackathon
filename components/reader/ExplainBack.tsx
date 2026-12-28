"use client";
import { useEffect, useRef, useState } from "react";
import { Bee } from "@/components/bee/Bee";
import { SayIt } from "@/components/voice/SayIt";
import { LEAST, MOST, readExplained, type Explained, type Mark } from "@/lib/explain";
import { createClient } from "@/lib/supabase/client";
import type { ThemeKey } from "@/lib/themes";
import { Panel } from "./Panel";

interface Props {
  bookId: string;
  chapter: number;
  chapterTitle: string;
  language: "en" | "ta";
  outfit: ThemeKey;
  onGo: (paragraph: number) => void;
  onTalk: () => void;
  onClose: () => void;
}

const SHOWN: Record<Mark, { icon: string; label: string }> = {
  clear: { icon: "✓", label: "Clear" },
  partly: { icon: "½", label: "Partly there" },
  missed: { icon: "○", label: "Not mentioned yet" },
};

/** The reader explains the chapter in their own words, and sees which ideas came across. No lives, and no wrong answers. */
export function ExplainBack({ bookId, chapter, chapterTitle, language: preferred, outfit, onGo, onTalk, onClose }: Props) {
  const [language, setLanguage] = useState(preferred);
  const [text, setText] = useState("");
  const [result, setResult] = useState<(Explained & { xp?: number }) | null>(null);
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [problem, setProblem] = useState("");
  const work = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  // The last attempt, if there was one.
  useEffect(() => {
    let current = true;
    void createClient().from("explanations").select("language, said, ideas, feedback").eq("book_id", bookId).eq("chapter_position", chapter).maybeSingle()
      .then(({ data }) => current && setResult((now) => now ?? readExplained(data)));
    return () => {
      current = false;
      work.current?.abort();
    };
  }, [bookId, chapter]);

  useEffect(() => { if (result?.xp !== undefined) heading.current?.focus(); }, [result]);

  async function send(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setProblem("");
    work.current = new AbortController();
    const { signal } = work.current;
    try {
      const response = await fetch("/api/explain", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bookId, chapter, language, said: text }), signal,
      });
      const body = await response.json().catch(() => null);
      if (response.ok) setResult(body);
      else setProblem(body?.message ?? "We couldn't check that. Try again.");
    } catch {
      if (!signal.aborted) setProblem("We couldn't reach Readora. Your words are still here. Check your connection and try again.");
    }
    if (!signal.aborted) setBusy(false);
  }

  function again() {
    setLanguage(result!.language);
    setText(result!.said);
    setResult(null);
  }

  const clear = result?.ideas.filter((i) => i.mark === "clear").length ?? 0;
  return (
    <Panel title="Explain it back" onClose={onClose}>
      {result ? (
        <div className="stack quiz">
          <Bee outfit={outfit} size={72} action={clear === result.ideas.length ? "dance" : "idle"} />
          <h3 ref={heading} tabIndex={-1}>{clear === result.ideas.length ? "Every idea came across" : clear ? `${clear} of ${result.ideas.length} ideas came across clearly` : "A good start"}</h3>
          {Boolean(result.xp) && <p role="status"><strong>+{result.xp} XP</strong> for putting it in your own words.</p>}
          {result.feedback && <div className="message from-bee" lang={result.language}><p>{result.feedback}</p></div>}
          <ul className="explained">
            {result.ideas.map(({ idea, mark, paragraph }, i) => (
              <li key={i} data-mark={mark}>
                <p className="small"><span aria-hidden="true">{SHOWN[mark].icon}</span> <strong>{SHOWN[mark].label}</strong></p>
                <p lang={result.language}>{idea}</p>
                {paragraph !== null && <button className="link" onClick={() => onGo(paragraph)}>See the passage</button>}
              </li>
            ))}
          </ul>
          <details><summary>What you said</summary><p className="plain" lang={result.language}>{result.said}</p></details>
          <button className="button" onClick={again}>Try again</button>
          <button className="button quiet" onClick={onTalk}>Talk it through</button>
        </div>
      ) : (
        <form className="stack" onSubmit={(event) => void send(event)}>
          <Bee outfit={outfit} size={72} />
          <p>Imagine a friend asks what <strong>{chapterTitle}</strong> was about. Tell them the main ideas in your own words. It&apos;s the best way to find out what stayed with you.</p>
          <label>
            Language
            <select value={language} disabled={busy || recording} onChange={(e) => setLanguage(e.target.value as "en" | "ta")}>
              <option value="en">English</option>
              <option value="ta" lang="ta">தமிழ் (Tamil)</option>
            </select>
          </label>
          <label>
            In your own words
            <textarea rows={7} required minLength={LEAST} maxLength={MOST} lang={language} value={text} disabled={busy} onChange={(e) => setText(e.target.value)} />
          </label>
          <SayIt language={language} about={{ bookId, chapter }} disabled={busy} onBusy={setRecording} onText={(said) => setText((t) => `${t} ${said}`.trim().slice(0, MOST))} />
          {problem && <p className="error" role="alert">{problem}</p>}
          <button className="button" disabled={busy || recording || text.trim().length < LEAST}>{busy ? "Listening closely…" : "See what came across"}</button>
          <p className="muted small" role="status">{busy ? "This can take up to half a minute the first time." : "This never costs a life."}</p>
        </form>
      )}
    </Panel>
  );
}
