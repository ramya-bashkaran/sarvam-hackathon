"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Avatar } from "@/components/avatar/Avatar";
import { createClient } from "@/lib/supabase/client";

const MAIN_ITEMS = [
  { href: "/home", label: "Home", icon: "M3 11 12 4l9 7v9h-6v-6H9v6H3Z" },
  { href: "/library", label: "Library", icon: "M4 4h4v16H4Zm6 0h4v16h-4Zm6.5.5 3.8-1 3.2 15.5-3.8 1Z" },
  { href: "/community", label: "Community", icon: "M8 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm8 0a3 3 0 1 0 0-6M2 20c0-4 2.5-6 6-6s6 2 6 6m2-6c3.5 0 6 2 6 6" },
  { href: "/leaderboard", label: "Leaderboard", icon: "M3 20v-7h5v7m1 0V6h6v14m1 0V10h5v10" },
];

/** `avatar` is the reader's saved avatar. It stands in for the profile icon once they have made one. */
export function Nav({ avatar }: { avatar: unknown }) {
  const path = usePathname();
  const [prevPath, setPrevPath] = useState(path);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [sidebarExpanded, setSidebarExpanded] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);
  const desktopNotifRef = useRef<HTMLLIElement>(null);

  if (prevPath !== path) {
    setPrevPath(path);
    setMobileMenuOpen(false);
    setNotifOpen(false);
  }

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (
        notifRef.current && !notifRef.current.contains(e.target as Node) &&
        (!desktopNotifRef.current || !desktopNotifRef.current.contains(e.target as Node))
      ) {
        setNotifOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  async function handleSignOut() {
    await createClient().auth.signOut({ scope: "local" });
    window.location.replace("/");
  }

  return (
    <>
      {/* Top Mobile Header (Phone / Mobile viewports) */}
      <header className="mobile-top-bar" aria-label="Mobile navigation header">
        {/* Left: Avatar with Hamburger Dropdown */}
        <div className="mobile-nav-corner left">
          <button
            type="button"
            className="mobile-avatar-btn"
            onClick={() => { setMobileMenuOpen((prev) => !prev); setNotifOpen(false); }}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-drawer"
            aria-label="Open menu"
            title="Menu"
          >
            {avatar ? <Avatar traits={avatar} size={36} /> : (
              <svg viewBox="0 0 25 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
                <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-8 9c0-4.5 3-7 8-7s8 2.5 8 7" />
              </svg>
            )}
            <span className="avatar-menu-badge" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
                <path d="M4 7h16M4 12h16M4 17h16" />
              </svg>
            </span>
          </button>
        </div>

        {/* Center: Brand */}
        <Link href="/home" className="mobile-top-brand">Readora</Link>

        {/* Right: Notification Bell */}
        <div className="mobile-nav-corner right" ref={notifRef}>
          <button
            type="button"
            className="mobile-notif-btn"
            onClick={() => { setNotifOpen((prev) => !prev); setMobileMenuOpen(false); }}
            aria-expanded={notifOpen}
            aria-haspopup="true"
            aria-label="Notifications"
            title="Notifications"
          >
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
              <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
              <path d="M13.73 21a2 2 0 0 1-3.46 0" />
            </svg>
            <span className="notif-dot" aria-hidden="true" />
          </button>

          {notifOpen && (
            <div className="mobile-dropdown-menu right-aligned" role="region" aria-label="Notifications list">
              <div className="dropdown-header">
                <span className="dropdown-title">Notifications</span>
              </div>
              <div className="notif-item unread">
                <span className="notif-icon" aria-hidden="true">🐝</span>
                <div className="notif-content">
                  <p className="notif-text">BookieBee is ready to talk about your current book!</p>
                  <span className="notif-time">Just now</span>
                </div>
              </div>
              <div className="notif-item">
                <span className="notif-icon" aria-hidden="true">📖</span>
                <div className="notif-content">
                  <p className="notif-text">Daily reading goal: keep your reading streak going.</p>
                  <span className="notif-time">Today</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Hamburger menu: slides in from the left, the full height of the screen */}
      {mobileMenuOpen && (
        <>
          <button type="button" className="mobile-drawer-backdrop" aria-label="Close menu" onClick={() => setMobileMenuOpen(false)} />
          <aside id="mobile-drawer" className="mobile-drawer" aria-label="Menu">
            <div className="drawer-head">
              {avatar ? <Avatar traits={avatar} size={48} /> : <span className="drawer-logo" aria-hidden="true" />}
              <strong>Readora</strong>
              <button type="button" className="drawer-close" aria-label="Close menu" onClick={() => setMobileMenuOpen(false)}>
                <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <path d="M6 6l12 12M18 6 6 18" />
                </svg>
              </button>
            </div>
            <nav className="drawer-links" aria-label="Menu">
              <Link href="/profile" className="dropdown-item" aria-current={path.startsWith("/profile") ? "page" : undefined} onClick={() => setMobileMenuOpen(false)}>
                <svg className="item-icon" viewBox="0 0 25 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
                  <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-8 9c0-4.5 3-7 8-7s8 2.5 8 7" />
                </svg>
                <strong>Profile</strong>
              </Link>
            </nav>
            <button type="button" className="dropdown-item danger drawer-logout" onClick={handleSignOut}>
              <svg className="item-icon" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
              <strong>Log out</strong>
            </button>
          </aside>
        </>
      )}

      {/* Main navigation:
          - Bottom navigation on Mobile (Home, Library, Community, Leaderboard)
          - Expandable Side Navigation on Desktop (Collapsed icon-only rail on rest, expands on hover or hamburger click) */}
      <nav
        className={`nav ${sidebarExpanded ? "is-expanded" : ""}`}
        data-expanded={sidebarExpanded ? "true" : undefined}
        aria-label="Main"
      >
        {/* Desktop Header with Hamburger & Brand */}
        <div className="nav-desktop-header">
          <button
            type="button"
            className="nav-hamburger-btn"
            onClick={() => setSidebarExpanded((prev) => !prev)}
            aria-label={sidebarExpanded ? "Collapse sidebar" : "Expand sidebar"}
            title="Toggle sidebar menu"
          >
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="3" y1="6" x2="21" y2="6" />
              <line x1="3" y1="12" x2="21" y2="12" />
              <line x1="3" y1="18" x2="21" y2="18" />
            </svg>
          </button>
          <Link href="/home" className="brand" title="Readora Home">
            <span className="brand-icon">🐝</span>
            <span className="brand-text">Readora</span>
          </Link>
        </div>

        <ul>
          {MAIN_ITEMS.map(({ href, label, icon }) => (
            <li key={href}>
              <Link
                href={href}
                aria-current={path.startsWith(href) ? "page" : undefined}
                title={label}
              >
                <svg className="nav-icon" viewBox="0 0 25 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
                  <path d={icon} />
                </svg>
                <span className="nav-label">{label}</span>
              </Link>
            </li>
          ))}

          {/* Desktop Notifications Tab */}
          <li className="desktop-only-item desktop-notif-tab" ref={desktopNotifRef}>
            <button
              type="button"
              className={`desktop-notif-nav-btn ${notifOpen ? "is-active" : ""}`}
              onClick={() => setNotifOpen((prev) => !prev)}
              aria-expanded={notifOpen}
              aria-label="Notifications"
              title="Notifications"
            >
              <div className="nav-icon-wrap">
                <svg className="nav-icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
                  <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                  <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                </svg>
                <span className="notif-dot" aria-hidden="true" />
              </div>
              <span className="nav-label">Notifications</span>
            </button>

            {notifOpen && (
              <div className="desktop-notif-flyout" role="region" aria-label="Notifications panel">
                <div className="dropdown-header">
                  <span className="dropdown-title">Notifications</span>
                </div>
                <div className="notif-item unread">
                  <span className="notif-icon" aria-hidden="true">🐝</span>
                  <div className="notif-content">
                    <p className="notif-text">BookieBee is ready to talk about your current book!</p>
                    <span className="notif-time">Just now</span>
                  </div>
                </div>
                <div className="notif-item">
                  <span className="notif-icon" aria-hidden="true">📖</span>
                  <div className="notif-content">
                    <p className="notif-text">Daily reading goal: keep your reading streak going.</p>
                    <span className="notif-time">Today</span>
                  </div>
                </div>
              </div>
            )}
          </li>

          {/* Profile link shown in sidebar for desktop */}
          <li className="desktop-only-item desktop-only-profile">
            <Link
              href="/profile"
              aria-current={path.startsWith("/profile") ? "page" : undefined}
              title="Profile & Settings"
            >
              {avatar ? <Avatar traits={avatar} size={28} /> : (
                <svg className="nav-icon" viewBox="0 0 25 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
                  <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-8 9c0-4.5 3-7 8-7s8 2.5 8 7" />
                </svg>
              )}
              <span className="nav-label">Profile</span>
            </Link>
          </li>

          {/* Logout action shown in sidebar for desktop */}
          <li className="desktop-only-item desktop-logout-tab">
            <button
              type="button"
              className="desktop-logout-btn"
              onClick={handleSignOut}
              aria-label="Log out"
              title="Log out of account"
            >
              <svg className="nav-icon" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
              <span className="nav-label">Log out</span>
            </button>
          </li>
        </ul>
      </nav>
    </>
  );
}
