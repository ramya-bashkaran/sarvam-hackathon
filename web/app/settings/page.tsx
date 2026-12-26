"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useState, type FormEvent } from "react";
import ChoiceGroup from "@/components/ChoiceGroup";
import SimpleNav from "@/components/SimpleNav";
import { useRequireMe } from "@/hooks/useMe";
import {
  ApiError,
  deleteAccount,
  getOptions,
  patchPreferences,
  type Me,
  type Options,
  type Preferences,
  type Theme,
} from "@/lib/api";

const messageOf = (err: unknown) =>
  err instanceof ApiError ? err.message : "Something went wrong. Try again.";

const THEMES = [
  { id: "system", label: "Match my device" },
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
];
const LAYOUTS = [
  { id: "auto", label: "Automatic" },
  { id: "website", label: "Website" },
  { id: "phone", label: "Phone" },
];
const NOTIFICATIONS = [
  { id: "notify_in_app", label: "Show notifications in Readora" },
  { id: "notify_email", label: "Send me email (off unless you turn it on)" },
  { id: "notify_daily_reminder", label: "Daily reading reminder" },
  { id: "notify_streak_at_risk", label: "Warn me when my streak is at risk" },
  { id: "notify_achievements", label: "Tell me about achievements" },
] as const;

function timeZones(current: string): string[] {
  const zones = Intl.supportedValuesOf("timeZone");
  return zones.includes(current) ? zones : [current, ...zones];
}

function SettingsForm({
  me,
  options,
  onSaved,
}: {
  me: Me;
  options: Options;
  onSaved: (next: Me) => void;
}) {
  const p = me.preferences;
  const [theme, setTheme] = useState<Theme>(p.theme);
  const [layout, setLayout] = useState<Preferences["layout"]>(p.layout);
  const [languages, setLanguages] = useState(p.languages);
  const [genres, setGenres] = useState(p.genres);
  const [goalUnit, setGoalUnit] = useState(p.reading_goal_unit ?? "minutes_per_day");
  const [goalAmount, setGoalAmount] = useState(String(p.reading_goal_amount ?? 20));
  const [timezone, setTimezone] = useState(p.timezone);
  const [reminderTime, setReminderTime] = useState(p.reminder_time);
  const [notifications, setNotifications] = useState<string[]>(
    NOTIFICATIONS.filter((item) => p[item.id]).map((item) => item.id),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const amountId = useId();
  const unitId = useId();
  const zoneId = useId();
  const timeId = useId();

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaved("");
    const amount = Number(goalAmount);
    if (!Number.isInteger(amount) || amount < 1 || amount > 10000) {
      setError("Enter a whole number from 1 to 10000 for your reading goal.");
      return;
    }
    if (languages.length === 0) {
      setError("Pick at least one language.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const flags = Object.fromEntries(
        NOTIFICATIONS.map((item) => [item.id, notifications.includes(item.id)]),
      );
      onSaved(
        await patchPreferences({
          theme,
          layout,
          languages,
          genres,
          timezone,
          reminder_time: reminderTime,
          reading_goal_unit: goalUnit,
          reading_goal_amount: amount,
          ...flags,
        }),
      );
      setSaved("Settings saved.");
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save}>
      <ChoiceGroup
        legend="Theme"
        name="theme"
        type="radio"
        options={THEMES}
        selected={[theme]}
        onChange={([value]) => setTheme(value as Theme)}
      />
      <ChoiceGroup
        legend="Layout"
        name="layout"
        type="radio"
        options={LAYOUTS}
        selected={[layout]}
        onChange={([value]) => setLayout(value as Preferences["layout"])}
      />
      <ChoiceGroup
        legend="Languages"
        name="languages"
        type="checkbox"
        compact
        options={options.languages}
        selected={languages}
        onChange={setLanguages}
        hint="The first one in your list is your main language."
      />
      <ChoiceGroup
        legend="Favourite genres"
        name="genres"
        type="checkbox"
        options={options.genres}
        selected={genres}
        onChange={setGenres}
      />

      <div className="field">
        <label htmlFor={amountId}>Reading goal</label>
        <input
          id={amountId}
          type="number"
          min={1}
          max={10000}
          value={goalAmount}
          onChange={(event) => setGoalAmount(event.target.value)}
        />
      </div>
      <div className="field">
        <label htmlFor={unitId}>Goal measured in</label>
        <select id={unitId} value={goalUnit} onChange={(event) => setGoalUnit(event.target.value)}>
          {options.reading_goal_units.map((unit) => (
            <option key={unit.id} value={unit.id}>
              {unit.label}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor={zoneId}>Time zone</label>
        <select id={zoneId} value={timezone} onChange={(event) => setTimezone(event.target.value)}>
          {timeZones(timezone).map((zone) => (
            <option key={zone} value={zone}>
              {zone}
            </option>
          ))}
        </select>
      </div>

      <ChoiceGroup
        legend="Notifications"
        name="notifications"
        type="checkbox"
        options={NOTIFICATIONS.map(({ id, label }) => ({ id, label }))}
        selected={notifications}
        onChange={setNotifications}
      />
      <div className="field">
        <label htmlFor={timeId}>Reminder time</label>
        <input
          id={timeId}
          type="time"
          required
          value={reminderTime}
          onChange={(event) => setReminderTime(event.target.value)}
        />
      </div>

      {error ? (
        <p role="alert" className="error">
          {error}
        </p>
      ) : null}
      <p role="status" className="hint">
        {saved}
      </p>
      <button type="submit" className="button" disabled={busy}>
        Save settings
      </button>
    </form>
  );
}

function DeleteAccount() {
  const router = useRouter();
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function remove() {
    setBusy(true);
    setError("");
    try {
      await deleteAccount();
      document.documentElement.removeAttribute("data-theme");
      router.replace("/signin");
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  return (
    <div>
      <label className="choice">
        <input type="checkbox" checked={sure} onChange={(event) => setSure(event.target.checked)} />
        <span>I understand that my account and everything in it will be deleted for good.</span>
      </label>
      {error ? (
        <p role="alert" className="error">
          {error}
        </p>
      ) : null}
      <button type="button" className="button danger" disabled={!sure || busy} onClick={remove}>
        Delete my account
      </button>
    </div>
  );
}

export default function SettingsPage() {
  const { me, status, setMe } = useRequireMe("onboarded");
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

  return (
    <>
      <SimpleNav />
      <main id="main" className="page narrow">
        <h1>Settings</h1>
        {status === "error" || optionsFailed ? (
          <p role="alert" className="error">
            This page could not be loaded. Reload to try again.
          </p>
        ) : !me || !options ? (
          <p role="status">Loading...</p>
        ) : (
          <>
            <SettingsForm me={me} options={options} onSaved={setMe} />
            <section aria-labelledby="account-heading">
              <h2 id="account-heading">Account</h2>
              <p>
                {me.user.is_guest
                  ? "You are using Readora as a guest."
                  : `Signed in as ${me.user.email}.`}
              </p>
              <DeleteAccount />
            </section>
          </>
        )}
      </main>
    </>
  );
}
