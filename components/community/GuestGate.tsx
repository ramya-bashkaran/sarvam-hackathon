import Link from "next/link";
import { Bee } from "@/components/bee/Bee";
import { Glyph } from "@/components/Glyph";
import styles from "./GuestGate.module.css";

export function GuestGate({ title = "Read with others" }: { title?: string }) {
  return (
    <div className={styles.gate}>
      <div className={styles.card}>
        <Bee outfit="fantasy" size={100} action="surprise" />
        <h2>{title}</h2>
        <p>
          Groups, chat, reading rooms, quests and competitions need an account, so people know who they&apos;re reading with. Add an email and password, and your books and cards stay.
        </p>
        <div className={styles.actions}>
          <Link href="/profile#account" className="button big">
            <Glyph name="sparkle" size={20} /> Create an account
          </Link>
          <Link href="/profile#account" className="button quiet">
            I already have one
          </Link>
        </div>
      </div>
    </div>
  );
}
