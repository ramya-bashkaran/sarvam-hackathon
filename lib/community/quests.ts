export interface QuestReward {
  xp: number;
  points: number;
  badge: string | null;
  costume: string | null;
  costumeId: string | null;
}

export interface QuestContributor {
  name: string;
  contribution: number;
  isMe: boolean;
}

export interface Quest {
  id: string;
  templateId: string;
  scope: "daily" | "weekly";
  audience: "individual" | "team";
  title: string;
  description: string;
  eventType: "chapter_completed" | "quiz_completed" | "room_session" | "helpful_discussion";
  goal: number;
  progress: number;
  memberCap: number | null;
  startsOn: string;
  endsOn: string;
  completedAt: string | null;
  groupId: string | null;
  groupName: string | null;
  myContribution: number;
  claimedAt: string | null;
  xpGranted: number | null;
  pointsGranted: number | null;
  reward: QuestReward;
  contributors: QuestContributor[];
}

export interface QuestHistoryItem {
  id: string;
  title: string;
  scope: "daily" | "weekly";
  audience: "individual" | "team";
  groupName: string | null;
  periodKey: string;
  claimedAt: string;
  xpGranted: number | null;
  pointsGranted: number | null;
}

export interface QuestBoard {
  today: string;
  quests: Quest[];
  history: QuestHistoryItem[];
  totals: { xp: number; points: number; level: number };
}

/** The quests that were open before and are finished now, so the page can celebrate them once. */
export function newlyFinished(before: Quest[], after: Quest[]): Quest[] {
  const open = new Set(before.filter((q) => !q.completedAt).map((q) => q.id));
  return after.filter((q) => q.completedAt && open.has(q.id));
}

/** Whole days left in a quest's period, counting today. 1 means it ends tonight. */
export function daysLeft(endsOn: string, today: string): number {
  const day = 24 * 60 * 60 * 1000;
  return Math.max(0, Math.round((Date.parse(endsOn) - Date.parse(today)) / day) + 1);
}
