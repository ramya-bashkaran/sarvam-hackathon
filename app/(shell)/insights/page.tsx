import type { Metadata } from "next";
import Link from "next/link";
import { NextRead } from "@/components/insights/NextRead";
import { ReadingTime } from "@/components/insights/ReadingTime";
import { StreakWeeks } from "@/components/insights/StreakWeeks";
import { Week } from "@/components/insights/Week";
import { addDays } from "@/lib/groups/types";
import { getDays, getWeek } from "@/lib/insights/load";
import { recommend } from "@/lib/insights/recommend";
import { ENOUGH, fill, longestStreak, monday, strengths, type Tally } from "@/lib/insights/report";
import { getLibrary, getReadyBooks } from "@/lib/library";
import { NEW_DAY, type PlayStatus } from "@/lib/play/types";
import { today } from "@/lib/recall/types";
import { requireReader } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Your reading" };

interface AnsweredQuiz { quiz_answers: { question: number; correct: boolean }[]; quiz_sets: { questions: { type: string }[]; books: { title: string } | null } | null }

export default async function InsightsPage() {
  const { supabase, reader } = await requireReader();
  const [days, library, profile, play, quizzes] = await Promise.all([
    getDays(supabase, reader.id),
    getLibrary(supabase),
    supabase.from("profiles").select("daily_minutes, favourite_genres, level, language").eq("id", reader.id).maybeSingle(),
    supabase.rpc("play_status"),
    supabase.from("quizzes").select("quiz_answers(question, correct), quiz_sets(questions, books(title))").eq("user_id", reader.id).order("created_at", { ascending: false }).limit(50),
  ]);
  if (quizzes.error) throw new Error(`Could not load the quizzes: ${quizzes.error.message}`);
  const [week, ready] = await Promise.all([getWeek(supabase, reader.id, days), getReadyBooks(supabase, library)]);
  const now = today();
  const goal = profile.data?.daily_minutes ?? 10;
  const status = (play.data as PlayStatus | null) ?? NEW_DAY;
  const next = recommend(library, ready, { favourite_genres: profile.data?.favourite_genres ?? [], level: profile.data?.level ?? "beginner", language: profile.data?.language ?? "en" });
  const { kinds, books } = strengths((quizzes.data as unknown as AnsweredQuiz[]).flatMap((q) => q.quiz_answers.map((a) => ({
    correct: a.correct, type: q.quiz_sets?.questions[a.question]?.type ?? "", book: q.quiz_sets?.books?.title ?? "A book you removed",
  }))));
  const finished = library.filter((i) => i.shelf === "finished").length;
  const started = library.filter((i) => i.shelf === "reading" && i.last_opened_at).length;

  return (
    <>
      <h1>Your reading</h1>
      <section className="card stack"><h2>This week</h2><Week week={week} /></section>
      <div className="columns">
        <section className="card stack"><h2>Reading time</h2><ReadingTime days={fill(days, addDays(now, -13), now)} goal={goal} /></section>
        <section className="card stack"><h2>Your streak</h2><StreakWeeks days={fill(days, addDays(monday(now), -28), now)} streak={status.streak} longest={Math.max(longestStreak(days), status.streak)} /></section>
        <section className="card stack">
          <h2>Quiz strengths</h2>
          {kinds.length + books.length === 0
            ? <p>Answer {ENOUGH} questions of one kind to see what you&apos;re good at. <Link href="/library">Pick a chapter</Link> and take its quiz.</p>
            : <>
                {kinds.length > 0 && <Strengths title="By question" tallies={kinds} />}
                {books.length > 0 && <Strengths title="By book" tallies={books} />}
              </>}
        </section>
        <section className="card stack">
          <h2>Your books</h2>
          <dl className="figures">
            <div><dt>Reading</dt><dd>{started}</dd></div>
            <div><dt>Finished</dt><dd>{finished}</dd></div>
            <div><dt>In your library</dt><dd>{library.length}</dd></div>
          </dl>
          <Link href="/library/cards">See the ideas you kept</Link>
        </section>
      </div>
      {next && <NextRead next={next} />}
      <p className="muted small">Only you can see this page.</p>
    </>
  );
}

function Strengths({ title, tallies }: { title: string; tallies: Tally[] }) {
  return (
    <div className="strengths-group">
      <h3>{title}</h3>
      <ul className="strengths">
        {tallies.map((t) => (
          <li key={t.label}>
            <span className="row spread"><span>{t.label}</span><strong>{t.right} of {t.asked}</strong></span>
            <progress max={t.asked} value={t.right} aria-label={`${t.label}: ${t.right} of ${t.asked} right`} />
          </li>
        ))}
      </ul>
    </div>
  );
}
