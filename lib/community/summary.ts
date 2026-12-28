import type { ChatMessage } from "@/lib/types";

/** The most text the summary takes. */
export const MAX_SUMMARY_TEXT = 6000;

/** The newest messages that fit, oldest first. Hidden messages, spoilers and deleted ones stay out. */
export function textToSummarise(messages: Pick<ChatMessage, "name" | "body" | "deletedAt" | "isSpoiler" | "isToxic">[]): string {
  const lines: string[] = [];
  let left = MAX_SUMMARY_TEXT;
  for (const m of messages.filter((x) => !x.deletedAt && !x.isSpoiler && !x.isToxic).reverse()) {
    const line = `${m.name}: ${m.body}`;
    if (line.length + 1 > left) break;
    left -= line.length + 1;
    lines.unshift(line);
  }
  return lines.join("\n");
}
