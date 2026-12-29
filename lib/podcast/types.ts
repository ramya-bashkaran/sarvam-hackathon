import { z } from "zod";
import type { Tone } from "@/lib/sarvam/expression";
import { LANGUAGES, type Language } from "@/lib/languages";

export type Host = "bee" | "friend";
/** BookieBee's co-host, who asks what a new reader would. */
export const FRIEND: Record<Language, string> = { en: "Kavi", ta: "கவி", hi: "कवि", te: "కవి", kn: "ಕವಿ" };

export interface PodcastLine {
  host: Host;
  text: string;
  /** How it is said. Episodes from before Dec 28, 2026 have none. */
  tone?: Tone;
}
export interface Podcast {
  id: string;
  language: Language;
  lines: PodcastLine[];
}

export const podcastRequest = z.object({ bookId: z.uuid(), chapter: z.int().min(0).max(599), language: z.enum(LANGUAGES) });
