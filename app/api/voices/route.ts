import { randomUUID } from "node:crypto";
import { z } from "zod";
import { heardConsent } from "@/lib/loved/consent";
import { removeLovedVoice } from "@/lib/loved/remove";
import { must } from "@/lib/must";
import { sarvamIsReady, SarvamError } from "@/lib/sarvam/client";
import { transcribe } from "@/lib/sarvam/listen";
import { createVoice, deleteVoice, VoiceProblem } from "@/lib/sarvam/voices";
import { createAdminClient } from "@/lib/supabase/admin";
import { getReader } from "@/lib/supabase/server";
import { explain, problem } from "@/lib/talk/answer";
import { MAX_RECORDING } from "@/lib/voice";

export const maxDuration = 120;

const REFUSED = {
  have: [409, "You already have three voices. Delete one first to record another."],
  limit: [429, "That's all the tries for today. Try again tomorrow."],
  full: [503, "There's no room for more voices right now. Try again another day."],
} as const;

/** Copies an adult's voice, once they have said aloud that they agree. The recording goes to Sarvam and isn't saved here. */
export async function POST(httpRequest: Request) {
  const { supabase, reader } = await getReader();
  if (!reader) return problem(401, "Sign in first.");
  if (reader.isGuest) return problem(403, "Keep your library with an email or Google first, so you can always come back and delete the voice.");
  if (Number(httpRequest.headers.get("content-length")) > MAX_RECORDING + 2000) return problem(413, "That recording is too long.");
  const form = await httpRequest.formData().catch(() => null);
  const audio = form?.get("audio");
  const language = form?.get("language");
  const name = String(form?.get("name") ?? "").replace(/\s+/g, " ").trim();
  if (!(audio instanceof Blob) || !audio.type.startsWith("audio/wav") || audio.size < 1000 || (language !== "en" && language !== "ta")) return problem(400, "We didn't hear anything. Try again.");
  if (audio.size > MAX_RECORDING) return problem(413, "That recording is too long.");
  if (!name || name.length > 40) return problem(400, "Give the voice a name of up to 40 letters.");

  try {
    if (!sarvamIsReady()) throw new SarvamError("setup");
    const admin = createAdminClient();
    const claim = must(await supabase.rpc("claim_voice_copy")) as string;
    if (claim !== "ok") {
      const [status, message] = REFUSED[claim as keyof typeof REFUSED] ?? REFUSED.limit;
      return problem(status, message);
    }
    const words = must(await admin.rpc("take_voice_words", { reader: reader.id })) as string[] | null;
    if (!words) return problem(410, "Those four words are too old. Here are new ones.");

    const heard = heardConsent(await transcribe(audio, language), language, words);
    if (heard === "no_consent") return problem(422, "We didn't hear them agree. Read the whole passage, exactly as it's written.");
    if (heard === "wrong_words") return problem(422, "We didn't hear the four words clearly. Here are new ones.");

    // Sarvam gets a made-up name. What the reader calls the voice stays here.
    const sarvamId = await createVoice(audio, `readora-${randomUUID().slice(0, 8)}`, language);
    const saved = await admin.from("reader_voices").insert({ user_id: reader.id, name, sarvam_id: sarvamId }).select("id, name").single();
    if (saved.error) {
      // Nobody could find this voice again, so it must not stay at Sarvam.
      await deleteVoice(sarvamId).catch(() => console.error("A voice was left at Sarvam", sarvamId));
      throw new Error(saved.error.message);
    }
    return Response.json({ voice: saved.data });
  } catch (error) {
    if (error instanceof VoiceProblem) return problem(422, error.message);
    if (error instanceof SarvamError && error.code !== "setup" && error.code !== "credits" && error.code !== "busy") return problem(503, "We couldn't copy the voice. Try again in a minute.");
    return explain(error);
  }
}

/** Deletes one of the reader's copied voices, here and at Sarvam. */
export async function DELETE(httpRequest: Request) {
  const { reader } = await getReader();
  if (!reader) return problem(401, "Sign in first.");
  const voice = new URL(httpRequest.url).searchParams.get("id");
  if (!z.uuid().safeParse(voice).success) return problem(400, "Choose which voice to delete.");
  try {
    await removeLovedVoice(createAdminClient(), reader.id, voice!);
    return Response.json({ deleted: true });
  } catch (error) {
    console.error("Deleting a voice failed", (error as Error).message);
    return problem(503, "We couldn't delete the voice. Nothing has changed, so try again.");
  }
}
