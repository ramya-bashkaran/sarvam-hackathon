import type { EmailOtpType } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { DRIVE_COOKIE, DRIVE_COOKIE_PATH, DRIVE_PAGE, NEXT_COOKIE, nameFrom, safeNext, type DriveNotice } from "@/lib/account";
import { createClient } from "@/lib/supabase/server";

const TYPES: EmailOtpType[] = ["email", "magiclink", "signup", "email_change"];

/** Finishes Google sign-in and email links, for both of Supabase's link styles. Only ever lands on our own pages. */
export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  const code = query.get("code");
  const tokenHash = query.get("token_hash");
  const type = query.get("type") as EmailOtpType | null;
  const supabase = await createClient();

  const next = safeNext(request.cookies.get(NEXT_COOKIE)?.value);
  const forDrive = next.startsWith(DRIVE_PAGE);
  const before = forDrive ? await signedInAs(supabase) : null;

  let ok = false;
  let drivePass: string | null | undefined;
  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    ok = !error;
    drivePass = data.session?.provider_token;
    // Connecting Drive must never swap a reader's library for another one.
    if (ok && before && data.user?.id !== before.id) {
      await supabase.auth.signOut({ scope: "local" });
      await supabase.auth.setSession(before.session);
      return goTo(driveNotice("other"));
    }
  }
  else if (tokenHash && type && TYPES.includes(type)) ok = !(await supabase.auth.verifyOtp({ token_hash: tokenHash, type })).error;

  // A guest who now has an account needs a new token that no longer says "guest".
  const user = ok ? (await supabase.auth.refreshSession()).data.user : null;
  const display_name = nameFrom(user?.user_metadata);
  // Only for a reader with no profile yet, so a name they chose is never changed.
  if (user && display_name) await supabase.from("profiles").upsert({ id: user.id, display_name }, { onConflict: "id", ignoreDuplicates: true });

  // Refreshing the session above drops this pass, so the Library page gets it separately.
  if (ok && forDrive && drivePass) {
    (await cookies()).set(DRIVE_COOKIE, drivePass, { path: DRIVE_COOKIE_PATH, maxAge: 3000, sameSite: "strict", secure: request.nextUrl.protocol === "https:" });
  }
  return goTo(ok ? next : await failedAt(query, supabase, forDrive));
}

async function goTo(page: string) {
  (await cookies()).delete(NEXT_COOKIE);
  // A relative address keeps the reader on the host they opened, where their cookies are.
  return new Response(null, { status: 303, headers: { Location: page } });
}

type Supabase = Awaited<ReturnType<typeof createClient>>;
const driveNotice = (notice: DriveNotice) => DRIVE_PAGE + notice;

async function signedInAs(supabase: Supabase) {
  const id = (await supabase.auth.getClaims()).data?.claims.sub;
  const { data: { session } } = await supabase.auth.getSession();
  return id && session ? { id, session: { access_token: session.access_token, refresh_token: session.refresh_token } } : null;
}

/** Back to where the reader started, with a reason. A guest adding Google started in Profile, or in the Drive window. */
async function failedAt(query: URLSearchParams, supabase: Supabase, forDrive: boolean) {
  const signedIn = Boolean((await supabase.auth.getClaims()).data?.claims);
  const taken = query.get("error_code") === "identity_already_exists";
  const left = query.get("error") === "access_denied" && !query.get("error_code")?.startsWith("otp") ? "cancelled" : "expired";
  if (signedIn && forDrive) return driveNotice(taken ? "taken" : left);
  if (signedIn) return `/profile?link=${taken ? "taken" : "expired"}#account`;
  return `/?link=${left}`;
}
