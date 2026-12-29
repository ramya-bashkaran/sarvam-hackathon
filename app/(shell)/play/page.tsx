import type { Metadata } from "next";
import Link from "next/link";
import type { CSSProperties } from "react";
import { Bee } from "@/components/bee/Bee";
import { Glyph } from "@/components/Glyph";
import { GAME_DISPLAY } from "@/components/games/gameDisplay";
import { WordSource } from "@/components/games/WordSource";
import { wordChapters } from "@/lib/games/source";
import { ABOUT, GAMES, type GameKind } from "@/lib/games/types";
import { getLibrary } from "@/lib/library";
import { Arcade } from "@/components/play/Arcade";
import { getPlayStatus } from "@/lib/play/status";
import { LIVES_FROM_GAMES, MAX_LIVES } from "@/lib/play/types";
import { requireReader } from "@/lib/supabase/server";
import styles from "@/components/games/Hub.module.css";

export const metadata: Metadata = { title: "Life Rescue Arcade · Readora" };

export default async function PlayPage({ searchParams }: { searchParams: Promise<{ book?: string; chapter?: string }> }) {
  const { supabase } = await requireReader();
  const [{ book, chapter }, library, status] = await Promise.all([searchParams, getLibrary(supabase), getPlayStatus()]);
  const { item, at, chapters } = await wordChapters(supabase, library, { book, chapter });
  const heartsFull = status.lives >= MAX_LIVES;

  return (
    <Arcade>
      <section className={styles.hero} aria-label="Arcade overview">
        <div className={styles.heroText}>
          <h1>Let&apos;s rescue your hearts! <Glyph name="heart" size={28} filled /></h1>
          <p>
            {heartsFull
              ? "Your hearts are full, but you can still play to practise and earn XP."
              : "Play a quick brain game, collect honey, and restore your lives with BookieBee."}
          </p>
        </div>
        <div className={styles.beeWrap}>
          <Bee outfit="general" size={84} action="flutter" />
        </div>
      </section>

      {item && at && (
        <WordSource
          path="/play"
          books={library.map((i) => ({ id: i.book_id, title: i.books.title }))}
          book={item.book_id}
          chapters={chapters}
          chapter={at.position}
        />
      )}

      <div className={styles.sectionHeader}>
        <h2><Glyph name="heart" size={22} filled /> Life Rescue Arcade</h2>
        <small>{status.livesWon} / {LIVES_FROM_GAMES} bonus lives earned today</small>
      </div>

      <ul className={styles.grid}>
        {GAMES.map((kind: GameKind, i: number) => {
          const { name, how, words } = ABOUT[kind];
          const display = GAME_DISPLAY[kind];
          const needsWords = words && (!item || !at);

          const href = words && item && at ? `/play/${kind}?book=${item.book_id}&chapter=${at.position}` : `/play/${kind}`;

          return (
            <li
              key={kind}
              className={`${styles.card} ${needsWords ? styles.disabled : ""}`}
              style={{ "--delay": i } as CSSProperties}
            >
              <div
                className={styles.iconTile}
                style={{ background: display.tileBg, color: display.tileColor }}
                aria-hidden="true"
              >
                {display.icon}
              </div>
              <h3 className={styles.cardTitle}>{name}</h3>
              <p className={styles.cardDesc}>{how}</p>

              <div className={styles.rewardRow}>
                <span className={styles.rewardHeart} aria-hidden="true">♥</span>
                <span>{heartsFull ? "+10 XP (hearts full)" : display.reward}</span>
              </div>

              {needsWords ? (
                <>
                  <button type="button" className={styles.disabledBtn} disabled aria-disabled="true">
                    Play now →
                  </button>
                  <p className={styles.disabledReason}>
                    <Link href="/library" className="link">
                      Add a book and read to play
                    </Link>
                  </p>
                </>
              ) : (
                <Link className={styles.playBtn} href={href} aria-label={`Play ${name}`}>
                  Play now →
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </Arcade>
  );
}
