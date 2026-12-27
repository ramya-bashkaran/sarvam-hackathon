import "server-only";
import twilio from "twilio";
import { MAX_RECORDING } from "@/lib/voice";
import { cutForWhatsApp } from "./messages";

const TIMEOUT_MS = 15_000;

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
  constructor(readonly reason: "too_large" | "unavailable") {
    super(reason === "too_large" ? "The voice note is too large." : "The voice note could not be downloaded.");
  }
}

/** Downloads a voice note from Twilio, with a timeout and a size cap. */
export async function downloadMedia(url: string, maxBytes = MAX_RECORDING): Promise<{ bytes: Uint8Array<ArrayBuffer>; type: string }> {
  const target = new URL(url);
  if (target.protocol !== "https:" || !/(^|\.)twilio\.com$/.test(target.hostname)) throw new MediaError("unavailable");

  const login = Buffer.from(`${setting("TWILIO_ACCOUNT_SID")}:${setting("TWILIO_AUTH_TOKEN")}`).toString("base64");
  const response = await fetch(target, { headers: { Authorization: `Basic ${login}` }, signal: AbortSignal.timeout(TIMEOUT_MS) }).catch(() => {
    throw new MediaError("unavailable");
  });
  if (!response.ok || !response.body) throw new MediaError("unavailable");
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

/** Sends a text reply, with one media file if there is one. Returns Twilio's message id. */
export async function sendWhatsApp(phone: string, body: string, mediaUrl?: string): Promise<string> {
  const client = twilio(setting("TWILIO_ACCOUNT_SID"), setting("TWILIO_AUTH_TOKEN"), { timeout: TIMEOUT_MS });
  const from = setting("TWILIO_WHATSAPP_NUMBER").replace(/^whatsapp:/i, "");
  const message = await client.messages.create({
    from: `whatsapp:${from}`,
    to: `whatsapp:${phone}`,
    body: cutForWhatsApp(body),
    ...(mediaUrl && { mediaUrl: [mediaUrl] }),
  });
  return message.sid;
}
