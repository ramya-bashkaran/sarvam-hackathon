import "server-only";
import { redirect } from "next/navigation";
import { getReader, requireReader, type Reader } from "@/lib/supabase/server";

export interface FullReaderGuard {
  reader: Reader;
  supabase: Awaited<ReturnType<typeof getReader>>["supabase"];
}

/** Returns true if the reader is logged in and not an anonymous guest. */
export function isFullReader(reader: Reader | null): reader is Reader {
  return Boolean(reader && !reader.isGuest);
}

/** Server component guard: sends guests to the Community page, which tells them how to get an account. */
export async function requireFullReader(redirectTo = "/community"): Promise<FullReaderGuard> {
  const { supabase, reader } = await requireReader();
  if (!reader || reader.isGuest) {
    redirect(redirectTo);
  }
  return { supabase, reader };
}

/** Route handler guard: returns 403 Forbidden Response if reader is a guest or not signed in. */
export async function guardApi(): Promise<{ supabase: FullReaderGuard["supabase"]; reader: Reader } | Response> {
  const { supabase, reader } = await getReader();
  if (!reader || reader.isGuest) {
    return Response.json({ error: "guest_blocked", message: "Community features require a full Readora account." }, { status: 403 });
  }
  return { supabase, reader };
}
