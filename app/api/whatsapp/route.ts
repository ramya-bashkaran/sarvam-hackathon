import { after } from "next/server";
import { handleMessage, replyWithin, type Incoming } from "@/lib/whatsapp/handle";
import { phoneFrom } from "@/lib/whatsapp/messages";
import { replyXml, validSignature } from "@/lib/whatsapp/twilio";

export const maxDuration = 120;

/** Twilio waits 15 seconds for an answer. This leaves time to say that BookieBee is still thinking. */
const ANSWER_WITHIN = 12_000;

const xml = (body: string) => new Response(body, { headers: { "Content-Type": "text/xml" } });

/**
 * Twilio calls this for every message a reader sends to the bot. Usually we answer at once and send the reply afterwards.
 * Some Twilio accounts can't send messages of their own, so TWILIO_REPLY=webhook puts the reply in this answer instead.
 */
export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const params: Record<string, string> = {};
  for (const [name, value] of form ?? []) if (typeof value === "string") params[name] = value;
  if (!form || !validSignature(request.headers.get("x-twilio-signature"), params)) {
    console.error("A WhatsApp request was refused. If it came from Twilio, check TWILIO_AUTH_TOKEN and TWILIO_WEBHOOK_URL.");
    return new Response("Forbidden", { status: 403 });
  }

  const phone = phoneFrom(params.From);
  if (!phone || !params.MessageSid) return new Response("Bad request", { status: 400 });
  const files = Number(params.NumMedia) > 0;
  const voice = files && /^audio\//i.test(params.MediaContentType0 ?? "") && params.MediaUrl0;
  const message: Incoming = {
    sid: params.MessageSid, phone, body: params.Body ?? "",
    ...(voice ? { media: { url: params.MediaUrl0, type: params.MediaContentType0 } } : files && { otherFile: true }),
  };

  if (process.env.TWILIO_REPLY !== "webhook") {
    after(() => handleMessage(message));
    return xml("<Response></Response>");
  }
  const { texts, rest } = await replyWithin(message, ANSWER_WITHIN);
  after(() => rest);
  return xml(replyXml(texts));
}
