import { BeeProblem, checkReading, must } from "@/lib/bee/prepare";
import { sarvamIsReady, SarvamError } from "@/lib/sarvam/client";
import { voiceIsReady } from "@/lib/sarvam/voice";
import { getReader } from "@/lib/supabase/server";
import { explain, problem } from "@/lib/talk/answer";
import { aboutReader } from "@/lib/talk/about";
import { getGuide } from "@/lib/talk/guide";
import { agentVariables, greeting } from "@/lib/talk/prompts";
import { talkRequest, type TalkLine, type TalkStart } from "@/lib/talk/types";

export const maxDuration = 120;

/** Starts a conversation about a chapter. Typing picks up an unfinished one. */
export async function POST(httpRequest: Request) {
  const { supabase, reader } = await getReader();
  if (!reader) return problem(401, "Sign in to talk to BookieBee.");
  const parsed = talkRequest.safeParse(await httpRequest.json().catch(() => null));
  if (!parsed.success) return problem(400, "Something went wrong. Reload the page and try again.");
  const request = parsed.data;
  const voice = request.mode === "voice";

  try {
    const reading = await checkReading(supabase, reader.id, { ...request, wholeBook: false });
    if (voice && !voiceIsReady()) return problem(503, "Voice isn't connected yet. You can talk by typing.");

    const mine = { user_id: reader.id, book_id: request.bookId, chapter_position: request.chapter, language: request.language };
    if (!voice) {
      const open = must(await supabase.from("talks").select("id, talk_lines(position, role, content)").match(mine).is("finished_at", null)
        .order("created_at", { ascending: false }).limit(1).maybeSingle()) as { id: string; talk_lines: TalkLine[] } | null;
      if (open?.talk_lines.length) {
        const lines = open.talk_lines.sort((a, b) => a.position - b.position);
        return Response.json({ talkId: open.id, language: request.language, lines, variables: null } satisfies TalkStart);
      }
    }

    const [profile, chapter, about] = await Promise.all([
      supabase.from("profiles").select("level").eq("id", reader.id).maybeSingle(),
      supabase.from("chapters").select("title, books(language)").eq("book_id", request.bookId).eq("position", request.chapter).maybeSingle<{ title: string; books: { language: string } | null }>(),
      voice ? aboutReader(supabase, reader.id, request.bookId, request.chapter) : null,
    ]);
    const level = profile.data?.level === "experienced" ? "experienced" : "beginner";
    const guide = await getGuide(supabase, reader.id, request, reading, level, async () => {
      if (!sarvamIsReady()) throw new SarvamError("setup");
      const left = must(await supabase.rpc("use_ai_allowance")) as number;
      if (left < 0) throw new BeeProblem(429, "BookieBee has done all it can today. Come back tomorrow.");
    });

    const talk = must(await supabase.from("talks")
      .insert({ book_id: request.bookId, chapter_position: request.chapter, language: request.language }).select("id").single()) as { id: string };
    const first: TalkLine = { position: 0, role: "bee", content: greeting(request.language, guide.question) };
    must(await supabase.from("talk_lines").insert({ talk_id: talk.id, ...first }));
    const variables = about && agentVariables({ talkId: talk.id, book: { ...reading.book, language: chapter.data?.books?.language }, chapterTitle: chapter.data?.title ?? "", level, guide, about });
    return Response.json({ talkId: talk.id, language: request.language, lines: [first], variables } satisfies TalkStart);
  } catch (error) {
    return explain(error);
  }
}
