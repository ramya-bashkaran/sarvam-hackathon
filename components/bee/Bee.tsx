"use client";
import type { CSSProperties } from "react";
import { THEMES, type ThemeKey } from "@/lib/themes";
import { useBeePlay } from "./useBeePlay";

export type BeeAction = "idle" | "flutter" | "dance" | "spin" | "surprise" | "sleep" | "hearts" | "sing" | "fly" | "hide";

interface Props {
  outfit?: ThemeKey;
  /** An unlocked community costume, e.g. "wizard", "scholar", "detective", "crown", "cape". */
  costume?: string | null;
  size?: number;
  label?: boolean;
  /** Off for small bees that appear many times on one page. */
  animated?: boolean;
  action?: BeeAction;
  /** Now and then the bee plays by itself. */
  wander?: boolean;
}

/** One BookieBee, dressed for the book and community achievements. Decorative unless `label` is set. */
export function Bee({ outfit = "general", costume, size = 96, label = false, animated = true, action: given = "idle", wander = false }: Props) {
  const { played, said, show, play } = useBeePlay(wander);
  const free = given === "idle";
  const action = free ? played : given;
  const a11y = label ? { role: "img", "aria-label": THEMES[outfit].bee } : { "aria-hidden": true };
  const style = { "--bee-size": `${size}px`, width: `${size}px`, height: `${size}px` } as CSSProperties;

  return (
    <span
      className={`bee bee-root action-${action}${animated ? " is-animated" : ""}`}
      style={style}
      onClick={free ? play : undefined}
      onPointerEnter={free ? (event) => { if (event.pointerType === "mouse") play(); } : undefined}
      {...a11y}
    >
      {size >= 64 && <span className="bee-say" data-show={show || undefined} aria-hidden="true">{said}</span>}
      <span className="bee-actor">
        {action === "sleep" && (
          <span className="bee-sleep-zzzs">
            <span className="zzz z1">z</span>
            <span className="zzz z2">z</span>
            <span className="zzz z3">Z</span>
          </span>
        )}
        {action === "sing" && (
          <span className="bee-notes">
            <span className="note n1">♪</span>
            <span className="note n2">♫</span>
            <span className="note n3">♪</span>
          </span>
        )}
        {action === "hearts" && (
          <span className="bee-hearts-particles">
            <span className="heart h1">♥</span>
            <span className="heart h2">♥</span>
            <span className="heart h3">♥</span>
          </span>
        )}
        {outfit === "horror" && (
          <svg viewBox="0 0 120 120" className="bee-horror-cape" aria-hidden="true">
            <path d="M36 62 Q14 92 22 112 L36 104 L48 114 L60 105 L72 114 L84 104 L98 112 Q106 92 84 62Z" fill="#3a1016" />
          </svg>
        )}
        <span className="bee-wings-wrap">
          <span className="bee-wing left" />
          <span className="bee-wing right" />
        </span>
        <span className="bee-antennae-wrap">
          <span className="bee-antenna left"><span className="bee-antenna-tip" /></span>
          <span className="bee-antenna right"><span className="bee-antenna-tip" /></span>
        </span>
        <span className="bee-body-wrap">
          <span className="bee-stinger" />
          <span className="bee-abdomen">
            <span className="bee-stripes">
              <span className="bee-stripe s1" />
              <span className="bee-stripe s2" />
            </span>
          </span>
          <span className="bee-head">
            <span className="bee-eyes">
              <span className="bee-eye left">
                <span className="bee-pupil" />
                <span className="bee-glint" />
              </span>
              <span className="bee-eye right">
                <span className="bee-pupil" />
                <span className="bee-glint" />
              </span>
            </span>
            <span className="bee-cheeks">
              <span className="bee-cheek left" />
              <span className="bee-cheek right" />
            </span>
            <span className="bee-mouth" />
          </span>
        </span>
        <span className="bee-feet-wrap">
          <span className="bee-foot left" />
          <span className="bee-foot right" />
        </span>
        <svg viewBox="0 0 120 120" className="bee-costume" aria-hidden="true">
          {costume ? <CostumeOverlay costume={costume} /> : <Outfit outfit={outfit} />}
        </svg>
      </span>
    </span>
  );
}

