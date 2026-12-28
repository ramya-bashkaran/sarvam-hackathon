"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Glyph, type GlyphName } from "@/components/Glyph";
import styles from "./CommunityTabs.module.css";

interface Tab {
  href: string;
  label: string;
  icon: GlyphName;
  exact?: boolean;
}

const TABS: Tab[] = [
  { href: "/community/search", label: "Search", icon: "search" },
  { href: "/community", label: "Groups", icon: "users", exact: true },
  { href: "/community/chat", label: "Chat", icon: "chat" },
  { href: "/community/rooms", label: "Rooms", icon: "target" },
  { href: "/community/quests", label: "Quests", icon: "sparkle" },
  { href: "/community/mystery", label: "Mystery", icon: "orb" },
  { href: "/community/compete", label: "Compete", icon: "trophy" },
];

export function CommunityTabs() {
  const pathname = usePathname();

  return (
    <nav className={styles.tabs} aria-label="Community sections">
      <ul className={styles.list}>
        {TABS.map((tab) => {
          const active = tab.exact ? pathname === tab.href : pathname.startsWith(tab.href);
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                className={`${styles.tab} ${active ? styles.active : ""}`}
                aria-current={active ? "page" : undefined}
              >
                <Glyph name={tab.icon} size={18} />
                <span>{tab.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
