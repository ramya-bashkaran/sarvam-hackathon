import type { EmailOtpType } from "@supabase/supabase-js";
import type { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

const TYPES: EmailOtpType[] = ["email", "magiclink", "signup", "email_change"];

/** Finishes an email link, for both of Supabase's link styles. Always lands on a fixed page. */
export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  const code = query.get("code");
  const tokenHash = query.get("token_hash");
  const type = query.get("type") as EmailOtpType | null;
  const supabase = await createClient();

  let ok = false;
  if (code) ok = !(await supabase.auth.exchangeCodeForSession(code)).error;
  else if (tokenHash && type && TYPES.includes(type)) ok = !(await supabase.auth.verifyOtp({ token_hash: tokenHash, type })).error;

  // A guest who saved their email needs a new token that no longer says "guest".
  if (ok) await supabase.auth.refreshSession();
  // A relative address keeps the reader on the host they opened, where their cookies are.
  return new Response(null, { status: 303, headers: { Location: ok ? "/home" : "/?link=expired" } });
}