function CostumeOverlay({ costume }: { costume: string }) {
  const ink = { stroke: "#24323a", strokeWidth: 2.5, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };
  switch (costume) {
    case "wizard":
      return (
        <g {...ink}>
          <path d="M30 32 Q60 21 90 32 Q60 39 30 32Z" fill="#2d1b69" />
          <path d="M42 28 L60 -3 Q68 12 78 28 Q60 33 42 28Z" fill="#43288f" />
          <path d="M58 8 l2 4 4.5.5-3.3 3.1.8 4.4-4-2.1-4 2.1.8-4.4-3.3-3.1 4.5-.5Z" fill="#ffd75e" stroke="none" />
          <circle cx="48" cy="22" r="1.5" fill="#5ff0e0" stroke="none" />
          <circle cx="70" cy="18" r="1.5" fill="#ff7eb6" stroke="none" />
        </g>
      );
    case "scholar":
      return (
        <g {...ink}>
          <path d="M32 24 L60 14 L88 24 L60 32 Z" fill="#1b2234" />
          <path d="M44 28 V36 Q60 42 76 36 V28" fill="#2b344d" />
          <path d="M60 14 L84 28 V44" fill="none" stroke="#f2a900" strokeWidth="2" />
          <circle cx="84" cy="45" r="2.5" fill="#f2a900" stroke="none" />
        </g>
      );
    case "detective":
      return (
        <g {...ink}>
          <path d="M28 31 Q60 18 92 31 Q60 38 28 31Z" fill="#5c4028" />
          <path d="M38 28 Q40 8 60 8 Q80 8 82 28 Q60 33 38 28Z" fill="#785535" />
          <path d="M48 8 Q60 2 72 8" fill="none" stroke="#3d2817" strokeWidth="3" />
          <circle cx="94" cy="84" r="10" fill="#e6f4ff" fillOpacity="0.8" />
          <path d="M101 91 l8 9" strokeWidth="4" />
        </g>
      );
    case "crown":
      return (
        <g {...ink}>
          <path d="M38 28 L40 10 L50 20 L60 6 L70 20 L80 10 L82 28 Q60 32 38 28Z" fill="#ffc837" />
          <path d="M38 28 Q60 32 82 28" stroke="#d49410" strokeWidth="3" fill="none" />
          <circle cx="40" cy="9" r="2" fill="#ff4b72" stroke="none" />
          <circle cx="60" cy="5" r="2.5" fill="#38d39f" stroke="none" />
          <circle cx="80" cy="9" r="2" fill="#3a86ff" stroke="none" />
        </g>
      );
    case "cape":
      return (
        <g {...ink}>
          <path d="M34 60 Q12 88 18 112 L34 104 L48 114 L60 105 L72 114 L86 104 L102 112 Q108 88 86 60Z" fill="#1b2a6b" />
          <circle cx="38" cy="85" r="1.5" fill="#ffd75e" stroke="none" />
          <circle cx="82" cy="85" r="1.5" fill="#ffd75e" stroke="none" />
          <circle cx="60" cy="96" r="2" fill="#5ff0e0" stroke="none" />
          <path d="M44 64 Q60 72 76 64" stroke="#ffd75e" strokeWidth="2.5" fill="none" />
        </g>
      );
    default:
      return <Outfit outfit="general" />;
  }
}

