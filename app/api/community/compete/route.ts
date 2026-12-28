import { BeeProblem, checkReading, must } from "@/lib/bee/prepare";
import { isExtra } from "@/lib/books/extras";
import { guardApi } from "@/lib/community/guard";
import { cleanScoring, competitionMessage, createCompetition, scoringWorks } from "@/lib/community/scoring";
import { writeQuiz } from "@/lib/quiz/write";
import { sarvamIsReady, SarvamError } from "@/lib/sarvam/client";
import { createAdminClient } from "@/lib/supabase/admin";
import { explain, problem } from "@/lib/talk/answer";

export const maxDuration = 130;

const SCOPES = new Set(["browse", "mine", "history"]);

/** The competitions a reader can browse, is in, or has finished. */
export async function GET(request: Request) {
  const guarded = await guardApi();
  if (guarded instanceof Response) return guarded;
  const scope = new URL(request.url).searchParams.get("scope") ?? "browse";
  if (!SCOPES.has(scope)) return problem(400, "Something went wrong. Reload the page and try again.");
  const { data, error } = await guarded.supabase.rpc("competition_list", { p_scope: scope });
  if (error) {
    console.error("Competition list error:", error.message);
    return problem(502, "We couldn't load competitions. Try again.");
  }
  return Response.json(data);
}

/** Makes a competition. A quiz battle also writes its questions here, so it never exists without them. */
export async function POST(httpRequest: Request) {
  const guarded = await guardApi();
  if (guarded instanceof Response) return guarded;
  const parsed = createCompetition.safeParse(await httpRequest.json().catch(() => null));
  if (!parsed.success) return problem(400, "Something in the form isn't right. Check it and try again.");
  const input = parsed.data;
  const scoring = input.scoring ? cleanScoring(input.type, input.scoring) : null;
  if (scoring && !scoringWorks(scoring) && input.type !== "quiz_battle") return problem(400, competitionMessage({ message: "bad_scoring" }));

  try {
    if (input.type !== "quiz_battle") {
      const { data, error } = await guarded.supabase.rpc("competition_create", {
        p_title: input.title, p_about: input.about, p_type: input.type, p_visibility: input.visibility, p_genre: input.genre,
        p_starts: input.startsAt ?? new Date().toISOString(), p_ends: input.endsAt, p_scoring: scoring, p_group: input.groupId ?? null,
      });
      if (error) return problem(400, competitionMessage(error));
      return Response.json({ id: data as string });
    }

    if (!input.bookId || input.chapter === undefined) return problem(400, "Pick the book and chapter the battle is about.");
    const { supabase, reader } = guarded;
    const reading = await checkReading(supabase, reader.id, { bookId: input.bookId, chapter: input.chapter, wholeBook: false });
    const about = must(await supabase.from("chapters").select("title, paragraphs").eq("book_id", input.bookId).eq("position", input.chapter).maybeSingle()) as { title: string; paragraphs: string[] } | null;
    if (!about) throw new BeeProblem(404, "We couldn't find that chapter.");
    if (isExtra(about.title) || about.paragraphs.join(" ").length < 400) throw new BeeProblem(409, "This part is too short for a quiz. Try another chapter.");
    // Checked again in the database. Here it saves paying for questions nobody could use.
    if (input.visibility === "public" && (must(await supabase.from("books").select("owner_id").eq("id", input.bookId).maybeSingle()) as { owner_id: string | null } | null)?.owner_id !== null) return problem(409, competitionMessage({ message: "private_book" }));
    if (!sarvamIsReady()) throw new SarvamError("setup");
    if ((must(await supabase.rpc("use_ai_allowance")) as number) < 0) throw new BeeProblem(429, "BookieBee has done all it can today. Come back tomorrow.");

    const { questions, keys } = await writeQuiz(supabase, { book: reading.book, chapter: about, language: input.language, difficulty: 2, before: [] });
    if (questions.length < 3) throw new BeeProblem(409, "BookieBee couldn't write enough good questions for that chapter. Try another one.");
    const { data, error } = await createAdminClient().rpc("competition_create_battle", {
      p_owner: reader.id, p_title: input.title, p_about: input.about, p_visibility: input.visibility, p_genre: input.genre,
      p_starts: input.startsAt ?? new Date().toISOString(), p_ends: input.endsAt, p_scoring: scoring, p_book: input.bookId, p_chapter: input.chapter,
      p_questions: questions, p_keys: keys,
    });
    if (error) return problem(400, competitionMessage(error));
    return Response.json({ id: data as string });
  } catch (error) {
    return explain(error);
  }
}
