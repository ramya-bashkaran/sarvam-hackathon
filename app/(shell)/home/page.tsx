import type { CSSProperties, ReactNode } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Avatar } from "@/components/avatar/Avatar";
import { Bee } from "@/components/bee/Bee";
import { BookCover } from "@/components/library/BookCover";
import { ReadyBooks } from "@/components/library/ReadyBooks";
import { CardTile } from "@/components/cards/CardTile";
import { CARD_COLUMNS, type Card } from "@/lib/cards/types";
import { Lives } from "@/components/play/Lives";
import { NextRead } from "@/components/insights/NextRead";
import { ReadingTime } from "@/components/insights/ReadingTime";
import { Strengths } from "@/components/insights/Strengths";
import { StreakWeeks } from "@/components/insights/StreakWeeks";
import { Week } from "@/components/insights/Week";
import { addDays } from "@/lib/groups/types";
import { getDays, getStrengths, getWeek } from "@/lib/insights/load";
import { recommend } from "@/lib/insights/recommend";
import { ENOUGH, fill, longestStreak, monday } from "@/lib/insights/report";
import { getLibrary, getReadyBooks, notIn } from "@/lib/library";
import { today } from "@/lib/recall/types";
import { NEW_DAY, type PlayStatus } from "@/lib/play/types";
import { requireReader } from "@/lib/supabase/server";
import { themeStyle } from "@/lib/themes";
import styles from "./home.module.css";

export const metadata: Metadata = { title: "Home" };

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
/** Staggers the entrance of each block. */
const step = (i: number) => ({ "--i": i }) as CSSProperties;

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

const Clock = () => <Icon><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></Icon>;
const Spark = () => <Icon><path d="M12 3l2.4 5.6L20 11l-5.6 2.4L12 19l-2.4-5.6L4 11l5.6-2.4z" /></Icon>;
const Bulb = () => <Icon><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3Z" /></Icon>;
const Check = () => <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;
const Flame = () => <Icon><path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2 1-3.2 2-4.2.2 1.4.8 2.2 1.6 2.6C10.2 8.6 10.6 5.6 12 3Z" /></Icon>;
const Cards = () => <Icon><rect x="4" y="6" width="13" height="14" rx="2" /><path d="M8 3h11a1 1 0 0 1 1 1v12" /></Icon>;
const Game = () => <Icon><rect x="2.5" y="7" width="19" height="10.5" rx="4" /><path d="M7.5 10.5v3.5M5.8 12.2h3.4M15.5 11h.01M18 13h.01" /></Icon>;
const Book = () => <Icon><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z" /><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20" /></Icon>;

