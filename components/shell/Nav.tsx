"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { SignOut } from "@/components/account/SignOut";
import { Avatar } from "@/components/avatar/Avatar";
import { Bee } from "@/components/bee/Bee";
import { Notices } from "./Notices";
import { useNotices } from "./useNotices";

const MAIN = [
  { href: "/home", label: "Home", icon: "M3 11 12 4l9 7v9h-6v-6H9v6H3Z" },
  { href: "/library", label: "Library", icon: "M4 4h4v16H4Zm6 0h4v16h-4Zm6.5.5 3.8-1 3.2 15.5-3.8 1Z" },
  { href: "/community", label: "Community", icon: "M8 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm8 0a3 3 0 1 0 0-6M2 20c0-4 2.5-6 6-6s6 2 6 6m2-6c3.5 0 6 2 6 6" },
  { href: "/leaderboard", label: "Leaderboard", icon: "M3 20v-7h5v7m1 0V6h6v14m1 0V10h5v10" },
];
const MORE = [
  { href: "/practise", label: "Practise", icon: "M7 3h13v14H7ZM4 7v14h13" },
  { href: "/play", label: "Games", icon: "M7 8h10a5 5 0 0 1 4 8c-1.5 2-3.5 1-4.5-1h-9C6.5 17 4.5 18 3 16a5 5 0 0 1 4-8Zm0 2.5v3M5.5 12h3M16 11.5h.1M18 13h.1" },
  { href: "/insights", label: "Your reading", icon: "M4 20V4m0 16h17M8 16v-4m4 4V8m4 8v-6m4 6V6" },
  { href: "/settings", label: "Settings", icon: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm.2-13h-.4a2 2 0 0 0-2 2v.2a2 2 0 0 1-1 1.7l-.4.3a2 2 0 0 1-2 0l-.2-.1a2 2 0 0 0-2.7.7l-.2.4a2 2 0 0 0 .7 2.7l.2.1a2 2 0 0 1 1 1.7v.5a2 2 0 0 1-1 1.7l-.2.1a2 2 0 0 0-.7 2.7l.2.4a2 2 0 0 0 2.7.7l.2-.1a2 2 0 0 1 2 0l.4.3a2 2 0 0 1 1 1.7v.2a2 2 0 0 0 2 2h.4a2 2 0 0 0 2-2v-.2a2 2 0 0 1 1-1.7l.4-.3a2 2 0 0 1 2 0l.2.1a2 2 0 0 0 2.7-.7l.2-.4a2 2 0 0 0-.7-2.7l-.2-.1a2 2 0 0 1-1-1.7v-.5a2 2 0 0 1 1-1.7l.2-.1a2 2 0 0 0 .7-2.7l-.2-.4a2 2 0 0 0-2.7-.7l-.2.1a2 2 0 0 1-2 0l-.4-.3a2 2 0 0 1-1-1.7V4a2 2 0 0 0-2-2Z" },
];
const PROFILE = "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-8 9c0-4.5 3-7 8-7s8 2.5 8 7";
const BELL = "M18 9a6 6 0 0 0-12 0c0 7-3 8-3 8h18s-3-1-3-8M13.7 20a2 2 0 0 1-3.4 0";
const MENU = "M4 7h16M4 12h16M4 17h16";
const LEAVE = "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4m7 14 5-5-5-5m5 5H9";

const Icon = ({ d, size = 24 }: { d: string; size?: number }) => (
  <svg viewBox="0 0 25 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d={d} /></svg>
);

/** The menu: tabs and a drawer on phones, and one list down the side on wide screens. */
export function Nav({ avatar, isGuest }: { avatar: unknown; isGuest: boolean }) {
  const path = usePathname();
  const { notices, unseen, markSeen } = useNotices(path);
  const [open, setOpen] = useState<"menu" | "bell" | null>(null);
  const [wide, setWide] = useState(false);
  const area = useRef<HTMLDivElement>(null);
  const drawer = useRef<HTMLElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);

  const [shownPath, setShownPath] = useState(path);
  if (shownPath !== path) {
    setShownPath(path);
    setOpen(null);
  }

  useEffect(() => {
    if (!open) return;
    if (open === "menu") drawer.current?.focus();
    function onKey(event: KeyboardEvent) {
      // The guest warning opens on top of the drawer, and Escape closes only that.
      if (event.key !== "Escape" || document.querySelector("dialog[open]")) return;
      setOpen(null);
      if (open === "menu") menuButton.current?.focus();
    }
    function onPress(event: PointerEvent) {
      if (open === "bell" && !area.current?.contains(event.target as Node)) setOpen(null);
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPress);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPress);
    };
  }, [open]);

  function toggleBell() {
    if (open !== "bell") markSeen();
    setOpen(open === "bell" ? null : "bell");
  }

  const close = () => setOpen(null);
  const link = ({ href, label, icon }: { href: string; label: string; icon: string }, art?: ReactNode) => (
    <Link href={href} title={label} aria-current={path.startsWith(href) ? "page" : undefined} onClick={close}>
      {art ?? <Icon d={icon} />}
      <span className="nav-label">{label}</span>
    </Link>
  );
  const picture = avatar ? <Avatar traits={avatar} size={28} /> : undefined;
  const profile = { href: "/profile", label: "Profile", icon: PROFILE };
  const dot = unseen && <span className="notices-dot" />;
  const bellLabel = unseen ? "Notifications, new" : "Notifications";

  return (
    <div className="nav-area" ref={area}>
      <header className="top-bar">
        <button ref={menuButton} type="button" className="round-button" aria-expanded={open === "menu"} aria-controls="menu-drawer" aria-label="Menu" onClick={() => setOpen(open === "menu" ? null : "menu")}>
          {avatar ? <Avatar traits={avatar} size={36} /> : <Icon d={PROFILE} size={22} />}
          <span className="menu-badge"><Icon d={MENU} size={11} /></span>
        </button>
        <Link href="/home" className="top-brand">Readora</Link>
        <button type="button" className="round-button" aria-expanded={open === "bell"} aria-label={bellLabel} onClick={toggleBell}><Icon d={BELL} size={22} />{dot}</button>
      </header>

      {open === "menu" && (
        <>
          <button type="button" className="drawer-backdrop" aria-label="Close menu" onClick={close} />
          <aside id="menu-drawer" className="drawer" aria-label="Menu" tabIndex={-1} ref={drawer}>
            <div className="drawer-head">
              {avatar ? <Avatar traits={avatar} size={48} /> : <Bee size={48} animated={false} />}
              <strong>Readora</strong>
              <button type="button" className="drawer-close" aria-label="Close menu" onClick={close}><Icon d="M6 6l12 12M18 6 6 18" size={22} /></button>
            </div>
            <nav className="drawer-links" aria-label="More">{[profile, ...MORE].map((item) => <div key={item.href}>{link(item)}</div>)}</nav>
            <SignOut isGuest={isGuest} className="drawer-item leave"><Icon d={LEAVE} />{isGuest ? "Leave guest library" : "Log out"}</SignOut>
          </aside>
        </>
      )}

      <nav className="nav" data-expanded={wide || undefined} aria-label="Main">
        <div className="nav-head">
          <button type="button" aria-label={wide ? "Make the menu smaller" : "Keep the menu open"} aria-pressed={wide} onClick={() => setWide(!wide)}><Icon d={MENU} size={22} /></button>
          <Link href="/home" className="brand"><Bee size={30} animated={false} />Readora</Link>
        </div>
        <ul>
          {MAIN.map((item) => <li key={item.href}>{link(item)}</li>)}
          {MORE.map((item) => <li key={item.href} className="wide-only">{link(item)}</li>)}
          <li className="wide-only">{link(profile, picture)}</li>
          <li className="wide-only"><SignOut isGuest={isGuest} className=""><Icon d={LEAVE} /><span className="nav-label">{isGuest ? "Leave guest library" : "Log out"}</span></SignOut></li>
        </ul>
      </nav>
      <button type="button" className="round-button desk-bell" aria-expanded={open === "bell"} aria-label={bellLabel} onClick={toggleBell}><Icon d={BELL} size={22} />{dot}</button>
      {open === "bell" && <Notices list={notices} className="bell-panel" onGo={close} />}
    </div>
  );
}

