"use client";
import { useEffect, useRef, useState } from "react";
import type { Card } from "@/lib/cards/types";
import { fileName, layout, PICTURE, type Block, type Measure } from "@/lib/cards/picture";
import { THEMES, type Palette, type ThemeKey } from "@/lib/themes";

/** BookieBee as one small drawing. The bee on our pages is made of moving parts, which a picture can't hold. */
const BEE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="240" height="240" stroke="#24323a" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">
<g fill="#d6eefc"><ellipse cx="24" cy="66" rx="20" ry="12" transform="rotate(18 24 66)"/><ellipse cx="96" cy="66" rx="20" ry="12" transform="rotate(-18 96 66)"/></g>
<path d="M50 24Q46 12 36 10M70 24Q74 12 84 10" fill="none"/><g fill="#24323a"><circle cx="35" cy="10" r="3.5"/><circle cx="85" cy="10" r="3.5"/></g>
<ellipse cx="60" cy="84" rx="27" ry="29" fill="#ffc93c"/><path d="M37 72h46M34 86h52M39 100h42" stroke-width="8"/>
<circle cx="60" cy="43" r="25" fill="#ffd65c"/><g fill="#24323a" stroke="none"><ellipse cx="51" cy="41" rx="4" ry="5.5"/><ellipse cx="69" cy="41" rx="4" ry="5.5"/></g>
<g fill="#ffab8f" stroke="none"><circle cx="43" cy="50" r="4.5"/><circle cx="77" cy="50" r="4.5"/></g><path d="M54 52q6 6 12 0" fill="none" stroke-width="3"/></svg>`;

async function bee(): Promise<HTMLImageElement | null> {
  const image = new Image();
  image.src = `data:image/svg+xml,${encodeURIComponent(BEE)}`;
  return image.decode().then(() => image, () => null);
}

/** The font, then the ones for Hindi, Telugu and Kannada letters. */
const family = (name: string) => [name, "--font-hindi", "--font-telugu", "--font-kannada"].map((n) => getComputedStyle(document.body).getPropertyValue(n).trim()).filter(Boolean).join(", ") || "sans-serif";

/** Draws the card in the book's colours. Everything happens in the browser, and nothing is sent anywhere. */
async function draw(canvas: HTMLCanvasElement, blocks: Block[], credit: string, colours: Palette, lang: string) {
  const { width, height, margin } = PICTURE;
  const fonts = { name: `700 %px ${family("--font-display")}`, idea: `400 %px ${family("--font-ui")}`, label: `600 %px ${family("--font-ui")}`, text: `400 %px ${family("--font-ui")}` };
  const font = (kind: Block["kind"], size: number) => fonts[kind].replace("%", String(size));
  // Indian letters come in their own font files, which load only when they are used.
  await Promise.all([...blocks, { kind: "label" as const, text: `${credit} Readora` }].map(({ kind, text }) => document.fonts.load(font(kind, 40), text))).catch(() => {});
  const icon = await bee();
  canvas.width = width;
  canvas.height = height;
  canvas.lang = lang;
  const c = canvas.getContext("2d");
  if (!c) return;
  c.textBaseline = "top";

  c.fillStyle = colours.mark;
  c.fillRect(0, 0, width, height);
  c.fillStyle = colours.accent;
  c.beginPath();
  c.roundRect(margin / 2, margin / 2, width - margin, height - margin, 44);
  c.fill();
  c.fillStyle = colours.surface;
  c.beginPath();
  c.roundRect(margin / 2, margin / 2 + 18, width - margin, height - margin - 18, [30, 30, 44, 44]);
  c.fill();

  const inside = width - margin * 2;
  const foot = 150;
  const top = margin + 40;
  const measure: Measure = (text, kind, size) => {
    c.font = font(kind, size);
    return c.measureText(text).width;
  };
  for (const line of layout(blocks, inside, height - top - margin - foot - 30, measure)) {
    c.font = font(line.kind, line.size);
    c.fillStyle = line.kind === "name" ? colours.accent : line.kind === "label" ? colours.muted : colours.ink;
    c.fillText(line.text, margin, top + line.y);
  }

  const y = height - margin - foot + 24;
  c.fillStyle = colours.line;
  c.fillRect(margin, y - 24, inside, 2);
  if (icon) c.drawImage(icon, margin, y, 104, 104);
  c.fillStyle = colours.ink;
  c.font = font("name", 38);
  c.fillText("Readora", margin + 128, y + 6);
  c.fillStyle = colours.muted;
  c.font = font("text", 30);
  let shown = credit;
  while (c.measureText(shown).width > inside - 128 && shown.length > 4) shown = `${shown.slice(0, -2).trimEnd()}…`;
  c.fillText(shown, margin + 128, y + 58);
}

/** The card as a picture, to share or save. The reader's own example and next step stay out until they choose to add them. */
export function CardPicture({ card, onClose }: { card: Card; onClose: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [example, setExample] = useState(false);
  const [step, setStep] = useState(false);
  const [message, setMessage] = useState("");
  const theme: ThemeKey = card.books?.genre ?? "general";
  const canShare = file !== null && typeof navigator.canShare === "function" && navigator.canShare({ files: [file] });

  useEffect(() => {
    let current = true;
    const part = (label: string, text: string): Block[] => (text ? [{ kind: "label", text: label }, { kind: "text", text }] : []);
    const blocks: Block[] = [
      { kind: "name", text: card.name }, { kind: "idea", text: card.idea }, ...part("Use it when", card.use_when),
      ...(example ? part("My example", card.my_example) : []), ...(step ? part("What I will do", card.next_step) : []),
    ];
    const picture = document.createElement("canvas");
    void draw(picture, blocks, `From ${card.book_title}`, THEMES[theme].light, card.language).then(() => {
      if (!current || !canvas.current) return;
      canvas.current.width = picture.width;
      canvas.current.height = picture.height;
      canvas.current.getContext("2d")?.drawImage(picture, 0, 0);
      // Made before the tap, because phones open the share menu only straight after one.
      picture.toBlob((blob) => current && (blob ? setFile(new File([blob], fileName(card.name), { type: "image/png" })) : setMessage("We couldn't make the picture. Try again.")), "image/png");
    });
    return () => {
      current = false;
    };
  }, [card, theme, example, step]);

  async function share() {
    if (!file) return;
    setMessage("");
    try {
      await navigator.share({ files: [file], title: card.name });
    } catch (error) {
      // Closing the share menu is not a problem.
      if ((error as Error).name !== "AbortError") setMessage("We couldn't open the share menu. Save the picture instead.");
    }
  }

  function save() {
    if (!file) return;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
    setMessage("Picture saved.");
  }

  return (
    <section className="card-picture stack" aria-label="Share as a picture">
      <canvas ref={canvas} width={PICTURE.width} height={PICTURE.height} role="img" aria-label={`A picture of your card: ${card.name}. ${card.idea}`} />
      <div className="stack">
        <h2>Share as a picture</h2>
        <p>The picture is made on your device. It stays there until you share it.</p>
        {card.my_example && <label className="check"><input type="checkbox" checked={example} onChange={(e) => setExample(e.target.checked)} /><span>Show my example</span></label>}
        {card.next_step && <label className="check"><input type="checkbox" checked={step} onChange={(e) => setStep(e.target.checked)} /><span>Show what I will do</span></label>}
        <div className="row">
          {canShare && <button className="button" onClick={() => void share()}>Share</button>}
          <button className={canShare ? "button quiet" : "button"} disabled={!file} onClick={save}>Save the picture</button>
          <button className="link" onClick={onClose}>Close</button>
        </div>
        <p role="status">{message}</p>
      </div>
    </section>
  );
}
