import { THEMES, type ThemeKey } from "@/lib/themes";

/** One bee, dressed for the book. Decorative unless `label` is set. */
export function Bee({ outfit = "general", size = 96, label = false }: { outfit?: ThemeKey; size?: number; label?: boolean }) {
  const a11y = label ? { role: "img", "aria-label": THEMES[outfit].bee } : { "aria-hidden": true };
  return (
    <svg viewBox="0 0 120 120" width={size} height={size} className="bee" {...a11y}>
      {outfit === "horror" && <path d="M36 62 Q14 92 22 112 L36 104 L48 114 L60 105 L72 114 L84 104 L98 112 Q106 92 84 62Z" fill="#3a1016" />}
      <g className="bee-wings" fill="#dff1ff" stroke="#24323a" strokeWidth="2.5" opacity="0.92">
        <ellipse cx="27" cy="62" rx="20" ry="12" transform="rotate(24 27 62)" />
        <ellipse cx="93" cy="62" rx="20" ry="12" transform="rotate(-24 93 62)" />
      </g>
      <g stroke="var(--ink)" strokeWidth="2.5" strokeLinecap="round" fill="none">
        <path d="M50 30 Q46 16 38 15" />
        <path d="M70 30 Q74 16 82 15" />
      </g>
      <circle cx="37" cy="15" r="3.5" fill="var(--ink)" />
      <circle cx="83" cy="15" r="3.5" fill="var(--ink)" />
      <ellipse cx="60" cy="84" rx="25" ry="27" fill="#ffc93c" stroke="#24323a" strokeWidth="2.5" />
      <path d="M37 76 Q60 86 83 76 L85 84 Q60 95 35 84Z M38 96 Q60 105 82 96 L77 103 Q60 111 43 103Z" fill="#24323a" />
      <circle cx="60" cy="47" r="25" fill="#ffd75e" stroke="#24323a" strokeWidth="2.5" />
      <ellipse cx="51" cy="47" rx="3.2" ry="4.4" fill="#24323a" />
      <ellipse cx="69" cy="47" rx="3.2" ry="4.4" fill="#24323a" />
      <path d="M53 57 Q60 63 67 57" stroke="#24323a" strokeWidth="2.5" strokeLinecap="round" fill="none" />
      <circle cx="43" cy="55" r="4" fill="#ff9e80" opacity="0.8" />
      <circle cx="77" cy="55" r="4" fill="#ff9e80" opacity="0.8" />
      <Outfit outfit={outfit} />
    </svg>
  );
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
