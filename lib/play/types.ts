/** What a reader may know about their own lives, lock and XP. The database sends seconds left, never a clock. */
export interface PlayState {
  lives: number;
  locked: boolean;
  secondsLeft: number;
  lockedBook: string | null;
  lockedChapter: number | null;
  xp: number;
}

/** A reader who has not played yet. */
export const FRESH_STATE: PlayState = { lives: 3, locked: false, secondsLeft: 0, lockedBook: null, lockedChapter: null, xp: 0 };
