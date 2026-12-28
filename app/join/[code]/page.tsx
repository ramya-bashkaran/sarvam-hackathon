import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthScreen } from "@/components/account/AuthScreen";
import { Bee } from "@/components/bee/Bee";
import { GroupNeedsAccount } from "@/components/groups/GroupNeedsAccount";
import { JoinGroup } from "@/components/groups/JoinGroup";
import { niceDate, type Group } from "@/lib/groups/types";
import { googleIsOn } from "@/lib/supabase/google";
import { getReader } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "You're invited", robots: { index: false } };

export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const { supabase, reader } = await getReader();
  const valid = /^[0-9a-f]{20}$/.test(code);
  if (!reader && valid) {
    return <AuthScreen title="You're invited" text="A friend wants to read a book with you on Readora. Log in or sign up, then join their group." next={`/join/${code}`} guests={false} google={await googleIsOn()} />;
  }
  const { data, error } = valid ? await supabase.rpc("group_by_code", { code }) : { data: null, error: null };
  if (error) throw new Error(`Could not open the invite: ${error.message}`);
  const group = data as Group | null;
  if (!group) {
    return (
      <main className="welcome">
        <Bee size={150} />
        <h1>This invite doesn&apos;t work</h1>
        <p className="lede">The group may have closed. Ask your friend for a new link.</p>
        <Link className="button" href="/">Open Readora</Link>
      </main>
    );
  }
  if (group.isMember) redirect(`/community/${group.id}`);
  const { data: profile } = await supabase.from("profiles").select("display_name, can_be_followed").eq("id", reader!.id).maybeSingle();
  return (
    <main className="welcome">
      <Bee outfit={group.genre} size={150} />
      <h1>{group.name}</h1>
      <p className="lede">{group.members === 1 ? "One reader is" : `${group.members} readers are`} reading <strong>{group.title}</strong> until {niceDate(group.targetDate)}. {group.about}</p>
      {reader!.isGuest ? <GroupNeedsAccount /> : (
        <JoinGroup readerId={reader!.id} groupId={group.id} code={code} shown={{ name: profile?.display_name ?? "", canBeFollowed: profile?.can_be_followed ?? false }} />
      )}
    </main>
  );
}
