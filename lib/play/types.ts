/** What the reader sees about their day. The rules themselves live in the database, where the browser can't change them. */
export interface PlayStatus {
  xp: number;
  xpToday: number;
  lives: number;
  livesWon: number;
  secondsToday: number;
  activeToday: boolean;
  streak: number;
}

export const NEW_DAY: PlayStatus = { xp: 0, xpToday: 0, lives: 5, livesWon: 0, secondsToday: 0, activeToday: false, streak: 0 };
export const MAX_LIVES = 5;
export const LIVES_FROM_GAMES = 3;
