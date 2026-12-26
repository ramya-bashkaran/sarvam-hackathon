import { BeeProblem, must } from "@/lib/bee/prepare";
import { mix, pickOthers } from "@/lib/recall/check";
import { today, type Recall, type RecallCard } from "@/lib/recall/types";
import { writeSituation } from "@/lib/recall/write";
import { sarvamIsReady, SarvamError } from "@/lib/sarvam/client";
import { getReader } from "@/lib/supabase/server";
import { explain, problem } from "@/lib/talk/answer";

export const maxDuration = 70;

/** The next situation to practise. Cards that are due come first, then the ones practised longest ago. */
export async function POST() {
  const { supabase, reader } = await getReader();
  if (!reader) return problem(401, "Sign in to practise.");
  try {
    // One that was made but never answered is used first, so it isn't paid for twice.
    const waiting = must(await supabase.from("recalls").select("id, language, situation, options").is("answered_at", null).order("created_at").limit(1)) as Recall[];
    if (waiting[0]) return Response.json(waiting[0]);

    const [cardRows, reviewRows] = await Promise.all([
      supabase.from("cards").select("id, name, idea, use_when, fails_when, my_example, language").eq("user_id", reader.id).limit(500),
      supabase.from("reviews").select("card_id, due").not("card_id", "is", null).order("reviewed_at", { nullsFirst: true }).order("created_at").limit(500),
    ]);
    const cards = must(cardRows) as RecallCard[];
    const reviews = must(reviewRows) as { card_id: string; due: string | null }[];
    const next = reviews.find((r) => r.due && r.due <= today()) ?? reviews[0];
    const card = cards.find((c) => c.id === next?.card_id);
    if (!card) throw new BeeProblem(409, "Keep a card first. Finish a chapter and talk it through with BookieBee.");

    const others = pickOthers(card, cards);
    let asked: { situation: string; why: string; made: string[] };
    try {
      if (!sarvamIsReady()) throw new SarvamError("setup");
      if ((must(await supabase.rpc("use_ai_allowance")) as number) < 0) throw new BeeProblem(429, "BookieBee has done all it can today. Come back tomorrow.");
      asked = await writeSituation(card, others);
    } catch (error) {
      // Practice still works from the reader's own words when BookieBee can't write one.
      if (!(error instanceof SarvamError || error instanceof BeeProblem) || !card.use_when.trim() || others.length === 0) throw error;
      asked = { situation: card.use_when, why: "", made: [] };
    }
    const { options, answer } = mix(card.name, [...others.map((o) => o.name), ...asked.made]);
    const id = must(await supabase.rpc("create_recall", { card: card.id, lang: card.language, situation: asked.situation, options, answer, why: asked.why })) as string | null;
    if (!id) throw new BeeProblem(429, "That's plenty of practice for one day. Come back tomorrow.");
    return Response.json({ id, language: card.language, situation: asked.situation, options } satisfies Recall);
  } catch (error) {
    return explain(error);
  }
}
