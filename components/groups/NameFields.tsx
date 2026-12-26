"use client";

export interface Shown {
  name: string;
  canBeFollowed: boolean;
}

/** How the reader appears to the others. They choose this before they join. */
export function NameFields({ value, onChange }: { value: Shown; onChange: (value: Shown) => void }) {
  return (
    <>
      <label>
        Your name in the group
        <input required maxLength={40} pattern=".*\S.*" value={value.name} onChange={(e) => onChange({ ...value, name: e.target.value })} />
      </label>
      <p className="muted small">Members see your name, avatar, how far you&apos;ve read in this book and your XP each week and month. They never see your notes, conversations or cards, unless you share one.</p>
      <label className="check">
        <input type="checkbox" checked={value.canBeFollowed} onChange={(e) => onChange({ ...value, canBeFollowed: e.target.checked })} />
        They can also follow me and see my XP and streak
      </label>
    </>
  );
}
