import { supabaseEnv } from "./env";

/** Whether Google sign-in is switched on in Supabase, so its button never leads nowhere. */
export async function googleIsOn(): Promise<boolean> {
  const { url, key } = supabaseEnv();
  try {
    const response = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key }, next: { revalidate: 300 }, signal: AbortSignal.timeout(3000) });
    return response.ok && ((await response.json()) as { external?: { google?: boolean } }).external?.google === true;
  } catch {
    return false;
  }
}
