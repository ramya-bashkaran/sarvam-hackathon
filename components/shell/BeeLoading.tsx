import type { CSSProperties, ReactNode } from "react";
import { Bee } from "@/components/bee/Bee";
import styles from "./BeeLoading.module.css";

/** Starts one part of a drawing a little after the one before it. */
const nth = (i: number) => ({ "--i": i }) as CSSProperties;

const hive = (
  <>
    <path className={styles.honey} d="M80 92h40q12 0 12-9t-6-9q8-1 8-9t-9-9q4-2 4-8t-12-7q-3-7-17-7t-17 7q-12 1-12 7t4 8q-9 1-9 9t8 9q-6 0-6 9t12 9Z" />
    <path className={styles.line} d="M75 74h50M74 56h52M83 41h34" />
    <path className={styles.dark} d="M91 92V80a9 9 0 0 1 18 0v12Z" />
  </>
);

/** What BookieBee is busy with, for each place. Everything is drawn in a box 200 wide and 100 tall, standing on the line at 94. */
const SCENES = {
  start: { words: "Getting your books ready…", art: hive },
  home: { words: "Flying home…", art: hive },
  library: {
    words: "Opening your library…",
    art: (
      <>
        {[[38, 15, 44], [55, 12, 36], [69, 18, 50], [89, 13, 40], [104, 17, 46], [123, 12, 34], [137, 20, 42]].map(([x, width, height], i) => (
          <rect key={x} className={`${i % 3 === 0 ? styles.accent : i % 3 === 1 ? styles.honey : styles.paper} ${styles.drop}`} style={nth(i)} x={x} y={90 - height} width={width} height={height} rx="2.5" />
        ))}
        <path className={styles.line} d="M26 92h148" />
      </>
    ),
  },
  cards: {
    words: "Finding your cards…",
    art: [-1, 0, 1].map((side) => (
      <g key={side} className={styles.fan} style={{ "--side": side } as CSSProperties}>
        <rect className={side === 0 ? styles.honey : styles.paper} x="80" y="38" width="40" height="54" rx="5" />
        <path className={styles.line} d="M88 52h24M88 62h24M88 72h14" />
      </g>
    )),
  },
  community: { words: "Finding your groups…", art: <path className={styles.line} d="M52 92h96" />, friends: true },
  leaderboard: {
    words: "Counting the honey…",
    art: (
      <>
        <clipPath id="bee-trophy"><path d="M76 38h48v14q0 22-24 24-24-2-24-24Z" /></clipPath>
        <path className={styles.paper} d="M76 38h48v14q0 22-24 24-24-2-24-24Z" />
        <g clipPath="url(#bee-trophy)"><path className={`${styles.pour} ${styles.fill}`} d="M60 46q10-5 20 0t20 0 20 0 20 0v40H60Z" /></g>
        <path className={styles.line} d="M76 38h48v14q0 22-24 24-24-2-24-24ZM76 43H62q0 18 17 19M124 43h14q0 18-17 19M100 76v8M82 92h36M88 92q0-8 12-8t12 8" />
      </>
    ),
  },
  practise: {
    words: "Getting your practice ready…",
    art: (
      <>
        <rect className={styles.paper} x="68" y="44" width="64" height="46" rx="6" transform="rotate(-6 100 67)" />
        <g className={styles.flip}><rect className={styles.honey} x="68" y="44" width="64" height="46" rx="6" /><path className={styles.line} d="m88 67 8 8 16-17" /></g>
      </>
    ),
  },
  games: {
    words: "Setting up the games…",
    art: (
      <>
        <path className={styles.accent} d="M72 42h56q22 0 28 28 4 22-10 22-8 0-16-14H70Q62 92 54 92q-14 0-10-22 6-28 28-28Z" />
        <path className={styles.pad} d="M75 53v18M66 62h18" />
        {[[126, 52], [136, 62], [126, 72], [116, 62]].map(([x, y], i) => <circle key={i} className={styles.light} style={nth(i)} cx={x} cy={y} r="4.5" />)}
      </>
    ),
  },
  insights: {
    words: "Adding up your reading…",
    art: (
      <>
        {[22, 34, 27, 46, 38].map((height, i) => <rect key={i} className={`${i === 3 ? styles.accent : styles.honey} ${styles.grow}`} style={nth(i)} x={52 + i * 20} y={91 - height} width="14" height={height} rx="2.5" />)}
        <path className={styles.line} d="M42 92h116" />
      </>
    ),
  },
  profile: {
    words: "Finding your profile…",
    art: (
      <>
        <circle className={styles.paper} cx="100" cy="64" r="28" />
        <path className={styles.honey} d="M100 64a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM80 83q3-15 20-15t20 15q-20 16-40 0Z" />
        <circle className={styles.ring} cx="100" cy="64" r="28" pathLength="100" />
      </>
    ),
  },
  settings: {
    words: "Opening settings…",
    art: (
      <g className={styles.turn}>
        {[0, 45, 90, 135].map((angle) => <rect key={angle} className={styles.honey} x="93" y="37" width="14" height="56" rx="4" transform={`rotate(${angle} 100 65)`} />)}
        <circle className={styles.honey} cx="100" cy="65" r="20" />
        <circle className={styles.paper} cx="100" cy="65" r="8" />
      </g>
    ),
  },
  book: {
    words: "Opening your book…",
    art: (
      <>
        <path className={styles.accent} d="M44 48h112v44H44Z" />
        <path className={styles.paper} d="M100 50q-22-10-50-5v42q28-5 50 5 22-10 50-5V45q-28-5-50 5Z" />
        <path className={styles.line} d="M60 56q15-1 30 4M60 66q15-1 30 4M110 60q15-5 30-4M110 70q15-5 30-4" />
        {[0, 1].map((i) => <path key={i} className={`${styles.paper} ${styles.page}`} style={nth(i)} d="M100 50q22-10 50-5v42q-28-5-50 5Z" />)}
        <path className={styles.line} d="M100 50v42" />
      </>
    ),
  },
  tutor: {
    words: "Professor Bee is preparing your classroom…",
    art: (
      <>
        <rect className={styles.accent} x="50" y="32" width="100" height="56" rx="4" />
        <rect className={styles.paper} x="54" y="36" width="92" height="48" rx="2" />
        <path className={styles.line} d="M62 48h40M62 58h76M62 68h60M46 92l14-60M154 92l-14-60M40 92h120" />
      </>
    ),
  },
} satisfies Record<string, { words: string; art: ReactNode; friends?: boolean }>;

export type Scene = keyof typeof SCENES;

/** The loading screen. It fills the page and leaves the menu alone, or covers the whole screen when there is no menu. */
export function BeeLoading({ scene, whole = false }: { scene: Scene; whole?: boolean }) {
  const { words, art } = SCENES[scene];
  return (
    <div className={styles.loading} data-bee-loading={scene} data-whole={whole || undefined} role="status">
      <div className={styles.stage} aria-hidden="true">
        <span className={styles.bee}><Bee size={84} /></span>
        <svg viewBox="0 0 200 100" className={styles.art}>{art}</svg>
        {"friends" in SCENES[scene] && [0, 1].map((i) => <span key={i} className={styles.friend} style={nth(i)}><Bee size={52} /></span>)}
      </div>
      <p>{words}</p>
    </div>
  );
}
