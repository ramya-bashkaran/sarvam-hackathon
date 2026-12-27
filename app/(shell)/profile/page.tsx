import type { Metadata } from "next";
import Link from "next/link";
import { DeleteAccount } from "@/components/account/DeleteAccount";
import { KeepLibrary } from "@/components/account/KeepLibrary";
import { NewPassword } from "@/components/account/NewPassword";
import { ProfileForm } from "@/components/account/ProfileForm";
import { SignOut } from "@/components/account/SignOut";
import { WhatsAppLink } from "@/components/account/WhatsAppLink";
import { AvatarBuilder } from "@/components/avatar/AvatarBuilder";
import { googleIsOn } from "@/lib/supabase/google";
import { requireReader } from "@/lib/supabase/server";
import type { Profile } from "@/lib/types";

export const metadata: Metadata = { title: "Profile" };

export default async function ProfilePage({ searchParams }: PageProps<"/profile">) {
  const { link } = await searchParams;
  const { supabase, reader } = await requireReader();
  const { data, error } = await supabase.from("profiles").select("*").eq("id", reader.id).maybeSingle<Profile>();
  if (error) throw new Error(`Could not load the profile: ${error.message}`);
  const profile: Profile = data ?? { id: reader.id, display_name: "Reader", level: "beginner", language: "en", daily_minutes: 10, favourite_genres: [], avatar: null, can_be_followed: false };
  const { data: whatsapp, error: whatsappError } = await supabase.from("whatsapp_links").select("phone").eq("user_id", reader.id).maybeSingle<{ phone: string }>();
  if (whatsappError) throw new Error(`Could not load the WhatsApp link: ${whatsappError.message}`);

  return (
    <>
      <div className="row spread"><h1>Profile</h1><Link className="button quiet" href="/insights">Your reading</Link></div>
      <div className="columns">
        <section className="avatar-section">
          <AvatarBuilder readerId={reader.id} saved={profile.avatar} />
        </section>
        <section className="card">
          <h2>About you</h2>
          <ProfileForm profile={profile} />
        </section>
        <section className="card stack" id="whatsapp">
          <h2>BookieBee on WhatsApp</h2>
          {reader.isGuest ? (
            <p>Add an email and password in <a href="#account">your account</a> to link WhatsApp.</p>
          ) : (
            <WhatsAppLink
              linkedPhone={whatsapp ? `${whatsapp.phone.slice(0, 3)} •••• ${whatsapp.phone.slice(-4)}` : ""}
              botNumber={process.env.TWILIO_WHATSAPP_NUMBER?.replace(/^whatsapp:/i, "") ?? ""}
              sandboxJoin={process.env.TWILIO_SANDBOX_JOIN ?? ""}
            />
          )}
        </section>
        <section className="card stack" id="account">
          <h2>{reader.isGuest ? "Keep your library" : "Your account"}</h2>
          {reader.isGuest ? (
            <>
              <p>You&apos;re reading as a guest, so you can open your library only in this browser. Add an email and password to open it anywhere. Your books stay.</p>
              {link === "taken" && <p className="error" role="alert">That Google account already has its own library. Use a different one, or leave this library and log in.</p>}
              {link === "expired" && <p className="error" role="alert">That didn&apos;t finish. Try again.</p>}
              <KeepLibrary google={await googleIsOn()} />
            </>
          ) : (
            <>
              <p>Signed in as <strong>{reader.email}</strong>.</p>
              <NewPassword />
            </>
          )}
          <div className="row">
            <SignOut isGuest={reader.isGuest} />
            {!reader.isGuest && <DeleteAccount />}
          </div>
        </section>
      </div>
    </>
  );
}
