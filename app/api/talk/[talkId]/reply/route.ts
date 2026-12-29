import { z } from "zod";
import { BeeProblem, checkReading, must } from "@/lib/bee/prepare";
import { streamEvents } from "@/lib/bee/stream";
import { chatStream, sarvamIsReady, SarvamError } from "@/lib/sarvam/client";
import { getReader } from "@/lib/supabase/server";
import { explain, problem } from "@/lib/talk/answer";
import { aboutReader } from "@/lib/talk/about";
import { getGuide } from "@/lib/talk/guide";
import { replyMessages } from "@/lib/talk/prompts";
import { MAX_LINE, MAX_LINES, talkReply, type TalkLine } from "@/lib/talk/types";
import type { Language } from "@/lib/languages";

export const maxDuration = 120;

interface Talk {
  book_id: string;
  chapter_position: number;
  language: Language;
  finished_at: string | null;
  talk_lines: TalkLine[];
}

/** One typed turn. It also carries on a voice conversation that was cut off. */
export async function POST(httpRequest: Request, { params }: RouteContext<"/api/talk/[talkId]/reply">) {
  const { talkId } = await params;
  const { supabase, reader } = await getReader();
  if (!reader) return problem(401, "Sign in to talk to BookieBee.");
  const parsed = talkReply.safeParse(await httpRequest.json().catch(() => null));
  if (!parsed.success) return problem(400, "Write a shorter message and try again.");
  if (!z.uuid().safeParse(talkId).success) return problem(404, "We couldn't find that conversation.");

  try {
    const talk = must(await supabase.from("talks").select("book_id, chapter_position, language, finished_at, talk_lines(position, role, content)")
      .eq("id", talkId).eq("user_id", reader.id).maybeSingle()) as Talk | null;
    if (!talk) throw new BeeProblem(404, "We couldn't find that conversation.");
    const lines = talk.talk_lines.sort((a, b) => a.position - b.position);
    // The connection dropped after this reply was saved, and the reader sent it again. They get the answer that is already there.
    const at = lines.findIndex((l) => l.position === parsed.data.position);
    if (at >= 0 && lines[at].role === "reader" && lines[at].content === parsed.data.text && lines[at + 1]?.role === "bee") {
      return streamEvents(httpRequest.signal, async (send) => {
        send({ type: "text", text: lines[at + 1].content });
        send({ type: "done", cut: false, partial: false });
      });
    }
    if (talk.finished_at || lines.length >= MAX_LINES) throw new BeeProblem(409, "This conversation is finished. Start a new one to keep talking.");
    if (!sarvamIsReady()) throw new SarvamError("setup");

    const where = { bookId: talk.book_id, chapter: talk.chapter_position, language: talk.language };
    const [reading, profile, chapter, about] = await Promise.all([
      checkReading(supabase, reader.id, { ...where, wholeBook: false }),
      supabase.from("profiles").select("level").eq("id", reader.id).maybeSingle(),
      supabase.from("chapters").select("title").eq("book_id", talk.book_id).eq("position", talk.chapter_position).maybeSingle(),
      aboutReader(supabase, reader.id, talk.book_id, talk.chapter_position),
    ]);
    const level = profile.data?.level === "experienced" ? "experienced" : "beginner";
    const spend = async () => {
      const left = must(await supabase.rpc("use_ai_allowance")) as number;
      if (left < 0) throw new BeeProblem(429, "BookieBee has done all it can today. Come back tomorrow.");
    };
    const guide = await getGuide(supabase, reader.id, where, reading, level, spend);
    await spend();

    const messages = replyMessages({ book: reading.book, chapterTitle: chapter.data?.title ?? "", level, language: talk.language, guide, about, lines, text: parsed.data.text });
    const next = (lines.at(-1)?.position ?? -1) + 1;
    return streamEvents(httpRequest.signal, async (send, signal) => {
      let answer = "";
      const pieces = chatStream({ model: "sarvam-105b-conversations", maxTokens: talk.language !== "en" ? 700 : 350, temperature: 0.5, messages, signal });
      for (let piece = await pieces.next(); !piece.done; piece = await pieces.next()) {
        answer += piece.value;
        send({ type: "text", text: piece.value });
      }
      answer = answer.trim().slice(0, MAX_LINE);
      if (!answer) throw new SarvamError("invalid");
      // Saved together, so a failed answer can be tried again without repeating the reader.
      const saved = await supabase.from("talk_lines").insert([
        { talk_id: talkId, position: next, role: "reader", content: parsed.data.text },
        { talk_id: talkId, position: next + 1, role: "bee", content: answer },
      ]);
      if (saved.error) throw new Error(saved.error.message);
      send({ type: "done", cut: false, partial: false });
    });
  } catch (error) {
    return explain(error);
  }
}
