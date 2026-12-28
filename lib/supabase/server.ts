import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { supabaseEnv } from "./env";

export async function createClient() {
  const store = await cookies();
  const { url, key } = supabaseEnv();
  return createServerClient(url, key, {
    cookies: {
      getAll: () => store.getAll(),
      setAll(all) {
        try {
          all.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          // Server Components can't set cookies. proxy.ts refreshes the session instead.
        }
      },
    },
  });
}

export interface Reader {
  id: string;
  isGuest: boolean;
  email: string;
}

/** The current reader, from a verified token. Null when signed out. A page and its layout share one check. */
export const getReader = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  const reader: Reader | null = claims
    ? { id: claims.sub, isGuest: claims.is_anonymous === true, email: String(claims.email ?? "") }
    : null;
  return { supabase, reader };
});

export async function requireReader() {
  const { supabase, reader } = await getReader();
  if (!reader) redirect("/");
  return { supabase, reader };
}
