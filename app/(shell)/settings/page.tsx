import type { Metadata } from "next";
import { AccountSettings } from "@/components/account/AccountSettings";
import { DeviceSettings } from "@/components/account/DeviceSettings";
import { LanguageSetting } from "@/components/account/LanguageSetting";
import { SettingsPanels } from "@/components/account/SettingsPanels";
import { SoundSettings } from "@/components/account/SoundSettings";
import { ICONS, SettingsSection } from "@/components/account/SettingsSection";
import { WhatsAppLink } from "@/components/account/WhatsAppLink";
import { LovedVoice } from "@/components/loved/LovedVoice";
import { Bee } from "@/components/bee/Bee";
import { requireReader } from "@/lib/supabase/server";
import type { Profile } from "@/lib/types";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage({ searchParams }: PageProps<"/settings">) {
  const { reset } = await searchParams;
  const { supabase, reader } = await requireReader();
  const [{ data, error }, voice, { data: whatsapp, error: whatsappError }] = await Promise.all([
    supabase.from("profiles").select("language").eq("id", reader.id).maybeSingle<Pick<Profile, "language">>(),
    supabase.from("reader_voices").select("name").maybeSingle<{ name: string }>(),
    supabase.from("whatsapp_links").select("phone").eq("user_id", reader.id).maybeSingle<{ phone: string }>(),
  ]);
  if (error) throw new Error(`Could not load the settings: ${error.message}`);
  if (voice.error) throw new Error(`Could not load the voice: ${voice.error.message}`);
  // An extra, so a problem here never hides the rest of the page.
  if (whatsappError) console.error("Could not load the WhatsApp link", whatsappError.message);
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
          id: "voice", label: "A voice you love", icon: ICONS.voice,
          content: <SettingsSection id="voice" icon={ICONS.voice} title="A voice you love" subtitle="Hear your books in the voice of someone close to you."><LovedVoice voice={voice.data} isGuest={reader.isGuest} language={language} /></SettingsSection>,
        },
        {
          id: "whatsapp", label: "WhatsApp", icon: ICONS.whatsapp,
          content: (
            <SettingsSection id="whatsapp" icon={ICONS.whatsapp} title="BookieBee on WhatsApp" subtitle="Chat with BookieBee from your phone.">
              <WhatsAppLink
                linkedPhone={whatsapp ? `${whatsapp.phone.slice(0, 3)} •••• ${whatsapp.phone.slice(-4)}` : ""}
                botNumber={whatsappError ? "" : (process.env.TWILIO_WHATSAPP_NUMBER?.replace(/^whatsapp:/i, "").trim() ?? "")}
                testerJoin={process.env.TWILIO_SANDBOX_JOIN?.trim() ?? ""}
              />
            </SettingsSection>
          ),
        },
        {
          id: "account", label: "Account", icon: ICONS.account,
          content: <SettingsSection id="account" icon={ICONS.account} title="Account settings" subtitle="Your password, and signing out."><AccountSettings email={reader.email} isGuest={reader.isGuest} viaLink={reset === "1" && !reader.isGuest} /></SettingsSection>,
        },
      ]} />
    </div>
  );
}
