"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/home", label: "Home", icon: "M3 11 12 4l9 7v9h-6v-6H9v6H3Z" },
  { href: "/library", label: "Library", icon: "M4 4h4v16H4Zm6 0h4v16h-4Zm6.5.5 3.8-1 3.2 15.5-3.8 1Z" },
  { href: "/community", label: "Community", icon: "M8 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm8 0a3 3 0 1 0 0-6M2 20c0-4 2.5-6 6-6s6 2 6 6m2-6c3.5 0 6 2 6 6" },
  { href: "/leaderboard", label: "Leaderboard", icon: "M3 20v-7h5v7m1 0V6h6v14m1 0V10h5v10" },
  { href: "/profile", label: "Profile", icon: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-8 9c0-4.5 3-7 8-7s8 2.5 8 7" },
];

export function Nav() {
  const path = usePathname();
  return (
    <nav className="nav" aria-label="Main">
      <Link href="/home" className="brand">Readora</Link>
      <ul>
        {ITEMS.map(({ href, label, icon }) => (
          <li key={href}>
            <Link href={href} aria-current={path.startsWith(href) || (href === "/profile" && path === "/insights") ? "page" : undefined}>
              <svg viewBox="0 0 25 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d={icon} /></svg>
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
