import { after } from "next/server";
import { z } from "zod";
import { BeeProblem, checkReading, must } from "@/lib/bee/prepare";
import { draftCard, type OtherCard } from "@/lib/cards/draft";
import { findOwnWords, findPassage } from "@/lib/cards/own";
import { ask, doubtful } from "@/lib/check";
import type { CardDraft } from "@/lib/cards/types";
import { sarvamIsReady, SarvamError } from "@/lib/sarvam/client";
import { getReader } from "@/lib/supabase/server";
import { explain, problem } from "@/lib/talk/answer";
import { getGuide } from "@/lib/talk/guide";
import { rateTalk } from "@/lib/talk/rate";
import type { TalkLine } from "@/lib/talk/types";
import type { Language } from "@/lib/languages";

export const maxDuration = 120;

interface Talk {
  book_id: string;
  chapter_position: number;
  language: Language;
  voice_at: string | null;
  talk_lines: TalkLine[];
  card_drafts: { content: CardDraft } | null;
  cards: { id: string } | null;
}

/** Drafts a card from a conversation. Nothing is kept until the reader says so. */
export async function POST(_request: Request, { params }: RouteContext<"/api/talk/[talkId]/card">) {
  const { talkId } = await params;
  const { supabase, reader } = await getReader();
  if (!reader) return problem(401, "Sign in to make a card.");
  if (!z.uuid().safeParse(talkId).success) return problem(404, "We couldn't find that conversation.");

  try {
    const talk = must(await supabase.from("talks")
      .select("book_id, chapter_position, language, voice_at, talk_lines(position, role, content), card_drafts(content), cards(id)")
      .eq("id", talkId).eq("user_id", reader.id).maybeSingle()) as Talk | null;
    if (!talk) throw new BeeProblem(404, "We couldn't find that conversation.");
    if (talk.cards) throw new BeeProblem(409, "You already kept a card from this conversation.");
    if (talk.card_drafts) return Response.json(talk.card_drafts.content);
    const lines = talk.talk_lines.sort((a, b) => a.position - b.position);
    if (!lines.some((l) => l.role === "reader")) throw new BeeProblem(409, "Talk with BookieBee first, then make a card.");

    const where = { bookId: talk.book_id, chapter: talk.chapter_position, language: talk.language };
    const [reading, profile, chapterRow, otherRows] = await Promise.all([
      checkReading(supabase, reader.id, { ...where, wholeBook: false }),
      supabase.from("profiles").select("level").eq("id", reader.id).maybeSingle(),
      supabase.from("chapters").select("title, paragraphs").eq("book_id", talk.book_id).eq("position", talk.chapter_position).maybeSingle(),
      supabase.from("cards").select("id, name, idea, book_title").eq("user_id", reader.id).order("created_at", { ascending: false }).limit(30),
    ]);
    const chapter = must(chapterRow) as { title: string; paragraphs: string[] } | null;
    if (!chapter) throw new BeeProblem(404, "We couldn't find that chapter.");
    const spend = async () => {
      if (!sarvamIsReady()) throw new SarvamError("setup");
      const left = must(await supabase.rpc("use_ai_allowance")) as number;
      if (left < 0) throw new BeeProblem(429, "BookieBee has done all it can today. You can still write the card yourself.");
    };
    const level = profile.data?.level === "experienced" ? "experienced" : "beginner";
    const guide = await getGuide(supabase, reader.id, where, reading, level, spend);
    await spend();
    const drafted = await draftCard({
      book: reading.book, chapter, language: talk.language, guide, lines, others: (must(otherRows) ?? []) as OtherCard[], spend,
      holds: async (idea) => {
        const state = { reader: lines.filter((l) => l.role === "reader").map((l) => l.content).join("\n"), chapter_notes: guide.notes };
        const chances = await ask(supabase, state, { holds: { type: "noul", instructions: { question: "Does this idea follow from what the reader said, or from the chapter notes? It can be in other words, or in another language.", idea } } });
        return !doubtful(chances?.holds);
      },
    });
    const [fields, source] = await Promise.all([
      findOwnWords(supabase, lines, drafted.fields),
      drafted.source ?? findPassage(supabase, drafted.fields, guide.ideas, chapter.paragraphs),
    ]);
    const draft = { ...drafted, fields, source };
    const { error } = await supabase.from("card_drafts").insert({ talk_id: talkId, content: draft });
    // Another tab drafted one at the same time. The saved one is the one that will be there next time.
    if (error?.code === "23505") {
      const first = must(await supabase.from("card_drafts").select("content").eq("talk_id", talkId).maybeSingle()) as { content: CardDraft } | null;
      if (first) return Response.json(first.content);
    } else if (error) console.error("Could not save the card draft", error.message);
    // A conversation left open is over once it becomes a card, so typing starts a new one next time.
    await supabase.from("talks").update({ finished_at: new Date().toISOString() }).eq("id", talkId).is("finished_at", null);
    after(() => rateTalk(supabase, { id: talkId, voice: talk.voice_at !== null, language: talk.language, lines, paragraphs: chapter.paragraphs }));
    return Response.json(draft satisfies CardDraft);
  } catch (error) {
    return explain(error);
  }
}