export default async function HomePage() {
  const { supabase, reader } = await requireReader();
  // One trip to the database: nothing here waits for anything else.
  const loadingDays = getDays(supabase, reader.id);
  const [library, { data: profile }, { data: newest }, { data: play }, { count: due }, days, books, week, quiz] = await Promise.all([
    getLibrary(supabase),
    supabase.from("profiles").select("display_name, avatar, daily_minutes, favourite_genres, level, language").eq("id", reader.id).maybeSingle(),
    supabase.from("cards").select(CARD_COLUMNS).eq("user_id", reader.id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.rpc("play_status"),
    supabase.from("reviews").select("id", { count: "exact", head: true }).lte("due", today()),
    loadingDays,
    getReadyBooks(supabase),
    getWeek(supabase, reader.id, loadingDays),
    getStrengths(supabase, reader.id),
  ]);
  const ready = notIn(library, books);
  const card = newest as unknown as Card | null;
  const status = (play as PlayStatus | null) ?? NEW_DAY;
  const goal = profile?.daily_minutes ?? 10;
  const minutesToday = Math.floor(status.secondsToday / 60);
  const current = library.find((item) => item.shelf === "reading");
  const resume = [...(current ? [current] : []), ...library.filter((item) => item !== current && item.shelf !== "finished")].slice(0, 3);
  // A suggestion helps between books, and near the end of one.
  const suggestion = library.length > 0 && (!current || current.percent >= 80)
    ? recommend(library, ready, { favourite_genres: profile?.favourite_genres ?? [], level: profile?.level ?? "beginner", language: profile?.language ?? "en" }) : null;
  const theme = current ? (current.theme_override ?? current.books.genre) : "general";
  const now = today();
  const thisWeek = fill(days, monday(now), addDays(monday(now), 6));
  const last14 = fill(days, addDays(now, -13), now);
  const change = week.before > 0 ? Math.round(((week.minutes - week.before) / week.before) * 100) : null;
  const name = profile?.display_name ?? "reader";
  const hasBooks = library.length > 0;
  const finished = library.filter((item) => item.shelf === "finished").length;
  const reading = library.filter((item) => item.shelf === "reading" && item.last_opened_at).length;
  const more = ready.slice(0, 3);

  return (
    <div className={styles.home}>
      <header className={`${styles.topbar} ${styles.rise}`}>
        {profile?.avatar && <Link href="/profile" aria-label="Your profile"><Avatar traits={profile.avatar} size={56} /></Link>}
        <div className={styles.greeting}>
          <p className={styles.appName}>Readora</p>
          <h1>Hello, {name}</h1>
          <p>Your little reading world is waiting for you.</p>
        </div>
      </header>

      <section className={styles.hero}>
        <div className={`${styles.heroMain} ${styles.rise}`} style={{ ...step(1), ...(current ? themeStyle(theme) : {}) }} data-theme={current ? theme : undefined}>
          <div className={styles.heroBody}>
            <span className={styles.tag}>Your daily adventure</span>
            <h2>{current ? current.books.title : hasBooks ? "Pick something to read" : "Your first book goes here"}</h2>
            <p>{current ? `${current.percent}% read. Ready for the next page?` : hasBooks ? "Open any book in your library to pick up where you left off." : "Pick a free classic below, or add your own PDF, EPUB, TXT or DOCX file."}</p>
            {hasBooks && (
              <div className={styles.goal}>
                <span>{minutesToday} of {goal} minutes read today</span>
                <progress max={goal} value={Math.min(minutesToday, goal)} aria-label="Today's reading goal" />
              </div>
            )}
            <Link className="button" href={current ? `/read/${current.book_id}` : "/library"}>
              {current ? "Continue reading" : hasBooks ? "Open library" : "Add your own book"}
            </Link>
          </div>
          <div className={`${styles.heroArt} ${styles.float}`}><Bee outfit={theme} size={120} wander /></div>
        </div>

        <aside className={`${styles.side} ${styles.rise}`} style={step(2)} aria-label="Your streak">
          <div className={styles.streak}>
            <div>
              <p className={styles.eyebrow}>Reading streak</p>
              <p className={styles.streakNumber}>{status.streak} {status.streak === 1 ? "day" : "days"}</p>
              <p className={styles.streakNote}>{status.activeToday ? "You read today. Nice one." : "Read a little today to keep it going."}</p>
            </div>
            <span className={styles.medal}><Flame /></span>
          </div>
          <div>
            <p className={styles.weekTitle}>This week</p>
            <ol className={styles.week}>
              {thisWeek.map((d, i) => (
                <li key={d.day} className={styles.day} data-done={d.active || undefined} data-today={d.day === now || undefined} aria-label={`${WEEKDAYS[i]}: ${d.active ? "read" : d.day > now ? "to come" : "not read"}`}>
                  <span className={styles.dayMark}>{d.active && <Check />}</span>
                  <span aria-hidden="true">{WEEKDAYS[i]}</span>
                </li>
              ))}
            </ol>
          </div>
        </aside>
      </section>

      {!hasBooks && <ReadyBooks books={ready} />}

      <section aria-labelledby="insights-title">
        <div className={styles.sectionHead}>
          <h2 id="insights-title">Your insights</h2>
          <Link href="/insights">View details</Link>
        </div>
        <ul className={styles.stats} style={{ marginTop: "0.9rem" }}>
          <li className={`${styles.stat} ${styles.rise}`} style={step(3)}>
            <span className={styles.statIcon}><Book /></span>
            <h3>{finished}</h3>
            <p>{finished === 1 ? "Book finished" : "Books finished"}</p>
            {reading > 0 && <span className={styles.statNote}>{reading} reading now</span>}
          </li>
          <li className={`${styles.stat} ${styles.rise}`} style={step(4)}>
            <span className={styles.statIcon}><Clock /></span>
            <h3>{week.minutes} min</h3>
            <p>Reading time this week</p>
            {change !== null && <span className={styles.statNote}>{change >= 0 ? "+" : ""}{change}% vs last week</span>}
          </li>
          <li className={`${styles.stat} ${styles.rise}`} style={step(5)}>
            <span className={styles.statIcon}><Bulb /></span>
            <h3>{quiz.asked > 0 ? `${Math.round((quiz.right / quiz.asked) * 100)}%` : "None yet"}</h3>
            <p>Memory score</p>
            <span className={styles.statNote}>{quiz.asked > 0 ? `${quiz.right} of ${quiz.asked} quiz answers right` : "Take a chapter quiz to see it"}</span>
          </li>
          <li className={`${styles.stat} ${styles.rise}`} style={step(6)}>
            <span className={styles.statIcon}><Spark /></span>
            <h3>{status.xp.toLocaleString("en-IN")}</h3>
            <p>Readora points</p>
            {status.xpToday > 0 && <span className={styles.statNote}>+{status.xpToday} today</span>}
          </li>
        </ul>
      </section>

      {hasBooks && (
        <>
          <section className={styles.grid}>
            <div className={`${styles.panel} ${styles.rise}`} style={step(7)}>
              <div className={styles.sectionHead}>
                <h2>Pick up where you left off</h2>
                <Link href="/library">Library</Link>
              </div>
              {resume.length > 0 ? (
                <ul className={styles.books}>
                  {resume.map((item) => (
                    <li key={item.book_id}>
                      <div className={styles.book}>
                        <Link className={styles.cover} href={`/read/${item.book_id}`} aria-label={`Open ${item.books.title}`}>
                          <BookCover book={item.books} theme={item.theme_override ?? item.books.genre} />
                        </Link>
                        <div className={styles.bookInfo}>
                          <h3>{item.books.title}</h3>
                          <p>{item.books.author}</p>
                          <progress max={100} value={item.percent} aria-label={`${item.percent}% read`} />
                          <p>{item.percent}% read</p>
                          <Link className="button quiet" href={`/read/${item.book_id}`}>Continue</Link>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">You have finished everything on your shelf. Open your library for something new.</p>
              )}
            </div>
            <div className={`${styles.panel} ${styles.rise}`} style={step(8)}>
              <div className={styles.sectionHead}>
                <h2>Reading activity</h2>
                <Link href="/insights">See your week</Link>
              </div>
              <ReadingTime days={last14} goal={goal} />
            </div>
          </section>

          <section className={`${styles.beeCard} ${styles.rise}`} style={step(9)} aria-label="BookieBee">
            <div className={styles.float}><Bee size={72} /></div>
            <div className={styles.beeText}>
              <h2>{due ? `${due} ${due === 1 ? "card is" : "cards are"} ready to practise` : "Time for a quick game?"}</h2>
              <p>{due ? "A few minutes now helps the words stay." : "Play a short game and win back lives."}</p>
              <p className={styles.lives}><Lives left={status.lives} size={16} /> lives left today</p>
            </div>
            <Link className="button" href={due ? "/practise" : "/play"}>{due ? "Practise now" : "Play a game"}</Link>
          </section>

          <section className={styles.grid}>
            <div className={`${styles.panel} ${styles.rise}`} style={step(10)}>
              <div className={styles.sectionHead}>
                <h2>This week</h2>
                <Link href="/insights">Full report</Link>
              </div>
              <div className="stack"><Week week={week} /></div>
            </div>
            <div className={`${styles.panel} ${styles.rise}`} style={step(11)}>
              <div className={styles.sectionHead}>
                <h2>Quiz strengths</h2>
                <Link href="/library">Take a quiz</Link>
              </div>
              {quiz.kinds.length + quiz.books.length === 0
                ? <p className="muted">Answer {ENOUGH} questions of one kind to see what you&apos;re good at.</p>
                : <div className="stack">
                    {quiz.kinds.length > 0 && <Strengths title="By question" tallies={quiz.kinds} />}
                    {quiz.books.length > 0 && <Strengths title="By book" tallies={quiz.books} />}
                  </div>}
            </div>
          </section>

          <section className={styles.grid}>
            <div className={`${styles.panel} ${styles.rise}`} style={step(12)}>
              <div className={styles.sectionHead}>
                <h2>Your streak</h2>
                <Link href="/insights">Your reading</Link>
              </div>
              <StreakWeeks days={fill(days, addDays(monday(now), -28), now)} streak={status.streak} longest={Math.max(longestStreak(days), status.streak)} />
            </div>
            <div className={`${styles.panel} ${styles.rise}`} style={step(13)}>
              <div className={styles.sectionHead}>
                <h2>Your books</h2>
                <Link href="/library/cards">Ideas you kept</Link>
              </div>
              <dl className="figures">
                <div><dt>Reading</dt><dd>{reading}</dd></div>
                <div><dt>Finished</dt><dd>{finished}</dd></div>
                <div><dt>In your library</dt><dd>{library.length}</dd></div>
              </dl>
            </div>
          </section>

          <section aria-labelledby="quick-title">
            <div className={styles.sectionHead}>
              <h2 id="quick-title">Your next adventure</h2>
            </div>
            <ul className={styles.quick} style={{ marginTop: "0.9rem" }}>
              {[
                { href: "/play", label: "Play a game", icon: <Game /> },
                { href: "/practise", label: "Practise cards", icon: <Cards /> },
                { href: "/library/cards", label: "My cards", icon: <Book /> },
              ].map((item, i) => (
                <li key={item.href} className={styles.rise} style={step(10 + i)}>
                  <Link className={styles.quickCard} href={item.href}>
                    <span className={styles.quickIcon}>{item.icon}</span>
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}

      {suggestion && <NextRead next={suggestion} />}
      {hasBooks && <ReadyBooks books={more} title="Books you might love" />}
      {card && (
        <section className="stack">
          <h2>Your newest card</h2>
          <CardTile card={card} />
          <Link href="/library/cards">See all your cards</Link>
        </section>
      )}
      {reader.isGuest && hasBooks && (
        <p className="notice">You can open this library only in this browser. <Link href="/profile#account">Add an account</Link> to keep it.</p>
      )}
    </div>
  );
}
