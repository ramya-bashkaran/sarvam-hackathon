import "server-only";
import twilio from "twilio";
import { MAX_RECORDING } from "@/lib/voice";
import { cutForWhatsApp } from "./messages";

const TIMEOUT_MS = 15_000;
const MEDIA_RETRY_MS = 1000;

function setting(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set.`);
  return value;
}

/** True when Twilio signed this request. The URL is the one Twilio was given, which differs between Vercel and ngrok. */
export function validSignature(signature: string | null, params: Record<string, string>): boolean {
  if (!signature) return false;
  return twilio.validateRequest(setting("TWILIO_AUTH_TOKEN"), signature, setting("TWILIO_WEBHOOK_URL"), params);
}

export class MediaError extends Error {
  constructor(readonly reason: "too_large" | "unavailable", detail = "") {
    super(reason === "too_large" ? "The voice note is too large." : `The voice note could not be downloaded${detail && ` (${detail})`}.`);
  }
}

/** Downloads a voice note from Twilio, with a timeout and a size cap. */
export async function downloadMedia(url: string, maxBytes = MAX_RECORDING): Promise<{ bytes: Uint8Array<ArrayBuffer>; type: string }> {
  const target = new URL(url);
  if (target.protocol !== "https:" || !/(^|\.)twilio\.com$/.test(target.hostname)) throw new MediaError("unavailable", `unexpected address ${target.hostname}`);

  const login = Buffer.from(`${setting("TWILIO_ACCOUNT_SID")}:${setting("TWILIO_AUTH_TOKEN")}`).toString("base64");
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const load = () => fetch(target, { headers: { Authorization: `Basic ${login}` }, signal }).catch(() => {
    throw new MediaError("unavailable", "no answer");
  });
  let response = await load();
  // Twilio can call us a moment before the file is ready.
  for (let tries = 0; response.status === 404 && tries < 2; tries++) {
    await new Promise((resolve) => setTimeout(resolve, MEDIA_RETRY_MS));
    response = await load();
  }
  if (!response.ok || !response.body) throw new MediaError("unavailable", `status ${response.status}`);
  if (Number(response.headers.get("content-length")) > maxBytes) throw new MediaError("too_large");

  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = response.body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) throw new MediaError("too_large");
      chunks.push(value);
    }
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    throw error instanceof MediaError ? error : new MediaError("unavailable");
  }
  return { bytes: new Uint8Array(Buffer.concat(chunks)), type: response.headers.get("content-type") ?? "" };
}

/**
 * Sends one message and returns Twilio's id for it. A recording goes on its own,
 * because WhatsApp drops any text sent along with audio.
 */
export async function sendWhatsApp(phone: string, message: { text: string } | { audio: string }): Promise<string> {
  const client = twilio(setting("TWILIO_ACCOUNT_SID"), setting("TWILIO_AUTH_TOKEN"), { timeout: TIMEOUT_MS });
  const from = setting("TWILIO_WHATSAPP_NUMBER").replace(/^whatsapp:/i, "");
  const sent = await client.messages.create({
    from: `whatsapp:${from}`,
    to: `whatsapp:${phone}`,
    ...("text" in message ? { body: cutForWhatsApp(message.text) } : { mediaUrl: [message.audio] }),
  });
  return sent.sid;
}

/** The same replies, written into the answer to Twilio's own request. */
export function replyXml(texts: string[]): string {
  const response = new twilio.twiml.MessagingResponse();
  // XML can't hold control characters, so one would spoil the whole reply.
  for (const text of texts) response.message(cutForWhatsApp(text).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ""));
  return response.toString();
}

/** What went wrong, for the server log. Twilio's own messages can name the reader's number, so numbers are hidden. */
export function why(error: unknown): string {
  if (!(error instanceof Error)) return "unknown error";
  const code = (error as { code?: unknown }).code;
  return `${typeof code === "number" ? `Twilio ${code}: ` : ""}${error.message}`.replace(/\+?\d{8,}/g, "(number)");
}
