import type { Traits } from "@/lib/api";

// Layered SVG avatar. Each trait picks one layer; layers are drawn back to front.
// Unknown values fall back to the defaults, so an old avatar never fails to draw.

const SKIN: Record<string, string> = {
  light: "#f9d9c5",
  fair: "#f1c3a5",
  tan: "#d9a074",
  olive: "#c08a5a",
  brown: "#8d5a3b",
  deep: "#5a3a28",
};
const HAIR: Record<string, string> = {
  black: "#1c1620",
  brown: "#5a3a28",
  auburn: "#8e3b1f",
  blonde: "#e0b95c",
  grey: "#b6b2bd",
  purple: "#7b4fd1",
  blue: "#3a7bd5",
  pink: "#e86aa6",
};
const CLOTHING: Record<string, string> = {
  lavender: "#b79cf5",
  purple: "#6a3fc9",
  teal: "#1f9aa8",
  coral: "#f07a6a",
  mustard: "#e0a82e",
  navy: "#243b73",
};
const BACKGROUND: Record<string, string> = {
  lilac: "#e8defa",
  mint: "#d3f1e4",
  peach: "#fde0cf",
  sky: "#d6e8fb",
  sand: "#efe5d0",
  cloud: "#eef0f4",
};

const INK = "#2b2140";

export const DEFAULT_TRAITS: Traits = {
  face_shape: "oval",
  skin_tone: "tan",
  hair_style: "short",
  hair_colour: "brown",
  eyes: "happy",
  mouth: "smile",
  glasses: "none",
  headwear: "none",
  accessory: "none",
  clothing_colour: "lavender",
  background_colour: "lilac",
};

const SHORT_HAIR =
  "M54 88 C50 50 78 34 100 34 C124 34 150 50 146 88 C138 66 122 58 100 58 C78 58 62 66 54 88 Z";
const BUZZ_HAIR =
  "M56 84 C54 54 78 42 100 42 C122 42 146 54 144 84 C134 66 120 62 100 62 C80 62 66 66 56 84 Z";

function pick(map: Record<string, string>, value: string | undefined, fallback: string): string {
  return (value && map[value]) || map[fallback];
}

function Face({ shape, fill }: { shape: string; fill: string }) {
  switch (shape) {
    case "round":
      return <ellipse cx="100" cy="95" rx="48" ry="50" fill={fill} />;
    case "square":
      return <rect x="54" y="44" width="92" height="104" rx="24" fill={fill} />;
    case "heart":
      return (
        <path
          d="M52 78 C52 52 74 42 100 46 C126 42 148 52 148 78 C148 108 124 140 100 148 C76 140 52 108 52 78 Z"
          fill={fill}
        />
      );
    default:
      return <ellipse cx="100" cy="95" rx="42" ry="54" fill={fill} />;
  }
}

function Eyes({ kind }: { kind: string }) {
  const stroke = { stroke: INK, strokeWidth: 3, strokeLinecap: "round" as const, fill: "none" };
  switch (kind) {
    case "round":
      return (
        <>
          <circle cx="82" cy="93" r="5" fill={INK} />
          <circle cx="118" cy="93" r="5" fill={INK} />
        </>
      );
    case "almond":
      return (
        <>
          <ellipse cx="82" cy="93" rx="7" ry="3.5" fill={INK} />
          <ellipse cx="118" cy="93" rx="7" ry="3.5" fill={INK} />
        </>
      );
    case "sleepy":
      return (
        <>
          <path d="M75 92 Q82 98 89 92" {...stroke} />
          <path d="M111 92 Q118 98 125 92" {...stroke} />
        </>
      );
    default:
      return (
        <>
          <path d="M75 95 Q82 86 89 95" {...stroke} />
          <path d="M111 95 Q118 86 125 95" {...stroke} />
        </>
      );
  }
}

function Mouth({ kind }: { kind: string }) {
  const stroke = { stroke: INK, strokeWidth: 3, strokeLinecap: "round" as const, fill: "none" };
  switch (kind) {
    case "grin":
      return <path d="M84 114 Q100 134 116 114 Z" fill="#fff" stroke={INK} strokeWidth="3" />;
    case "neutral":
      return <path d="M88 120 H112" {...stroke} />;
    case "surprised":
      return <ellipse cx="100" cy="120" rx="6" ry="8" fill={INK} />;
    default:
      return <path d="M86 116 Q100 130 114 116" {...stroke} />;
  }
}

