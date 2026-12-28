import Link from "next/link";
import { Glyph, type GlyphName } from "@/components/Glyph";
import type { Notice } from "@/lib/notices";

const ICONS: Record<Notice["kind"], GlyphName> = { cards: "cards", streak: "flame", group: "chat", chat: "chat", member: "users" };

export function Notices({ list, className, onGo }: { list: Notice[]; className: string; onGo: () => void }) {
  return (
    <div className={`notices ${className}`} role="region" aria-label="Notifications">
      <p className="notices-title">Notifications</p>
      {list.length === 0 ? <p className="notices-none">You&apos;re all caught up.</p> : (
        <ul>
          {list.map(({ key, kind, text, href }) => (
            <li key={key}><Link href={href} onClick={onGo}><Glyph name={ICONS[kind]} size={20} />{text}</Link></li>
          ))}
        </ul>
      )}
    </div>
  );
}
