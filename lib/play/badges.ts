/** The eight badges, in the order they usually come. The rules live in the database (`private.check_badges`). */
export const BADGES = {
  first_talk: { name: "First chat", how: "Talk through a chapter with BookieBee", icon: "talk" },
  first_card: { name: "First idea", how: "Keep a mental model card", icon: "card" },
  perfect_quiz: { name: "Every one right", how: "Get a whole quiz right", icon: "star" },
  streak_3: { name: "Three days", how: "Read on three days in a row", icon: "3" },
  sharp_memory: { name: "Sharp memory", how: "Remember the right card five times", icon: "spark" },
  connector: { name: "Connector", how: "Link ideas from two books", icon: "link" },
  five_quizzes: { name: "Steady mind", how: "Get four in five right, in five quizzes", icon: "tick" },
  streak_7: { name: "A full week", how: "Keep a streak for seven days", icon: "7" },
} as const;
export type BadgeKey = keyof typeof BADGES;

export interface Ranked {
  id: string;
  rank: number;
  name: string;
  avatar: unknown;
  xp: number;
  /** Only shown for people the reader follows. */
  streak: number | null;
  isMe: boolean;
}
