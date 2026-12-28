import { AuthScreen } from "@/components/account/AuthScreen";
import { googleIsOn } from "@/lib/supabase/google";

const NOTICES: Record<string, string> = {
  expired: "That link has expired or was opened in a different browser. Log in, or ask for a new one.",
  cancelled: "You left Google before finishing. Try again, or use your email.",
};

export default async function WelcomePage({ searchParams }: PageProps<"/">) {
  const { link } = await searchParams;
  return (
    <AuthScreen
      title="Every book opens a new little world." text="Bring a book. Read it in a setting made for its story, talk it over with BookieBee, and keep what you learn."
      next="/home" google={await googleIsOn()} sample notice={typeof link === "string" ? NOTICES[link] : undefined}
    />
  );
}
