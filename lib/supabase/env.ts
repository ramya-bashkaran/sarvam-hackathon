/** Read by name so Next.js can place the values in the browser bundle. */
export function supabaseEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error("Supabase is not set up. Copy .env.example to .env.local and fill in both Supabase values.");
  }
  return { url, key };
}
