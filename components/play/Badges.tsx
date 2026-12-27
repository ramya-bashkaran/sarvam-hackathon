import { Glyph } from "@/components/Glyph";
import { BADGES, type BadgeKey } from "@/lib/play/badges";
import styles from "./Badges.module.css";

/** A pathway of badges. Earned ones are lit, and the first one still to win is called out. */
export function Badges({ earned, today }: { earned: Partial<Record<BadgeKey, string>>; today: string }) {
  const keys = Object.keys(BADGES) as BadgeKey[];
  const won = keys.filter((key) => earned[key]).length;
  const next = keys.find((key) => !earned[key]);

  return (
    <div className={styles.badges}>
      <div className={styles.summary}>
        <div className={styles.collection}>
          <span className={styles.trophy}><Glyph name="trophy" size={26} /></span>
          <div className={styles.progress}>
            <p className={styles.eyebrow}>Your collection</p>
            <p className={styles.count}>{won} of {keys.length} badges</p>
            <progress max={keys.length} value={won} aria-label={`${won} of ${keys.length} badges earned`} />
          </div>
        </div>
        <div className={styles.next}>
          <p className={styles.eyebrow}>{next ? "Your next adventure" : "Well done"}</p>
          {next ? (
            <>
              <h3><Glyph name={BADGES[next].icon} size={20} /> {BADGES[next].name}</h3>
              <p>{BADGES[next].how}</p>
            </>
          ) : (
            <>
              <h3><Glyph name="trophy" size={20} /> Every badge is yours</h3>
              <p>BookieBee is proud of you. Keep reading and playing.</p>
            </>
          )}
        </div>
      </div>

      <ol className={styles.path}>
        {keys.map((key) => {
          const { name, how, icon } = BADGES[key];
          const on = earned[key];
          return (
            <li key={key} className={styles.row} data-earned={Boolean(on)} data-next={key === next || undefined}>
              <span className={styles.medal}>
                <Glyph name={on ? icon : "lock"} size={28} />
                {on && <span className={styles.star}><Glyph name="star" size={12} filled /></span>}
              </span>
              <div className={styles.info}>
                <div className={styles.title}>
                  <strong>{name}</strong>
                  <span className={styles.status}>{on ? (on === today ? "Earned today" : "Earned") : "Locked"}</span>
                </div>
                <p>{how}</p>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
