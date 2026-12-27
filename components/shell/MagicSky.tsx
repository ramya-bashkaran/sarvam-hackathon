const STARS = [
  { x: "8%", y: "14%", s: "1.1rem", d: "0s" },
  { x: "88%", y: "10%", s: "1.4rem", d: "1.2s" },
  { x: "22%", y: "46%", s: "0.9rem", d: "2.4s" },
  { x: "74%", y: "38%", s: "1rem", d: "0.6s" },
  { x: "93%", y: "62%", s: "1.2rem", d: "3s" },
  { x: "12%", y: "78%", s: "1.3rem", d: "1.8s" },
  { x: "56%", y: "86%", s: "0.9rem", d: "3.6s" },
  { x: "40%", y: "8%", s: "0.8rem", d: "4.2s" },
];

const RISERS = [
  { x: "6%", s: "0.9rem", t: "14s", d: "-2s" },
  { x: "19%", s: "1.2rem", t: "11s", d: "-8s" },
  { x: "33%", s: "0.8rem", t: "16s", d: "-5s" },
  { x: "47%", s: "1.1rem", t: "12s", d: "-11s" },
  { x: "61%", s: "1rem", t: "15s", d: "-1s" },
  { x: "75%", s: "1.3rem", t: "10s", d: "-7s" },
  { x: "90%", s: "0.9rem", t: "13s", d: "-4s" },
];

/** Faint stars that twinkle, and sparkles that drift up, behind the page. Decorative only. */
export function MagicSky() {
  return (
    <div className="magic-sky" aria-hidden="true">
      {STARS.map(({ x, y, s, d }, i) => (
        <span key={i} style={{ "--x": x, "--y": y, "--s": s, "--d": d } as React.CSSProperties}>{i % 2 ? "✧" : "✦"}</span>
      ))}
      {RISERS.map(({ x, s, t, d }, i) => (
        <i key={i} style={{ "--x": x, "--s": s, "--t": t, "--d": d } as React.CSSProperties}>{i % 2 ? "✨" : "✦"}</i>
      ))}
    </div>
  );
}
