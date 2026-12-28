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
          Community rooms, reading quests, mystery challenges, competitions, and discussions are open to full Readora readers. Create your free account or sign in to start reading together and earning BookieBee costumes!
        </p>
        <div className={styles.actions}>
          <Link href="/auth" className="button big">
            <Glyph name="sparkle" size={20} /> Create an Account
          </Link>
          <Link href="/auth" className="button quiet">
            Sign In
          </Link>
        </div>
      </div>
    </div>
  );
}
