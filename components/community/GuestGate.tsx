import Link from "next/link";
import { Bee } from "@/components/bee/Bee";
import { Glyph } from "@/components/Glyph";
import styles from "./GuestGate.module.css";

export function GuestGate({ title = "Join the Readora Community" }: { title?: string }) {
  return (
    <div className={styles.gate}>
      <div className={styles.card}>
        <Bee outfit="fantasy" size={100} action="surprise" />
        <h2>{title}</h2>
        <p>
          Community rooms, reading quests, mystery challenges, competitions, and discussions are open to full Readora readers. Add an email and password to your library, and everything you have stays. If you already have an account, type its email there to open it.
        </p>
        <div className={styles.actions}>
          <Link href="/profile#account" className="button big">
            <Glyph name="sparkle" size={20} /> Create an Account
          </Link>
          <Link href="/profile#account" className="button quiet">
            I already have one
          </Link>
        </div>
      </div>
    </div>
  );
}
