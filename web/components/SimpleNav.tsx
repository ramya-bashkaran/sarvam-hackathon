"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { signOut } from "@/lib/api";

// Minimal header for signed-in pages. The full app shell comes in a later sub-task.
export default function SimpleNav() {
  const router = useRouter();

  async function leave() {
    try {
      await signOut();
    } finally {
      document.documentElement.removeAttribute("data-theme");
      router.replace("/signin");
    }
  }

  return (
    <header className="site-header">
      <Link href="/" className="brand">
        Readora
      </Link>
      <nav aria-label="Main">
        <ul>
          <li>
            <Link href="/">Home</Link>
          </li>
          <li>
            <Link href="/profile">Profile</Link>
          </li>
          <li>
            <Link href="/settings">Settings</Link>
          </li>
          <li>
            <button type="button" className="link-button" onClick={leave}>
              Sign out
            </button>
          </li>
        </ul>
      </nav>
    </header>
  );
}
