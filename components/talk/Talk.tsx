"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Bee } from "@/components/bee/Bee";
import { CardMaker } from "@/components/cards/CardMaker";
import { Panel } from "@/components/reader/Panel";
import { readEvents } from "@/lib/bee/events";
import { SayIt } from "@/components/voice/SayIt";
import { createClient } from "@/lib/supabase/client";
import { hear, MAX_LINES, MAX_REPLY, type TalkLine, type TalkStart } from "@/lib/talk/types";
import type { ThemeKey } from "@/lib/themes";
import { untilReady } from "./ready";
import { checkMicrophone, useVoice, type VoiceEnd } from "./useVoice";
import { type Language, ON_CALLS } from "@/lib/languages";
import { LanguageTabs } from "@/components/LanguagePicker";

interface Props {
  bookId: string;
  chapter: number;
  chapterTitle: string;
  language: Language;
  isStudy: boolean;
  outfit: ThemeKey;
  onKept?: (cardId: string) => void;
  /** Hears that the reader tried the new card in a situation. */
  onUsed?: () => void;
  /** `waiting` is true when there is a conversation to come back to. `spoken` is true when the reader said something. */
  onClose: (waiting: boolean, spoken: boolean) => void;
}

type Phase = "start" | "voice" | "typing" | "done";

const ENDED: Record<VoiceEnd, string> = {
  reader: "",
  bee: "BookieBee ended the call. You can carry on by typing.",
  time: "That's the end of the call. You can carry on by typing, or finish and make your card.",
  dropped: "The call dropped. Everything so far is saved, and you can carry on by typing.",
};
const TURN = { off: "", connecting: "Connecting…", listening: "Your turn. I'm listening.", speaking: "BookieBee is talking", ending: "Saying goodbye…" };
/** For a reader who has gone quiet. Any of these keeps the talk going. */
const IDEAS = {
  en: ["I was surprised when…", "It reminds me of…", "Ask me something easier"],
  ta: ["எனக்கு ஆச்சரியமாக இருந்தது…", "இது எனக்கு நினைவுபடுத்துவது…", "எளிதாக ஒரு கேள்வி கேளுங்கள்"],
  hi: ["मुझे हैरानी हुई जब…", "इससे मुझे याद आता है…", "थोड़ा आसान सवाल पूछिए"],
  te: ["నాకు ఆశ్చర్యం కలిగించింది…", "ఇది నాకు గుర్తు చేసేది…", "కొంచెం సులభమైన ప్రశ్న అడగండి"],
  kn: ["ನನಗೆ ಆಶ್ಚರ್ಯವಾಗಿದ್ದು…", "ಇದು ನನಗೆ ನೆನಪಿಸುವುದು…", "ಸ್ವಲ್ಪ ಸುಲಭವಾದ ಪ್ರಶ್ನೆ ಕೇಳಿ"],
};
const QUIET_FOR = 7000;

