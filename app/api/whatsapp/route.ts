import { after } from "next/server";
import { handleMessage } from "@/lib/whatsapp/handle";
import { phoneFrom } from "@/lib/whatsapp/messages";
import { validSignature } from "@/lib/whatsapp/twilio";

export const maxDuration = 60;

const nothing = () => new Response("<Response></Response>", { headers: { "Content-Type": "text/xml" } });

/**
 * Twilio calls this for every message a reader sends to the bot. It has about 15 seconds to answer,
 * so we answer at once and send the reply afterwards.
 */
export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const params: Record<string, string> = {};
  for (const [name, value] of form ?? []) if (typeof value === "string") params[name] = value;
  if (!form || !validSignature(request.headers.get("x-twilio-signature"), params)) return new Response("Forbidden", { status: 403 });

  const phone = phoneFrom(params.From);
  if (!phone || !params.MessageSid) return new Response("Bad request", { status: 400 });
  const voice = Number(params.NumMedia) > 0 && /^audio\//i.test(params.MediaContentType0 ?? "") && params.MediaUrl0;
  after(() => handleMessage({ sid: params.MessageSid, phone, body: params.Body ?? "", ...(voice && { media: { url: params.MediaUrl0, type: params.MediaContentType0 } }) }));
  return nothing();
}