function Glasses({ kind }: { kind: string }) {
  const stroke = { stroke: INK, strokeWidth: 3, fill: "none" };
  switch (kind) {
    case "round":
      return (
        <>
          <circle cx="82" cy="93" r="13" {...stroke} />
          <circle cx="118" cy="93" r="13" {...stroke} />
          <path d="M95 93 H105" {...stroke} />
        </>
      );
    case "square":
      return (
        <>
          <rect x="68" y="82" width="28" height="22" rx="4" {...stroke} />
          <rect x="104" y="82" width="28" height="22" rx="4" {...stroke} />
          <path d="M96 92 H104" {...stroke} />
        </>
      );
    case "cat-eye":
      return (
        <>
          <path d="M68 88 Q84 80 96 92 Q94 106 82 106 Q68 104 68 88 Z" {...stroke} />
          <path d="M132 88 Q116 80 104 92 Q106 106 118 106 Q132 104 132 88 Z" {...stroke} />
          <path d="M96 92 H104" {...stroke} />
        </>
      );
    default:
      return null;
  }
}

function HairBack({ style, fill }: { style: string; fill: string }) {
  switch (style) {
    case "long":
      return (
        <path
          d="M48 90 C44 40 76 30 100 30 C126 30 156 40 152 90 L156 150 L44 150 Z"
          fill={fill}
        />
      );
    case "ponytail":
      return <ellipse cx="152" cy="104" rx="12" ry="30" fill={fill} />;
    case "bun":
      return <circle cx="100" cy="26" r="16" fill={fill} />;
    case "curly":
      return (
        <>
          {[
            [62, 62],
            [78, 46],
            [100, 40],
            [122, 46],
            [138, 62],
            [52, 84],
            [148, 84],
          ].map(([cx, cy]) => (
            <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="16" fill={fill} />
          ))}
        </>
      );
    default:
      return null;
  }
}

function HairFront({ style, fill }: { style: string; fill: string }) {
  if (style === "bald" || style === "curly") return null;
  return <path d={style === "buzz" ? BUZZ_HAIR : SHORT_HAIR} fill={fill} />;
}

function Headwear({ kind }: { kind: string }) {
  switch (kind) {
    case "beanie":
      return (
        <>
          <path d="M52 74 C52 36 148 36 148 74 Z" fill="#7c4dff" />
          <circle cx="100" cy="32" r="8" fill="#b79cf5" />
        </>
      );
    case "cap":
      return (
        <>
          <path d="M52 70 C56 40 144 40 148 70 Z" fill="#3a7bd5" />
          <path d="M120 68 H168 Q168 76 150 76 H120 Z" fill="#2c5fa8" />
        </>
      );
    case "headscarf":
      return (
        <path
          d="M48 96 C40 40 160 40 152 96 C150 70 126 58 100 58 C74 58 50 70 48 96 Z"
          fill="#e06c9f"
        />
      );
    default:
      return null;
  }
}

function Accessory({ kind }: { kind: string }) {
  switch (kind) {
    case "earrings":
      return (
        <>
          <circle cx="54" cy="108" r="4" fill="#e0a82e" />
          <circle cx="146" cy="108" r="4" fill="#e0a82e" />
        </>
      );
    case "scarf":
      return <path d="M70 150 Q100 170 130 150 L130 162 Q100 182 70 162 Z" fill="#f07a6a" />;
    case "book-pin":
      return <rect x="122" y="172" width="14" height="12" rx="2" fill="#ffc857" stroke={INK} />;
    default:
      return null;
  }
}

export default function AvatarSvg({
  traits,
  size = 160,
  label = "Avatar",
}: {
  traits: Traits;
  size?: number;
  label?: string;
}) {
  const t = { ...DEFAULT_TRAITS, ...traits };
  const skin = pick(SKIN, t.skin_tone, "tan");
  const hair = pick(HAIR, t.hair_colour, "brown");
  return (
    <svg
      role="img"
      aria-label={label}
      width={size}
      height={size}
      viewBox="0 0 200 200"
      className="avatar-svg"
    >
      <rect width="200" height="200" fill={pick(BACKGROUND, t.background_colour, "lilac")} />
      <HairBack style={t.hair_style} fill={hair} />
      <path
        d="M40 200 C40 168 66 152 100 152 C134 152 160 168 160 200 Z"
        fill={pick(CLOTHING, t.clothing_colour, "lavender")}
      />
      <rect x="88" y="130" width="24" height="26" fill={skin} />
      <Face shape={t.face_shape} fill={skin} />
      <Eyes kind={t.eyes} />
      <Mouth kind={t.mouth} />
      <Glasses kind={t.glasses} />
      <HairFront style={t.hair_style} fill={hair} />
      <Headwear kind={t.headwear} />
      <Accessory kind={t.accessory} />
    </svg>
  );
}
