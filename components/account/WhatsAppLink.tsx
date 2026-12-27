"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

interface Props {
  /** The reader's number, already hidden except its ends. Empty when nothing is linked. */
  linkedPhone: string;
  /** The bot's number, if it is set up. */
  botNumber: string;
  /** What to send first on Twilio's trial, such as "join bright-fox". Empty once the bot is open to everyone. */
  testerJoin: string;
}

/** Opens WhatsApp with the message already typed. */
const chat = (number: string, text?: string) => `https://wa.me/${number.replace(/\D/g, "")}${text ? `?text=${encodeURIComponent(text)}` : ""}`;

/** Links the reader's WhatsApp number to their library with a one-time code. */
export function WhatsAppLink({ linkedPhone, botNumber, testerJoin }: Props) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Coming back from WhatsApp shows whether it worked, without a button to press.
  useEffect(() => {
    if (!code || linkedPhone) return;
    const look = () => { if (document.visibilityState === "visible") router.refresh(); };
    document.addEventListener("visibilitychange", look);
    window.addEventListener("focus", look);
    return () => {
      document.removeEventListener("visibilitychange", look);
      window.removeEventListener("focus", look);
    };
  }, [code, linkedPhone, router]);

  async function call(method: "POST" | "DELETE") {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/whatsapp/link", { method });
      const body = (await response.json().catch(() => ({}))) as { code?: string; message?: string };
      if (!response.ok) throw new Error(body.message || "Something went wrong. Try again.");
      setCode(method === "POST" ? (body.code ?? "") : "");
      if (method === "DELETE") router.refresh();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Something went wrong. Try again.");
    }
    setBusy(false);
  }

  const testing = testerJoin && <p className="muted small">We&apos;re still testing this. For now it works only with phone numbers our team has added.</p>;

  if (linkedPhone) {
    return (
      <div className="stack">
        <p role="status">Linked to <strong>{linkedPhone}</strong>. Ask BookieBee there about the book you&apos;re reading, by text or voice note. Send &quot;book&quot; to switch books.</p>
        {testing}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="row">
          {botNumber && <a className="button" href={chat(botNumber)} target="_blank" rel="noreferrer">Open the chat</a>}
          <button type="button" className="button danger" disabled={busy} onClick={() => void call("DELETE")}>Unlink WhatsApp</button>
        </div>
      </div>
    );
  }

  if (!botNumber) return <p className="muted">WhatsApp isn&apos;t set up on this server yet.</p>;

  return (
    <div className="stack">
      <p>Ask BookieBee about your book on WhatsApp, by text or voice note.</p>
      {testing}
      {code && (
        <ol className="stack">
          {testerJoin && (
            <li className="stack">
              <span>Send <code>{testerJoin}</code> to <strong>{botNumber}</strong>.</span>
              <a className="button quiet" href={chat(botNumber, testerJoin)} target="_blank" rel="noreferrer">Join on WhatsApp</a>
            </li>
          )}
          <li className="stack">
            <span>Send <code>link {code}</code> to <strong>{botNumber}</strong>. It works once, for 10 minutes.</span>
            <a className="button" href={chat(botNumber, `link ${code}`)} target="_blank" rel="noreferrer">Send it on WhatsApp</a>
          </li>
        </ol>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row">
        <button type="button" className={code ? "button quiet" : "button"} disabled={busy} onClick={() => void call("POST")}>{code ? "Get a new code" : "Link WhatsApp"}</button>
        {code && <button type="button" className="button quiet" onClick={() => router.refresh()}>I&apos;ve sent it</button>}
      </div>
      <p className="muted small">Your messages pass through WhatsApp and Twilio, and are saved in your BookieBee history for that book. BookieBee only replies to what you send.</p>
    </div>
  );
}
