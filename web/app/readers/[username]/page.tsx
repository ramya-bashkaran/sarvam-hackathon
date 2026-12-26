"use client";

import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import AvatarSvg from "@/components/AvatarSvg";
import SimpleNav from "@/components/SimpleNav";
import StatsPlaceholder from "@/components/StatsPlaceholder";
import { useRequireMe } from "@/hooks/useMe";
import { getPublicProfile, type PublicProfile } from "@/lib/api";

type View = { kind: "loading" } | { kind: "missing" } | { kind: "ready"; profile: PublicProfile };

// Another reader's public profile. A private or unknown profile looks the same.
export default function ReaderPage() {
  const params = useParams<{ username: string }>();
  const username = params.username;
  const { status } = useRequireMe("onboarded");
  const [view, setView] = useState<View>({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;
    getPublicProfile(username)
      .then((profile) => {
        if (!cancelled) setView({ kind: "ready", profile });
      })
      .catch(() => {
        if (!cancelled) setView({ kind: "missing" });
      });
    return () => {
      cancelled = true;
    };
  }, [username]);

  return (
    <>
      <SimpleNav />
      <main id="main" className="page">
        {status === "error" || view.kind === "missing" ? (
          <>
            <h1>Profile not found</h1>
            <p>This profile does not exist or is private.</p>
          </>
        ) : view.kind === "loading" ? (
          <p role="status">Loading...</p>
        ) : (
          <>
            <div className="greeting">
              <AvatarSvg
                traits={view.profile.avatar.traits}
                size={96}
                label={`Avatar of ${view.profile.username}`}
              />
              <div>
                <h1>{view.profile.username}</h1>
                <p>{view.profile.bio || "No bio yet."}</p>
              </div>
            </div>
            <StatsPlaceholder stats={view.profile.stats} />
          </>
        )}
      </main>
    </>
  );
}
