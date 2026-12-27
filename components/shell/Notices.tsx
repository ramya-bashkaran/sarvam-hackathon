import Link from "next/link";
import type { Notice } from "@/lib/notices";

const ICONS = { cards: "🗂️", streak: "🔥", group: "💬" };

export function Notices({ list, className, onGo }: { list: Notice[]; className: string; onGo: () => void }) {
  return (
    <div className={`notices ${className}`} role="region" aria-label="Notifications">
      <p className="notices-title">Notifications</p>
      {list.length === 0 ? <p className="notices-none">You&apos;re all caught up.</p> : (
        <ul>
          {list.map(({ key, kind, text, href }) => (
            <li key={key}><Link href={href} onClick={onGo}><span aria-hidden="true">{ICONS[kind]}</span>{text}</Link></li>
          ))}
        </ul>
      )}
    </div>
  );
}
