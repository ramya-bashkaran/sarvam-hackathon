"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

interface Props {
  /** The reader's number, already hidden except its ends. Empty when nothing is linked. */
  linkedPhone: string;
  /** The bot's number, if it is set up. */
  botNumber: string;
  /** What to send first to join the Twilio Sandbox, such as "join bright-fox". Empty outside the demo. */
  sandboxJoin: string;
}

/** Links the reader's WhatsApp number to their account with a one-time code. */
export function WhatsAppLink({ linkedPhone, botNumber, sandboxJoin }: Props) {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function call(method: "POST" | "DELETE") {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/whatsapp/link", { method });
      const body = (await response.json().catch(() => ({}))) as { code?: string; message?: string };
      if (!response.ok) throw new Error(body.message || "Something went wrong. Try again.");
      if (method === "POST") setCode(body.code ?? "");
      else {
        setCode("");
        router.refresh();
      }
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Something went wrong. Try again.");
    }
    setBusy(false);
  }

  if (linkedPhone) {
    return (
      <div className="stack">
        <p role="status">Linked to <strong>{linkedPhone}</strong>. Message BookieBee there about the book you&apos;re reading, by text or voice note. Send &quot;book&quot; to switch books.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="row">
          <button type="button" className="button danger" disabled={busy} onClick={() => void call("DELETE")}>Unlink WhatsApp</button>
        </div>
      </div>
    );
  }

  if (!botNumber) return <p className="muted">WhatsApp isn&apos;t set up on this server yet.</p>;

  return (
    <div className="stack">
      <p>Talk to BookieBee on WhatsApp. Get a code here, then send it to the bot from your phone.</p>
      {code ? (
        <ol className="stack">
          {sandboxJoin && <li>For the demo, first send <code>{sandboxJoin}</code> to <strong>{botNumber}</strong> on WhatsApp.</li>}
          <li>Send <code>link {code}</code> to <strong>{botNumber}</strong> on WhatsApp.</li>
          <li>The code works once, and for 10 minutes. Then refresh to see the link.</li>
        </ol>
      ) : null}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row">
        <button type="button" className="button" disabled={busy} onClick={() => void call("POST")}>{code ? "Get a new code" : "Link WhatsApp"}</button>
        {code && <button type="button" className="button quiet" onClick={() => router.refresh()}>Refresh</button>}
      </div>
      <p className="muted small">Messages you send to the bot are saved to your BookieBee history for the book you ask about. The bot only replies to what you send.</p>
    </div>
  );
}
