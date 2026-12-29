import type { Metadata } from "next";
import { TutorHub } from "@/components/tutor/TutorHub";
import { getLibrary } from "@/lib/library";
import { requireReader } from "@/lib/supabase/server";
import { listSessions } from "@/lib/tutor/session";
import type { TutorLanguage, TutorLevel } from "@/lib/tutor/types";
import { asLanguage } from "@/lib/languages";

export const metadata: Metadata = {
  title: "Professor Bee | AI Tutor",
  description: "Learn anything by talking it through, powered by Sarvam AI.",
};

export default async function TutorPage() {
  const { supabase, reader } = await requireReader();

  const [library, sessions, { data: profile }] = await Promise.all([
    getLibrary(supabase).catch(() => []),
    listSessions(supabase, reader.id).catch(() => []),
    supabase
      .from("profiles")
      .select("level, language")
      .eq("id", reader.id)
      .maybeSingle<{ level: TutorLevel | null; language: TutorLanguage | null }>(),
  ]);

  const initialLevel: TutorLevel =
    profile?.level === "advanced" || profile?.level === "intermediate" || profile?.level === "beginner"
      ? profile.level
      : "beginner";

  const initialLanguage: TutorLanguage =
    asLanguage(profile?.language);

  return (
    <TutorHub
      initialSessions={sessions}
      library={library}
      initialLevel={initialLevel}
      initialLanguage={initialLanguage}
    />
  );
}
