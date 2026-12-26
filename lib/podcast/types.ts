import { z } from "zod";

export type Host = "bee" | "friend";
/** BookieBee's co-host, who asks what a new reader would. */
export const FRIEND = { en: "Kavi", ta: "கவி" };

export interface PodcastLine {
  host: Host;
  text: string;
}
export interface Podcast {
  id: string;
  language: "en" | "ta";
  lines: PodcastLine[];
}

export const podcastRequest = z.object({ bookId: z.uuid(), chapter: z.int().min(0).max(599), language: z.enum(["en", "ta"]) });
