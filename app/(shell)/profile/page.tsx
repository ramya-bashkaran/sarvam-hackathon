import type { Metadata } from "next";
import Link from "next/link";
import { EmailForm } from "@/components/account/EmailForm";
import { ProfileForm } from "@/components/account/ProfileForm";
import { SignOut } from "@/components/account/SignOut";
import { AvatarBuilder } from "@/components/avatar/AvatarBuilder";
import { requireReader } from "@/lib/supabase/server";
import type { Profile } from "@/lib/types";

export const metadata: Metadata = { title: "Profile" };

export default async function ProfilePage() {
  const { supabase, reader } = await requireReader();
  const { data, error } = await supabase.from("profiles").select("*").eq("id", reader.id).maybeSingle<Profile>();
  if (error) throw new Error(`Could not load the profile: ${error.message}`);
  const profile: Profile = data ?? { id: reader.id, display_name: "Reader", level: "beginner", language: "en", daily_minutes: 10, favourite_genres: [], avatar: null, can_be_followed: false };

  return (
    <>
      <div className="row spread"><h1>Profile</h1><Link className="button quiet" href="/insights">Your reading</Link></div>
      <div className="columns">
        <section className="card stack">
          <h2>Your avatar</h2>
          <AvatarBuilder readerId={reader.id} saved={profile.avatar} />
        </section>
        <section className="card">
          <h2>About you</h2>
          <ProfileForm profile={profile} />
        </section>
        <section className="card stack">
          <h2>{reader.isGuest ? "Keep your library" : "Your account"}</h2>
          {reader.isGuest ? (
            <>
              <p>You&apos;re reading as a guest, so you can open your library only in this browser. Add an email to open it anywhere.</p>
              <EmailForm purpose="keep" />
            </>
          ) : (
            <p>Signed in as <strong>{reader.email}</strong>.</p>
          )}
          <SignOut isGuest={reader.isGuest} />
        </section>
      </div>
    </>
  );
}
