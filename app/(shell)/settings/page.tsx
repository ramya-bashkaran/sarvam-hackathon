import type { Metadata } from "next";
import { DeviceSettings } from "@/components/account/DeviceSettings";
import { LanguageSetting } from "@/components/account/LanguageSetting";
import { SettingsPanels } from "@/components/account/SettingsPanels";
import { ICONS, SettingsSection } from "@/components/account/SettingsSection";
import { Bee } from "@/components/bee/Bee";
import { requireReader } from "@/lib/supabase/server";
import type { Profile } from "@/lib/types";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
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
      <SettingsPanels panels={[
        {
          id: "display", label: "Display", icon: ICONS.display,
          content: <SettingsSection id="display" icon={ICONS.display} title="Display" subtitle="Customize how Readora looks."><DeviceSettings /></SettingsSection>,
        },
        {
          id: "language", label: "Language", icon: ICONS.language,
          content: <SettingsSection id="language" icon={ICONS.language} title="Language" subtitle="Choose how BookieBee speaks to you."><LanguageSetting readerId={reader.id} language={language} /></SettingsSection>,
        },
      ]} />
    </div>
  );
}
