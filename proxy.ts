import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseEnv } from "@/lib/supabase/env";

/** Keeps the session fresh, and sends signed-out visitors to the welcome page. */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const { url, key } = supabaseEnv();
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(all, headers) {
        all.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        all.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers).forEach(([name, value]) => response.headers.set(name, value));
      },
    },
  });

  // Keep this directly after createServerClient. It refreshes an expired session.
  const { data } = await supabase.auth.getClaims();
  const path = request.nextUrl.pathname;
  const target = data?.claims ? (path === "/" ? "/home" : null) : isPublic(path) ? null : "/";
  if (!target) return response;

  const redirect = NextResponse.redirect(new URL(target, request.url));
  response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
  return redirect;
}

/** API routes answer signed-out callers themselves, with a 401 instead of a redirect. */
function isPublic(path: string) {
  return path === "/" || path.startsWith("/auth/") || path.startsWith("/join/") || path.startsWith("/api/");
}

export const config = {
  matcher: ["/((?!_next/|favicon.ico|icon.svg|.*\\.(?:svg|png|jpg|webp|mjs|txt|webmanifest)$).*)"],
};
