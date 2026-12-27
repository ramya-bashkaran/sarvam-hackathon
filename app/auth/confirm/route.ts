import type { EmailOtpType } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { NEXT_COOKIE, nameFrom, safeNext } from "@/lib/account";
import { createClient } from "@/lib/supabase/server";

const TYPES: EmailOtpType[] = ["email", "magiclink", "signup", "email_change"];

/** Finishes Google sign-in and email links, for both of Supabase's link styles. Only ever lands on our own pages. */
export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  const code = query.get("code");
  const tokenHash = query.get("token_hash");
  const type = query.get("type") as EmailOtpType | null;
  const supabase = await createClient();

  let ok = false;
  if (code) ok = !(await supabase.auth.exchangeCodeForSession(code)).error;
  else if (tokenHash && type && TYPES.includes(type)) ok = !(await supabase.auth.verifyOtp({ token_hash: tokenHash, type })).error;

  // A guest who now has an account needs a new token that no longer says "guest".
  const user = ok ? (await supabase.auth.refreshSession()).data.user : null;
  const display_name = nameFrom(user?.user_metadata);
  // Only for a reader with no profile yet, so a name they chose is never changed.
  if (user && display_name) await supabase.from("profiles").upsert({ id: user.id, display_name }, { onConflict: "id", ignoreDuplicates: true });

  const next = safeNext(request.cookies.get(NEXT_COOKIE)?.value);
  (await cookies()).delete(NEXT_COOKIE);
  // A relative address keeps the reader on the host they opened, where their cookies are.
  return new Response(null, { status: 303, headers: { Location: ok ? next : await failedAt(query, supabase) } });
}

/** Back to where the reader started, with a reason. A guest adding Google started in Profile. */
async function failedAt(query: URLSearchParams, supabase: Awaited<ReturnType<typeof createClient>>) {
  const signedIn = Boolean((await supabase.auth.getClaims()).data?.claims);
  if (signedIn) return `/profile?link=${query.get("error_code") === "identity_already_exists" ? "taken" : "expired"}#account`;
  return `/?link=${query.get("error") === "access_denied" && !query.get("error_code")?.startsWith("otp") ? "cancelled" : "expired"}`;
}
