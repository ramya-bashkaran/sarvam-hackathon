import type { Metadata } from "next";
import Link from "next/link";
import { KeepLibrary } from "@/components/account/KeepLibrary";
import { ProfileHero } from "@/components/account/ProfileHero";
import { googleIsOn } from "@/lib/supabase/google";
import { requireReader } from "@/lib/supabase/server";
import type { Profile } from "@/lib/types";

export const metadata: Metadata = { title: "Profile" };

export default async function ProfilePage({ searchParams }: PageProps<"/profile">) {
  const { link } = await searchParams;
  const { supabase, reader } = await requireReader();
  const [{ data, error }, google] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", reader.id).maybeSingle<Profile>(),
    reader.isGuest && googleIsOn(),
  ]);
  if (error) throw new Error(`Could not load the profile: ${error.message}`);
  const profile: Profile = data ?? { id: reader.id, display_name: "Reader", level: "beginner", language: "en", daily_minutes: 10, favourite_genres: [], avatar: null, can_be_followed: false, bio: "" };

  return (
    <>
      <div className="row spread"><h1>Profile</h1><Link className="button quiet" href="/insights">Your reading</Link></div>
      <div className="columns">
        <ProfileHero profile={profile} />
        {reader.isGuest && (
          <section className="card stack" id="account">
            <h2>Keep your library</h2>
            <p>You&apos;re reading as a guest, so you can open your library only in this browser. Add an email and password to open it anywhere. Your books stay.</p>
            {link === "taken" && <p className="error" role="alert">That Google account already has its own library. Use a different one, or leave this library and log in.</p>}
            {link === "expired" && <p className="error" role="alert">That didn&apos;t finish. Try again.</p>}
            <KeepLibrary google={google} />
          </section>
        )}
      </div>
    </>
  );
}
