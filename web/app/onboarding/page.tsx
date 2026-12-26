"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import AvatarBuilder from "@/components/AvatarBuilder";
import { DEFAULT_TRAITS } from "@/components/AvatarSvg";
import ChoiceGroup from "@/components/ChoiceGroup";
import { useRequireMe } from "@/hooks/useMe";
import {
  ApiError,
  getOptions,
  postOnboarding,
  type Me,
  type Options,
  type Theme,
  type Traits,
} from "@/lib/api";
import { applyTheme } from "@/lib/theme";

const STEPS = ["About you", "Favourite genres", "Languages", "Reading goal", "Theme", "Avatar"];
const THEMES: { id: Theme; label: string }[] = [
  { id: "system", label: "Match my device" },
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
];
const USERNAME = /^[A-Za-z0-9_]{3,24}$/;

function OnboardingForm({ me, options }: { me: Me; options: Options }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [username, setUsername] = useState(me.profile.username ?? "");
  const [bio, setBio] = useState(me.profile.bio);
  const [genres, setGenres] = useState<string[]>(me.preferences.genres);
  const [languages, setLanguages] = useState<string[]>(me.preferences.languages);
  const [goalUnit, setGoalUnit] = useState(me.preferences.reading_goal_unit ?? "minutes_per_day");
  const [goalAmount, setGoalAmount] = useState(String(me.preferences.reading_goal_amount ?? 20));
  const [theme, setTheme] = useState<Theme>(me.preferences.theme);
  const [traits, setTraits] = useState<Traits>(me.avatar?.traits ?? DEFAULT_TRAITS);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const usernameId = useId();
  const bioId = useId();
  const unitId = useId();
  const amountId = useId();

  // Move focus to the step heading so screen reader and keyboard users land on the new step.
  useEffect(() => {
    headingRef.current?.focus();
  }, [step]);

  function problem(forStep: number): string {
    switch (forStep) {
      case 0:
        return USERNAME.test(username)
          ? ""
          : "Choose a username of 3 to 24 letters, numbers or underscores.";
      case 1:
        return genres.length > 0 ? "" : "Pick at least one genre.";
      case 2:
        return languages.length > 0 ? "" : "Pick at least one language.";
      case 3: {
        const amount = Number(goalAmount);
        return Number.isInteger(amount) && amount >= 1 && amount <= 10000
          ? ""
          : "Enter a whole number from 1 to 10000.";
      }
      default:
        return "";
    }
  }

  function next() {
    const found = problem(step);
    setError(found);
    if (!found) setStep(step + 1);
  }

  async function finish(event: FormEvent) {
    event.preventDefault();
    for (let i = 0; i < 4; i += 1) {
      const found = problem(i);
      if (found) {
        setError(found);
        setStep(i);
        return;
      }
    }
    setBusy(true);
    setError("");
    try {
      await postOnboarding({
        username,
        bio: bio.trim(),
        genres,
        languages,
        reading_goal_unit: goalUnit,
        reading_goal_amount: Number(goalAmount),
        theme,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        avatar: traits,
      });
      router.replace("/");
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Something went wrong. Try again.";
      setError(message);
      if (err instanceof ApiError && err.status === 409) setStep(0);
      setBusy(false);
    }
  }

  const last = step === STEPS.length - 1;

  return (
    <form onSubmit={finish} className="onboarding">
      <p className="step-count">
        Step {step + 1} of {STEPS.length}
      </p>
      <h1 ref={headingRef} tabIndex={-1}>
        {STEPS[step]}
      </h1>

      {step === 0 ? (
        <>
          <div className="field">
            <label htmlFor={usernameId}>Username</label>
            <input
              id={usernameId}
              autoComplete="username"
              maxLength={24}
              value={username}
              onChange={(event) => setUsername(event.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor={bioId}>Short bio (optional)</label>
            <textarea
              id={bioId}
              rows={3}
              maxLength={280}
              value={bio}
              onChange={(event) => setBio(event.target.value)}
            />
          </div>
        </>
      ) : null}

      {step === 1 ? (
        <ChoiceGroup
          legend="Which genres do you enjoy?"
          name="genres"
          type="checkbox"
          options={options.genres}
          selected={genres}
          onChange={setGenres}
          hint="Choose as many as you like."
        />
      ) : null}

      {step === 2 ? (
        <ChoiceGroup
          legend="Which languages do you read in?"
          name="languages"
          type="checkbox"
          compact
          options={options.languages}
          selected={languages}
          onChange={setLanguages}
          hint="The first one you pick is your main language."
        />
      ) : null}

      {step === 3 ? (
        <>
          <div className="field">
            <label htmlFor={amountId}>How much would you like to read?</label>
            <input
              id={amountId}
              type="number"
              inputMode="numeric"
              min={1}
              max={10000}
              value={goalAmount}
              onChange={(event) => setGoalAmount(event.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor={unitId}>Measured in</label>
            <select
              id={unitId}
              value={goalUnit}
              onChange={(event) => setGoalUnit(event.target.value)}
            >
              {options.reading_goal_units.map((unit) => (
                <option key={unit.id} value={unit.id}>
                  {unit.label}
                </option>
              ))}
            </select>
          </div>
        </>
      ) : null}

      {step === 4 ? (
        <ChoiceGroup
          legend="Choose a theme"
          name="theme"
          type="radio"
          options={THEMES}
          selected={[theme]}
          onChange={([value]) => {
            setTheme(value as Theme);
            applyTheme(value as Theme);
          }}
        />
      ) : null}

      {step === 5 ? <AvatarBuilder value={traits} onChange={setTraits} /> : null}

      {error ? (
        <p role="alert" className="error">
          {error}
        </p>
      ) : null}

      <div className="actions">
        {step > 0 ? (
          <button
            type="button"
            className="button secondary"
            onClick={() => {
              setError("");
              setStep(step - 1);
            }}
          >
            Back
          </button>
        ) : null}
        {last ? (
          <button type="submit" className="button" disabled={busy}>
            {busy ? "Saving..." : "Finish"}
          </button>
        ) : (
          <button type="button" className="button" onClick={next}>
            Next
          </button>
        )}
      </div>
    </form>
  );
}

export default function OnboardingPage() {
  const router = useRouter();
  const { me, status } = useRequireMe("any");
  const [options, setOptions] = useState<Options | null>(null);
  const [optionsFailed, setOptionsFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getOptions()
      .then((data) => {
        if (!cancelled) setOptions(data);
      })
      .catch(() => {
        if (!cancelled) setOptionsFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const completed = me?.profile.onboarding_completed ?? false;
  useEffect(() => {
    if (completed) router.replace("/");
  }, [completed, router]);

  return (
    <main id="main" className="page narrow">
      {status === "error" || optionsFailed ? (
        <p role="alert" className="error">
          This page could not be loaded. Reload to try again.
        </p>
      ) : me && options && !completed ? (
        <OnboardingForm me={me} options={options} />
      ) : (
        <p role="status">Loading...</p>
      )}
    </main>
  );
}
