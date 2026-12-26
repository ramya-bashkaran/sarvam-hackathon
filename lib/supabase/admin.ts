import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { supabaseEnv } from "./env";

/**
 * The service role, for the few functions that change lives, XP and quiz answer keys. A reader must never
 * be able to call these, so they have no grant for readers. Use it only after checking who is asking, and
 * always pass that reader's id. Never import this from a component.
 */
export function createAdmin(): SupabaseClient {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("Lives and XP aren't set up. Add SUPABASE_SERVICE_ROLE_KEY to .env.local.");
  return createClient(supabaseEnv().url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
