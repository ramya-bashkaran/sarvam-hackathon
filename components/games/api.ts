import type { Checked, Finished, Started } from "@/lib/games/types";

/** Sends one request to a games route. Throws the reader-safe message the server gave. */
export async function send<T>(path: "start" | "check" | "finish", body: object): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/games/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new Error("We couldn't reach Readora. Check your connection and try again.");
  }
  if (!response.ok) {
    const { message } = (await response.json().catch(() => ({}))) as { message?: string };
    throw new Error(message ?? "Something went wrong. Try again.");
  }
  return (await response.json()) as T;
}

/** What a game component needs from the hub. */
export interface GameProps<G extends Started["game"]> {
  started: Extract<Started, { game: G }>;
  /** Asks the server whether a move is right. */
  check: (move: object) => Promise<Checked>;
  /** Called with the proof of a win. The server checks it before it gives anything. */
  onWon: (proof: object) => void;
  /** Called when the reader can't win this one. */
  onLost: () => void;
}

export type { Finished };
