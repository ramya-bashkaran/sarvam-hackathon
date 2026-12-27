import type { Metadata } from "next";
import { AccountSettings } from "@/components/account/AccountSettings";
import { DeviceSettings } from "@/components/account/DeviceSettings";
import { LanguageSetting } from "@/components/account/LanguageSetting";
import { SettingsPanels } from "@/components/account/SettingsPanels";
import { SoundSettings } from "@/components/account/SoundSettings";
import { ICONS, SettingsSection } from "@/components/account/SettingsSection";
import { Bee } from "@/components/bee/Bee";
import { requireReader } from "@/lib/supabase/server";
import type { Profile } from "@/lib/types";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage({ searchParams }: PageProps<"/settings">) {
  const { reset } = await searchParams;
  const { supabase, reader } = await requireReader();
  const { data, error } = await supabase.from("profiles").select("language").eq("id", reader.id).maybeSingle<Pick<Profile, "language">>();
  if (error) throw new Error(`Could not load the settings: ${error.message}`);
  const language = data?.language ?? "en";

  return (
    <div className="settings">
      <header className="settings-head">
        <div>
          <p className="eyebrow">Your personal space</p>
          <h1>Settings</h1>
          <p className="muted">Make Readora feel like yours.</p>
        </div>
        <Bee size={56} animated={false} />
      </header>
      <SettingsPanels first={reset === "1" ? "account" : undefined} panels={[
        {
          id: "display", label: "Display", icon: ICONS.display,
          content: <SettingsSection id="display" icon={ICONS.display} title="Display" subtitle="Customize how Readora looks."><DeviceSettings /></SettingsSection>,
        },
        {
          id: "language", label: "Language", icon: ICONS.language,
          content: <SettingsSection id="language" icon={ICONS.language} title="Language" subtitle="Choose how BookieBee speaks to you."><LanguageSetting readerId={reader.id} language={language} /></SettingsSection>,
        },
        {
          id: "sound", label: "Sound", icon: ICONS.sound,
          content: <SettingsSection id="sound" icon={ICONS.sound} title="Sound" subtitle="Turn the click sounds on or off."><SoundSettings /></SettingsSection>,
        },
        {
          id: "account", label: "Account", icon: ICONS.account,
          content: <SettingsSection id="account" icon={ICONS.account} title="Account settings" subtitle="Your password, and signing out."><AccountSettings email={reader.email} isGuest={reader.isGuest} viaLink={reset === "1" && !reader.isGuest} /></SettingsSection>,
        },
      ]} />
    </div>
  );
}