export function Talk({ bookId, chapter, chapterTitle, language: preferred, isStudy, outfit, onKept, onUsed, onClose }: Props) {
  const [phase, setPhase] = useState<Phase>("start");
  const [language, setLanguage] = useState(preferred);
  const [talkId, setTalkId] = useState("");
  const [lines, setLines] = useState<TalkLine[]>([]);
  const [draft, setDraft] = useState("");
  const [answer, setAnswer] = useState<{ asked: string; text: string } | null>(null);
  const [busy, setBusy] = useState<"voice" | "type" | "reply" | "finish" | null>(null);
  const [message, setMessage] = useState("");
  const now = useRef<{ talkId: string; lines: TalkLine[] }>({ talkId: "", lines: [] });
  const saves = useRef(new Map<number, Promise<void>>());
  /** The talk that is finished, or being finished. */
  const settled = useRef("");
  const work = useRef<AbortController | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const callBar = useRef<HTMLDivElement>(null);
  const [quiet, setQuiet] = useState(false);

  const show = useCallback((next: TalkLine[]) => {
    now.current.lines = next;
    setLines(next);
  }, []);

  /** Saves each turn as it is heard. Later pieces of the same turn wait for earlier ones. */
  const save = useCallback((line: TalkLine) => {
    const id = now.current.talkId;
    const before = saves.current.get(line.position) ?? Promise.resolve();
    saves.current.set(line.position, before.then(async () => {
      for (let attempt = 0; attempt < 2; attempt++) {
        const { error } = await createClient().from("talk_lines").upsert({ talk_id: id, ...line }, { onConflict: "talk_id,position" });
        if (!error) return;
      }
      setMessage("Part of this conversation couldn't be saved.");
    }));
  }, []);

  /** Saves the last words, then moves on to the card. Once for each talk, or the card would start again under the reader's hands. */
  async function settle() {
    const id = now.current.talkId;
    if (settled.current === id) return;
    settled.current = id;
    setBusy("finish");
    setPhase("typing");
    await Promise.all(saves.current.values());
    const { error } = await createClient().from("talks").update({ finished_at: new Date().toISOString() }).eq("id", id);
    setBusy(null);
    if (error) {
      settled.current = "";
      return setMessage("We couldn't finish the conversation. Try again.");
    }
    setMessage("");
    setPhase("done");
  }

  const voice = useVoice(
    useCallback((role, text) => {
      const { lines: next, changed } = hear(now.current.lines, role, text);
      if (!changed) return;
      show(next);
      save(changed);
    }, [save, show]),
    (why) => {
      // BookieBee's goodbye takes a few seconds. By now the reader may have finished or deleted this talk themselves.
      if (!now.current.talkId || settled.current === now.current.talkId) return;
      // BookieBee says goodbye once there is an idea to keep, so go straight to the card.
      if (why === "bee" && now.current.lines.some((l) => l.role === "reader")) return void settle();
      setMessage(ENDED[why]);
      setPhase("typing");
    },
    // Straight to the page, because this changes many times a second.
    useCallback((level) => callBar.current?.style.setProperty("--voice", level.toFixed(2)), []),
  );

  const waiting = voice.state === "listening" && !voice.muted;
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setQuiet(true), QUIET_FOR);
    return () => {
      clearTimeout(timer);
      setQuiet(false);
    };
  }, [waiting, lines]);

  useEffect(() => () => work.current?.abort(), []);
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [lines, answer, message, phase, quiet]);

  async function begin(mode: "voice" | "type") {
    setBusy(mode);
    setMessage("");
    const blocked = mode === "voice" ? await checkMicrophone() : null;
    if (blocked) {
      setMessage(blocked);
      return setBusy(null);
    }
    const controller = new AbortController();
    work.current = controller;
    try {
      await untilReady(bookId, chapter, language);
      if (controller.signal.aborted) return;
      const response = await fetch("/api/talk", {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
        body: JSON.stringify({ bookId, chapter, language, mode }),
      });
      const talk = (await response.json().catch(() => ({}))) as TalkStart & { message?: string };
      if (!response.ok) return setMessage(talk.message || "Something went wrong. Try again.");
      now.current.talkId = talk.talkId;
      saves.current.clear();
      setTalkId(talk.talkId);
      show(talk.lines);
      if (mode === "type") return setPhase("typing");
      setPhase("voice");
      const failed = await voice.start(talk);
      if (failed) {
        setMessage(failed);
        setPhase("typing");
      }
    } catch {
      if (!controller.signal.aborted) setMessage("We lost the connection. Try again.");
    } finally {
      if (!controller.signal.aborted) setBusy(null);
    }
  }

  async function reply(event: React.FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || busy) return;
    const controller = new AbortController();
    work.current = controller;
    const position = (now.current.lines.at(-1)?.position ?? -1) + 1;
    setBusy("reply");
    setMessage("");
    setDraft("");
    setAnswer({ asked: text, text: "" });
    let said = "";
    let problem = "";
    try {
      await Promise.all(saves.current.values());
      const response = await fetch(`/api/talk/${talkId}/reply`, {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal, body: JSON.stringify({ text, position }),
      });
      if (!response.ok || !response.body) {
        problem = (await response.json().catch(() => ({}))).message || "Something went wrong. Try again.";
      } else {
        const finished = await readEvents(response.body, (e) => {
          if (e.type === "text") setAnswer({ asked: text, text: (said += e.text) });
          if (e.type === "error") problem = e.message;
        });
        if (!finished) problem = "The answer stopped early. Try again.";
      }
    } catch {
      if (controller.signal.aborted) return;
      problem = "We lost the connection. Try again.";
    }
    if (problem) {
      // Give the reader their words back, so nothing has to be typed twice.
      setMessage(problem);
      setDraft(text);
    } else {
      show([...now.current.lines, { position, role: "reader", content: text }, { position: position + 1, role: "bee", content: said.trim() }]);
    }
    setAnswer(null);
    setBusy(null);
  }

  async function finish() {
    setBusy("finish");
    if (voice.state !== "off") await voice.stop();
    await settle();
  }

  async function remove() {
    if (voice.state !== "off") await voice.stop();
    const { error } = await createClient().from("talks").delete().eq("id", talkId);
    if (error) return setMessage("We couldn't delete the conversation. Try again.");
    now.current.talkId = "";
    show([]);
    setMessage("Conversation deleted.");
    setPhase("start");
  }

  /** Live calls speak fewer languages than typing does. */
  const calls = ON_CALLS.includes(language);
  const live = phase === "voice" && voice.state !== "off";
  const spoken = lines.some((l) => l.role === "reader");
  const full = lines.length >= MAX_LINES;
  const close = () => onClose(spoken && phase !== "done", spoken);

  return (
    <Panel title="Talk it through" onClose={close}>
      {phase === "start" ? (
        <div className="talk-start">
          <Bee outfit={outfit} size={120} />
          <p>BookieBee asks one question about <strong>{chapterTitle}</strong>, then helps you find an idea you can use.</p>
          <LanguageTabs label="Talk in" value={language} disabled={busy !== null} onChange={setLanguage} />
          {calls && <button className="button big" disabled={busy !== null} onClick={() => void begin("voice")}>{busy === "voice" ? "Getting ready…" : "Talk out loud"}</button>}
          <button className={calls ? "button quiet" : "button big"} disabled={busy !== null} onClick={() => void begin("type")}>{busy === "type" ? "Getting ready…" : "Talk by typing"}</button>
          {message && <p className="error" role="alert">{message}</p>}
          <p className="muted small">When you talk out loud, your voice goes to Sarvam AI, which may keep a recording. BookieBee also sees your highlights and notes in this chapter, and the names of your latest cards. A call lasts up to 5 minutes. Only you can see the conversation in Readora, and you can delete it here.</p>
          {isStudy && <p className="muted small">BookieBee explains this book. It doesn&apos;t give medical advice.</p>}
        </div>
      ) : (
        <>
          {live && (
            <div className="call" data-state={voice.state} ref={callBar}>
              <span className="call-bee"><Bee outfit={outfit} size={72} action={voice.state === "speaking" ? "flutter" : "idle"} /></span>
              <p role="status">{voice.muted && voice.state !== "ending" ? "You're muted" : TURN[voice.state]}</p>
              <p className="call-time" aria-label="Time left">{Math.floor(voice.left / 60)}:{String(voice.left % 60).padStart(2, "0")}</p>
            </div>
          )}
          <div className="talk" role="log" aria-label="Conversation" aria-busy={busy === "reply"}>
            {lines.map((line) => <div key={line.position} className={`message from-${line.role}`}><p>{line.content}</p></div>)}
            {answer && (
              <>
                <div className="message from-reader"><p>{answer.asked}</p></div>
                <div className="message from-bee"><p className={answer.text ? undefined : "muted"}>{answer.text || "Thinking…"}</p></div>
              </>
            )}
            {message && <p className="notice" role="alert">{message}</p>}
            {phase === "done" && (spoken ? <CardMaker talkId={talkId} language={language} onDone={(id) => id && onKept?.(id)} onUsed={onUsed} /> : <p className="notice" role="status">Come back and talk whenever you like.</p>)}
            {live && quiet && (
              <div className="talk-ideas" role="note">
                <p className="muted small">Take your time. You could start with:</p>
                <ul lang={language}>{IDEAS[language].map((idea) => <li key={idea}>“{idea}”</li>)}</ul>
              </div>
            )}
            <div ref={bottom} />
          </div>
          <div className="ask">
            {phase === "typing" && !full && (
              <form className="row tight" onSubmit={(event) => void reply(event)}>
                <input aria-label="Your reply" placeholder="Write your reply" maxLength={MAX_REPLY} value={draft} onChange={(e) => setDraft(e.target.value)} />
                <button className="button" disabled={busy !== null || !draft.trim()}>Send</button>
              </form>
            )}
            {phase === "typing" && full && <p>You&apos;ve talked about a lot. Finish here, or start a new conversation.</p>}
            <div className="row spread">
              {phase === "typing" && !full && <SayIt language={language} about={{ bookId, chapter }} disabled={busy !== null} onText={(text) => setDraft((d) => `${d} ${text}`.trim().slice(0, MAX_REPLY))} />}
              {live && <button className="button quiet" aria-pressed={voice.muted} disabled={voice.state === "connecting" || voice.state === "ending"} onClick={voice.toggleMute}>{voice.muted ? "Unmute" : "Mute"}</button>}
              {phase === "done" ? (
                <button className={spoken ? "button quiet" : "button"} onClick={close}>Back to the book</button>
              ) : (
                <button className={live || spoken ? "button" : "button quiet"} disabled={busy !== null && !(live && busy === "voice")} onClick={() => void finish()}>{busy === "finish" ? "Finishing…" : spoken ? "Finish and make my card" : "Finish"}</button>
              )}
              {!live && <button className="link" disabled={busy !== null} onClick={() => void remove()}>Delete conversation</button>}
            </div>
          </div>
        </>
      )}
    </Panel>
  );
}
