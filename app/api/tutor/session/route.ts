import { z } from "zod";
import { getReader } from "@/lib/supabase/server";
import { explain, problem } from "@/lib/talk/answer";
import { clearSession, findSession, listSessions, loadLines } from "@/lib/tutor/session";

const id = z.uuid();

/** Without `sessionId`: the reader's latest lessons. With it: that lesson and its lines. */
export async function GET(httpRequest: Request) {
  const { supabase, reader } = await getReader();
  if (!reader) return problem(401, "Sign in to see your lessons.");
  const wanted = new URL(httpRequest.url).searchParams.get("sessionId");
  try {
    if (wanted === null) return Response.json({ sessions: await listSessions(supabase, reader.id) });
    const sessionId = id.safeParse(wanted);
    if (!sessionId.success) return problem(400, "That isn't a lesson.");
    const session = await findSession(supabase, reader.id, sessionId.data);
    if (!session) return problem(404, "That lesson wasn't found.");
    return Response.json({ session, messages: await loadLines(supabase, reader.id, session.id) });
  } catch (error) {
    return explain(error);
  }
}

/** Clears one lesson and everything said in it. */
export async function DELETE(httpRequest: Request) {
  const { supabase, reader } = await getReader();
  if (!reader) return problem(401, "Sign in to clear a lesson.");
  const sessionId = id.safeParse(new URL(httpRequest.url).searchParams.get("sessionId"));
  if (!sessionId.success) return problem(400, "That isn't a lesson.");
  try {
    if (!(await clearSession(supabase, reader.id, sessionId.data))) return problem(404, "That lesson wasn't found.");
    return Response.json({ cleared: true });
  } catch (error) {
    return explain(error);
  }
}
