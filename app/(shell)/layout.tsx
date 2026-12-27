import { ClickEffects } from "@/components/shell/ClickEffects";
import { MagicSky } from "@/components/shell/MagicSky";
import { Nav } from "@/components/shell/Nav";
import { SarvamFooter } from "@/components/shell/SarvamFooter";
import { requireReader } from "@/lib/supabase/server";

export default async function ShellLayout({ children }: { children: React.ReactNode }) {
  const { supabase, reader } = await requireReader();
  const { data } = await supabase.from("profiles").select("avatar").eq("id", reader.id).maybeSingle<{ avatar: unknown }>();
  return (
    <div className="shell">
      <MagicSky />
      <ClickEffects />
      <Nav avatar={data?.avatar ?? null} isGuest={reader.isGuest} />
      <main className="page">{children}</main>
      <SarvamFooter />
    </div>
  );
}