function Outfit({ outfit }: { outfit: ThemeKey }) {
  const ink = { stroke: "#24323a", strokeWidth: 2.5, strokeLinejoin: "round" as const, strokeLinecap: "round" as const };
  switch (outfit) {
    case "scifi":
      return (
        <g {...ink}>
          <rect x="37" y="39" width="46" height="15" rx="7.5" fill="#1b2a6b" />
          <path d="M43 47 H70" stroke="#5ff0e0" strokeWidth="4" />
          <circle cx="77" cy="47" r="1.5" fill="#ff5c8a" stroke="none" />
          <circle cx="60" cy="90" r="6" fill="#5ff0e0" />
        </g>
      );
    case "fantasy":
      return (
        <g {...ink}>
          <path d="M33 31 Q60 20 87 31 Q60 38 33 31Z" fill="#3b2f7f" />
          <path d="M43 27 L64 -1 Q69 12 77 27 Q60 32 43 27Z" fill="#5140a8" />
          <path d="M62 13 l1.8 3.8 4.2.5-3.1 2.9.8 4.1-3.7-2-3.7 2 .8-4.1-3.1-2.9 4.2-.5Z" fill="#ffd75e" stroke="none" />
        </g>
      );
    case "romance":
      return (
        <g {...ink} fill="#ff6f91" fillOpacity="0.85">
          <path d="M50 54 C38 46 42 38 50 43 C58 38 62 46 50 54Z" />
          <path d="M70 54 C58 46 62 38 70 43 C78 38 82 46 70 54Z" />
        </g>
      );
    case "horror":
      return (
        <g {...ink}>
          <path d="M40 66 L60 74 L80 66 L74 80 L60 74 L46 80Z" fill="#8c1420" />
          <path d="M55 59 l2 5 2-4.4 M62 59.5 l2 4.5 2-5" fill="#fff" strokeWidth="1.5" />
        </g>
      );
    case "children":
      return (
        <g {...ink}>
          <path d="M45 26 L60 -1 L75 26 Q60 31 45 26Z" fill="#37b6e6" />
          <path d="M51 16 L69 16 M48 22 L72 22" stroke="#ffe66b" strokeWidth="3" />
          <circle cx="60" cy="2" r="4" fill="#ff5c7a" />
        </g>
      );
    case "study":
      return (
        <g {...ink} fill="none">
          <circle cx="51" cy="47" r="8" fill="#fff" fillOpacity="0.35" />
          <circle cx="69" cy="47" r="8" fill="#fff" fillOpacity="0.35" />
          <path d="M59 47 h2" />
          <path d="M47 70 Q46 88 57 90 M73 70 Q74 84 66 90" stroke="#00667a" strokeWidth="3" />
          <circle cx="61.5" cy="92" r="5" fill="#d6e6ea" />
        </g>
      );
    case "mystery":
      return (
        <g {...ink}>
          <path d="M31 32 Q60 20 89 32 Q60 39 31 32Z" fill="#6b4a2b" />
          <path d="M41 29 Q42 9 60 9 Q78 9 79 29 Q60 34 41 29Z" fill="#8a6239" />
          <path d="M41 26 Q60 31 79 26" stroke="#2d1d10" strokeWidth="4" fill="none" />
          <circle cx="92" cy="86" r="9" fill="#dff1ff" fillOpacity="0.8" />
          <path d="M98 93 l8 9" strokeWidth="4" />
        </g>
      );
    case "history":
      return (
        <g {...ink}>
          <path d="M82 100 Q90 72 108 62 Q108 84 88 94Z" fill="#fbf8f0" />
          <path d="M82 102 Q92 82 104 68" fill="none" />
          <path d="M42 70 Q60 80 78 70 L76 77 Q60 86 44 77Z" fill="#fbf8f0" />
        </g>
      );
    default:
      return (
        <g {...ink}>
          <path d="M40 82 L60 87 L80 82 V101 L60 106 L40 101Z" fill="#2f7f74" />
          <path d="M60 87 V106" />
          <path d="M45 88 l10 2.5 M45 93 l10 2.5 M65 90.5 l10-2.5 M65 95.5 l10-2.5" stroke="#fff" strokeWidth="1.5" />
        </g>
      );
  }
}
