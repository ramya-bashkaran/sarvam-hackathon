"use client";

import type { CSSProperties, ReactNode } from "react";
import styles from "./ProfessorBee.module.css";

export type ProfessorBeeAction =
  | "idle"
  | "thinking"
  | "searching_web"
  | "explaining"
  | "quizzing"
  | "celebrating"
  | "happy";

export interface ProfessorBeeProps {
  action?: ProfessorBeeAction;
  size?: number;
  animated?: boolean;
  label?: boolean | string;
  bubble?: string | ReactNode;
  showBubble?: boolean;
  className?: string;
  style?: CSSProperties;
  onClick?: () => void;
}

const DEFAULT_BUBBLES: Partial<Record<ProfessorBeeAction, string>> = {
  thinking: "Pondering the concept...",
  searching_web: "Searching live sources...",
  explaining: "Let's break this down!",
  quizzing: "Quick knowledge check!",
  celebrating: "Brilliant answer!",
  happy: "Wonderful progress!",
};

export function ProfessorBee({
  action = "idle",
  size = 120,
  animated = true,
  label = false,
  bubble,
  showBubble,
  className,
  style,
  onClick,
}: ProfessorBeeProps) {
  const activeBubble = bubble ?? (showBubble ? DEFAULT_BUBBLES[action] : undefined);
  const a11yProps =
    label === true
      ? { role: "img", "aria-label": "Professor Bee, AI Tutor" }
      : typeof label === "string"
        ? { role: "img", "aria-label": label }
        : { "aria-hidden": true };

  const rootStyle: CSSProperties = {
    width: `${size}px`,
    height: `${size}px`,
    ...style,
  };

  return (
    <span className={`${styles.wrapper} ${className ?? ""}`.trim()} style={{ width: `${size}px` }}>
      {activeBubble && (
        <span className={styles.bubble} aria-hidden="true">
          {activeBubble}
        </span>
      )}
      <svg
        viewBox="0 0 160 160"
        className={styles.root}
        style={rootStyle}
        data-action={action}
        data-animated={animated ? "true" : "false"}
        onClick={onClick}
        {...a11yProps}
      >
        <defs>
          {/* Cyber Wing Gradient */}
          <linearGradient id="profBeeWingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#67e8f9" stopOpacity="0.85" />
            <stop offset="60%" stopColor="#38bdf8" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#0284c7" stopOpacity="0.2" />
          </linearGradient>

          {/* Hologram Globe Gradient */}
          <radialGradient id="profBeeGlobeGrad" cx="40%" cy="35%" r="65%">
            <stop offset="0%" stopColor="#a5f3fc" stopOpacity="0.9" />
            <stop offset="50%" stopColor="#06b6d4" stopOpacity="0.5" />
            <stop offset="100%" stopColor="#083344" stopOpacity="0.15" />
          </radialGradient>

          {/* Magic Book Glow */}
          <linearGradient id="profBeeBookGlow" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fef08a" />
            <stop offset="50%" stopColor="#fbbf24" />
            <stop offset="100%" stopColor="#f59e0b" />
          </linearGradient>

          {/* Gold Metallic Glow */}
          <linearGradient id="profBeeGoldGrad" x1="20%" y1="0%" x2="80%" y2="100%">
            <stop offset="0%" stopColor="#fde047" />
            <stop offset="40%" stopColor="#eab308" />
            <stop offset="100%" stopColor="#ca8a04" />
          </linearGradient>

          {/* Cyber Armor Dark Stripe */}
          <linearGradient id="profBeeDarkGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#334155" />
            <stop offset="100%" stopColor="#0f172a" />
          </linearGradient>

          {/* Filter for Cyber Glow */}
          <filter id="profBeeGlow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="2.5" result="blur" />
            <feComposite in="SourceGraphic" in2="blur" operator="over" />
          </filter>
        </defs>

        {/* --- BACKGROUND GLOW & CELEBRATION PARTICLES --- */}
        {(action === "celebrating" || action === "happy") && (
          <g className={styles.confetti} filter="url(#profBeeGlow)">
            {/* Stars & bursts */}
            <path d="M22 32 L24 37 L29 38 L25 41 L26 46 L22 43 L18 46 L19 41 L15 38 L20 37 Z" fill="#fbbf24" />
            <path d="M138 28 L140 33 L145 34 L141 37 L142 42 L138 39 L134 42 L135 37 L131 34 L136 33 Z" fill="#38bdf8" />
            <circle cx="28" cy="18" r="3" fill="#f43f5e" />
            <circle cx="132" cy="16" r="3" fill="#34d399" />
            <circle cx="18" cy="62" r="2.5" fill="#a855f7" />
            <circle cx="144" cy="58" r="2.5" fill="#f59e0b" />
          </g>
        )}

        {/* --- THINKING PARTICLES --- */}
        {action === "thinking" && (
          <g className={styles.thoughtParticles} filter="url(#profBeeGlow)">
            <circle cx="120" cy="38" r="3.5" fill="#38bdf8" />
            <circle cx="128" cy="26" r="5" fill="#38bdf8" />
            <path d="M125 18 C122 18 120 20 120 22 C120 23.5 121 24.5 122.5 25 L122.5 27 H125.5 L125.5 25 C127 24.5 128 23.5 128 22 C128 20 126 18 125 18 Z M123 28 H125 V29 H123 Z" fill="#fef08a" />
          </g>
        )}

        {/* --- SEARCHING WEB RADAR WAVES --- */}
        {action === "searching_web" && (
          <g className={styles.searchRays} stroke="#38bdf8" strokeWidth="1.5" fill="none">
            <circle cx="28" cy="74" r="16" strokeDasharray="4 3" opacity="0.8" />
            <circle cx="28" cy="74" r="22" strokeDasharray="2 4" opacity="0.5" />
            <line x1="28" y1="74" x2="48" y2="60" stroke="#67e8f9" strokeWidth="2" strokeLinecap="round" />
          </g>
        )}

        {/* --- EXPLAINING SOUND / CHALK WAVES --- */}
        {action === "explaining" && (
          <g className={styles.soundWaves} stroke="#fef08a" strokeWidth="2" fill="none" strokeLinecap="round">
            <path d="M102 72 Q112 68 112 80" opacity="0.85" />
            <path d="M106 66 Q120 62 120 86" opacity="0.5" />
          </g>
        )}

        {/* --- QUIZZING BADGE --- */}
        {action === "quizzing" && (
          <g className={styles.quizBadge} filter="url(#profBeeGlow)">
            <circle cx="126" cy="30" r="11" fill="#f59e0b" stroke="#fef08a" strokeWidth="1.5" />
            <text x="126" y="35" textAnchor="middle" fill="#1e1e24" fontSize="13" fontWeight="bold" fontFamily="sans-serif">
              ?
            </text>
          </g>
        )}

        {/* --- ROBOTIC WINGS (GLOWING CYBERNETIC) --- */}
        <g className={styles.wingsWrap}>
          {/* Left Wing */}
          <g className={styles.wingLeft}>
            <ellipse cx="50" cy="54" rx="22" ry="14" transform="rotate(-32 50 54)" fill="url(#profBeeWingGrad)" stroke="#67e8f9" strokeWidth="1.5" />
            <path d="M38 60 Q52 52 64 48" stroke="#ffffff" strokeWidth="1" strokeOpacity="0.75" fill="none" />
            <path d="M42 52 Q54 48 58 40" stroke="#a5f3fc" strokeWidth="0.8" strokeOpacity="0.6" fill="none" />
          </g>

          {/* Right Wing */}
          <g className={styles.wingRight}>
            <ellipse cx="110" cy="54" rx="22" ry="14" transform="rotate(32 110 54)" fill="url(#profBeeWingGrad)" stroke="#67e8f9" strokeWidth="1.5" />
            <path d="M122 60 Q108 52 96 48" stroke="#ffffff" strokeWidth="1" strokeOpacity="0.75" fill="none" />
            <path d="M118 52 Q106 48 102 40" stroke="#a5f3fc" strokeWidth="0.8" strokeOpacity="0.6" fill="none" />
          </g>
        </g>

        {/* --- HOLOGRAPHIC GLOBE (LEFT SIDE) --- */}
        <g className={styles.holoGlobe}>
          {/* Outer Orbit Ring */}
          <ellipse
            cx="28"
            cy="74"
            rx="14"
            ry="5"
            transform="rotate(-20 28 74)"
            fill="none"
            stroke="#38bdf8"
            strokeWidth="1.2"
            strokeDasharray="3 2"
            className={styles.globeRing}
          />
          {/* Globe Sphere */}
          <circle cx="28" cy="74" r="10" fill="url(#profBeeGlobeGrad)" stroke="#67e8f9" strokeWidth="1.5" />
          {/* Globe Longitude / Latitude Grids */}
          <ellipse cx="28" cy="74" rx="4.5" ry="9" fill="none" stroke="#e0f2fe" strokeWidth="0.8" strokeOpacity="0.8" />
          <line x1="18.5" y1="74" x2="37.5" y2="74" stroke="#e0f2fe" strokeWidth="0.8" strokeOpacity="0.8" />
          {/* Little Orbiting Node */}
          <circle cx="38" cy="71" r="1.8" fill="#fde047" />
        </g>

        {/* --- MAGICAL TEACHING BOOK (RIGHT SIDE) --- */}
        <g className={styles.magicBook}>
          {/* Book Glow Aura */}
          <ellipse cx="132" cy="82" rx="16" ry="10" fill="#fef08a" opacity="0.18" filter="url(#profBeeGlow)" />
          {/* Book Spine & Cover */}
          <path d="M118 84 Q132 88 146 84 L148 74 Q132 78 116 74 Z" fill="#7c2d12" stroke="#451a03" strokeWidth="1.5" />
          {/* Open Pages */}
          <path d="M117 73 Q132 77 147 73 L147 67 Q132 71 117 67 Z" fill="#fefce8" stroke="#ca8a04" strokeWidth="1.2" />
          <path d="M117 70 Q132 74 147 70 L147 64 Q132 68 117 64 Z" fill="#ffffff" stroke="#eab308" strokeWidth="1.2" />
          {/* Center Bookmark Ribbon */}
          <path d="M132 68 L132 82 L134 80 L136 82 L136 68 Z" fill="#dc2626" />
          {/* Magical Runes / Formulas floating above book */}
          <g className={styles.magicSparkles} fill="#eab308" fontSize="6.5" fontFamily="monospace" fontWeight="bold">
            <text x="122" y="58">∑</text>
            <text x="132" y="52">π</text>
            <text x="140" y="59">✦</text>
          </g>
        </g>

        {/* --- ANTENNAE (CYBER COILS & GLOW TIPS) --- */}
        <g className={styles.antennae}>
          {/* Left Antenna */}
          <path d="M72 44 Q62 26 56 22" fill="none" stroke="#475569" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="56" cy="22" r="4" fill="#00e5ff" className={styles.antennaTip} stroke="#ffffff" strokeWidth="1" />
          {/* Right Antenna */}
          <path d="M88 44 Q98 26 104 22" fill="none" stroke="#475569" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="104" cy="22" r="4" fill="#00e5ff" className={styles.antennaTip} stroke="#ffffff" strokeWidth="1" />
        </g>

        {/* --- BEE BODY & ABDOMEN --- */}
        <g className={styles.body}>
          {/* Cyber Stinger */}
          <path d="M77 114 L80 126 L83 114 Z" fill="#0f172a" stroke="#475569" strokeWidth="1" strokeLinejoin="round" />
          <circle cx="80" cy="122" r="1" fill="#38bdf8" />

          {/* Abdomen Oval */}
          <ellipse cx="80" cy="98" rx="24" ry="20" fill="url(#profBeeGoldGrad)" stroke="#1e293b" strokeWidth="2.5" />

          {/* Abdomen Cyber Metallic Stripes */}
          <path d="M59 93 Q80 101 101 93" fill="none" stroke="url(#profBeeDarkGrad)" strokeWidth="6" strokeLinecap="round" />
          <path d="M62 103 Q80 111 98 103" fill="none" stroke="url(#profBeeDarkGrad)" strokeWidth="5.5" strokeLinecap="round" />

          {/* Tech Circuit Inlay on Abdomen */}
          <circle cx="80" cy="103" r="2" fill="#38bdf8" />
          <line x1="80" y1="105" x2="80" y2="111" stroke="#38bdf8" strokeWidth="1" />
        </g>

        {/* --- BEE HEAD --- */}
        <g className={styles.head}>
          <ellipse cx="80" cy="62" rx="26" ry="22" fill="url(#profBeeGoldGrad)" stroke="#1e293b" strokeWidth="2.5" />

          {/* Rosy Cheeks */}
          <ellipse cx="64" cy="71" rx="4" ry="2.5" fill="#f43f5e" opacity="0.65" />
          <ellipse cx="96" cy="71" rx="4" ry="2.5" fill="#f43f5e" opacity="0.65" />

          {/* Eyes with Professor HUD Glint */}
          {/* Left Eye */}
          <circle cx="69" cy="62" r="5.5" fill="#0f172a" />
          <circle cx="67.5" cy="60" r="2" fill="#ffffff" />
          <circle cx="71" cy="63.5" r="0.8" fill="#38bdf8" />

          {/* Right Eye */}
          <circle cx="91" cy="62" r="5.5" fill="#0f172a" />
          <circle cx="89.5" cy="60" r="2" fill="#ffffff" />
          <circle cx="93" cy="63.5" r="0.8" fill="#38bdf8" />

          {/* Professor Half-Moon Spectacles / HUD Glasses */}
          <path
            d="M62 61 Q69 68 76 61 M84 61 Q91 68 98 61"
            fill="none"
            stroke="#0284c7"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <line x1="76" y1="61" x2="84" y2="61" stroke="#0284c7" strokeWidth="2.2" />

          {/* Happy / Expressive Smile */}
          {action === "celebrating" || action === "happy" ? (
            <path d="M74 71 Q80 79 86 71 Z" fill="#b91c1c" stroke="#1e293b" strokeWidth="1.5" />
          ) : (
            <path d="M75 72 Q80 77 85 72" fill="none" stroke="#1e293b" strokeWidth="2" strokeLinecap="round" />
          )}

          {/* Scholar Bowtie */}
          <g className={styles.bowtie}>
            <polygon points="73,81 67,77 67,85" fill="#dc2626" stroke="#991b1b" strokeWidth="1" />
            <polygon points="87,81 93,77 93,85" fill="#dc2626" stroke="#991b1b" strokeWidth="1" />
            <circle cx="80" cy="81" r="2.5" fill="#facc15" stroke="#ca8a04" strokeWidth="0.8" />
          </g>
        </g>

        {/* --- GRADUATION CAP (MORTARBOARD) --- */}
        <g className={styles.gradCap}>
          {/* Cap Skull Base */}
          <path d="M68 44 Q80 48 92 44 L90 40 Q80 43 70 40 Z" fill="#1e293b" />
          {/* Cap Top Rhombus */}
          <polygon
            points="80,24 108,35 80,44 52,35"
            fill="#0f172a"
            stroke="#334155"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          {/* Gold Button */}
          <circle cx="80" cy="34" r="2.8" fill="#facc15" stroke="#ca8a04" strokeWidth="0.8" />
          {/* Tassel Ribbon & Hanging Ball */}
          <path d="M80 34 Q96 38 98 48 L100 52" fill="none" stroke="#f59e0b" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="100" cy="53" r="2.2" fill="#fde047" stroke="#b45309" strokeWidth="0.6" />
        </g>

        {/* --- LITTLE ROBOTIC HANDS / POINTERS --- */}
        <g className={styles.hands}>
          {/* Left hand gesturing toward globe */}
          <ellipse cx="56" cy="80" rx="3.5" ry="3.5" fill="#eab308" stroke="#1e293b" strokeWidth="1.5" />
          {/* Right hand pointing to book */}
          <ellipse cx="104" cy="80" rx="3.5" ry="3.5" fill="#eab308" stroke="#1e293b" strokeWidth="1.5" />
        </g>
      </svg>
    </span>
  );
}
