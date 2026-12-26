"use client";

import Link from "next/link";
import { useId, useState, type FormEvent } from "react";
import AvatarBuilder from "@/components/AvatarBuilder";
import AvatarSvg, { DEFAULT_TRAITS } from "@/components/AvatarSvg";
import ChoiceGroup from "@/components/ChoiceGroup";
import SimpleNav from "@/components/SimpleNav";
import StatsPlaceholder from "@/components/StatsPlaceholder";
import { useRequireMe } from "@/hooks/useMe";
import { ApiError, patchProfile, putAvatar, type Me, type Traits, type Visibility } from "@/lib/api";

const USERNAME = /^[A-Za-z0-9_]{3,24}$/;
const messageOf = (err: unknown) =>
  err instanceof ApiError ? err.message : "Something went wrong. Try again.";

function ProfileForm({ me, onSaved }: { me: Me; onSaved: (next: Me) => void }) {
  const [username, setUsername] = useState(me.profile.username ?? "");
  const [bio, setBio] = useState(me.profile.bio);
  const [visibility, setVisibility] = useState<Visibility>(me.profile.visibility);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const usernameId = useId();
  const bioId = useId();

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaved("");
    if (!USERNAME.test(username)) {
      setError("Choose a username of 3 to 24 letters, numbers or underscores.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      onSaved(await patchProfile({ username, bio: bio.trim(), visibility }));
      setSaved("Profile saved.");
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save}>
      <div className="field">
        <label htmlFor={usernameId}>Username</label>
        <input
          id={usernameId}
          maxLength={24}
          value={username}
          onChange={(event) => setUsername(event.target.value)}
        />
      </div>
      <div className="field">
        <label htmlFor={bioId}>Bio</label>
        <textarea
          id={bioId}
          rows={3}
          maxLength={280}
          value={bio}
          onChange={(event) => setBio(event.target.value)}
        />
      </div>
      <ChoiceGroup
        legend="Who can see your profile?"
        name="visibility"
        type="radio"
        options={[
          { id: "private", label: "Only me" },
          { id: "public", label: "Everyone who is signed in" },
        ]}
        selected={[visibility]}
        onChange={([value]) => setVisibility(value as Visibility)}
        hint={
          me.user.is_guest
            ? "Guest profiles stay private. Create an account to make yours public."
            : "Public profiles show your username, bio, avatar and favourite genres."
        }
      />
      {error ? (
        <p role="alert" className="error">
          {error}
        </p>
      ) : null}
      <p role="status" className="hint">
        {saved}
      </p>
      <button type="submit" className="button" disabled={busy}>
        Save profile
      </button>
    </form>
  );
}

function AvatarEditor({ me, onSaved }: { me: Me; onSaved: (next: Me) => void }) {
  const [traits, setTraits] = useState<Traits>(me.avatar?.traits ?? DEFAULT_TRAITS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");

  async function save() {
    setBusy(true);
    setError("");
    setSaved("");
    try {
      onSaved(await putAvatar(traits));
      setSaved("Avatar saved.");
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <AvatarBuilder
        value={traits}
        onChange={(next) => {
          setSaved("");
          setTraits(next);
        }}
      />
      {error ? (
        <p role="alert" className="error">
          {error}
        </p>
      ) : null}
      <p role="status" className="hint">
        {saved}
      </p>
      <button type="button" className="button" onClick={save} disabled={busy}>
        Save avatar
      </button>
    </>
  );
}

export default function ProfilePage() {
  const { me, status, setMe } = useRequireMe("onboarded");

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
                traits={me.avatar?.traits ?? DEFAULT_TRAITS}
                size={96}
                label={`Avatar of ${me.profile.username}`}
              />
              <div>
                <h1>{me.profile.username}</h1>
                <p>{me.profile.bio || "No bio yet."}</p>
                <p className="hint">
                  {me.profile.visibility === "public" ? "Public profile" : "Private profile"}
                  {me.profile.visibility === "public" ? (
                    <>
                      {" · "}
                      <Link href={`/readers/${me.profile.username}`}>See how others see it</Link>
                    </>
                  ) : null}
                </p>
              </div>
            </div>

            <StatsPlaceholder stats={me.stats} />

            <section aria-labelledby="edit-profile">
              <h2 id="edit-profile">Edit profile and privacy</h2>
              <ProfileForm me={me} onSaved={setMe} />
            </section>

            <section aria-labelledby="edit-avatar">
              <h2 id="edit-avatar">Your avatar</h2>
              <AvatarEditor me={me} onSaved={setMe} />
            </section>
          </>
        )}
      </main>
    </>
  );
}
