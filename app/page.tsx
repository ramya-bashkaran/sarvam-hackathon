import { Welcome } from "@/components/account/Welcome";
import { Bee } from "@/components/bee/Bee";

export default async function WelcomePage({ searchParams }: PageProps<"/">) {
  const { link } = await searchParams;
  return (
    <main className="welcome">
      <div className="welcome-bees" aria-hidden="true">
        <Bee outfit="scifi" size={84} />
        <Bee size={168} />
        <Bee outfit="mystery" size={84} />
      </div>
      <h1>Readora</h1>
      <p className="lede">Bring a book. Read it in a setting made for its story, talk it over with BookieBee, and keep what you learn.</p>
      {link === "expired" && (
        <p className="notice" role="alert">That email link has expired or was opened in a different browser. Ask for a new one below.</p>
      )}
      <Welcome />
    </main>
  );
}
