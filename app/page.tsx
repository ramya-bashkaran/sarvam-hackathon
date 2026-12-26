import { AuthScreen } from "@/components/account/AuthScreen";

export default async function WelcomePage({ searchParams }: PageProps<"/">) {
  const { link } = await searchParams;
  return <AuthScreen linkExpired={link === "expired"} />;
}
