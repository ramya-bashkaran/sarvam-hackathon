import Link from "next/link";
import { niceDate, type Group } from "@/lib/groups/types";
import { themeStyle } from "@/lib/themes";

/** A group in a list, in the colours of its book. */
export function GroupTile({ group }: { group: Group }) {
  const percent = Math.round(((group.reach + 1) / group.chapterCount) * 100);
  return (
    <Link className="model-card" href={`/community/${group.id}`} data-theme={group.genre} style={themeStyle(group.genre)}>
      <strong className="model-name">{group.name}</strong>
      <span className="model-idea">{group.title}</span>
      <span className="muted small">{group.members === 1 ? "1 reader" : `${group.members} readers`}. Finish by {niceDate(group.targetDate)}.</span>
      {group.isMember && <progress max={100} value={percent} aria-label={`You have read ${percent}%`} />}
    </Link>
  );
}
