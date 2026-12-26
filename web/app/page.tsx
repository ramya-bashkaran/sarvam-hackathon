"use client";

import Link from "next/link";
import ApiStatus from "@/components/ApiStatus";
import AvatarSvg from "@/components/AvatarSvg";
import SimpleNav from "@/components/SimpleNav";
import { useRequireMe } from "@/hooks/useMe";

export default function Home() {
  const { me, status } = useRequireMe("onboarded");

  return (
    <>
      <SimpleNav />
      <main id="main" className="page">
        {status === "error" ? (
          <p role="alert" className="error">
            This page could not be loaded. Reload to try again.
          </p>
        ) : !me ? (
          <p role="status">Loading...</p>
        ) : (
          <>
            <div className="greeting">
              <AvatarSvg
                traits={me.avatar?.traits ?? {}}
                size={96}
                label={`Avatar of ${me.profile.username}`}
              />
              <div>
                <h1>Hello, {me.profile.username}</h1>
                <p className="lead">Read. Understand. Remember. Together.</p>
              </div>
            </div>
            {me.user.is_guest ? (
              <p className="notice">
                You are browsing as a guest.{" "}
                <Link href="/signin">Create an account or sign in</Link> to keep your profile.
              </p>
            ) : null}
            <p>Your library and reading tools are coming soon. For now, you can edit your profile and settings.</p>
            <ApiStatus />
          </>
        )}
      </main>
    </>
  );
}
