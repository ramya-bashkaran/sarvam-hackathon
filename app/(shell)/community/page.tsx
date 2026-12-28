import type { Metadata } from "next";
import Link from "next/link";
import { Bee } from "@/components/bee/Bee";
import { GroupBrowser } from "@/components/groups/GroupBrowser";
import type { Group } from "@/lib/groups/types";
import { requireReader } from "@/lib/supabase/server";
import styles from "./community.module.css";

export const metadata: Metadata = { title: "Community" };

export default async function CommunityPage() {
  const { supabase, reader } = await requireReader();
  const { data, error } = await supabase.rpc("groups_list");
  if (error) throw new Error(`Could not load the groups: ${error.message}`);
  const { mine, open } = data as { mine: Group[]; open: Group[] };

  return (
    <div className={styles.page}>
      <header>
        <h1 className={styles.title}>Your Reading Circle</h1>
        <p className={styles.subtitle}>Great stories are even better when shared. Find your people and read together. Each chapter&apos;s discussion opens when you reach it, so nobody spoils the story.</p>
      </header>

      {!reader.isGuest && <Link className={`button ${styles.create}`} href="/community/new">+ Create group</Link>}

      <GroupBrowser mine={mine} open={open} />

      <section className={styles.tip}>
        <Bee size={64} animated={false} />
        <div>
          <h2>Reading is even sweeter together</h2>
          <p>Invite a friend, share your favourite book and make new reading memories.</p>
        </div>
      </section>
    </div>
  );
}
