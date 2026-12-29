import "server-only";
import { createHash } from "node:crypto";
import { TRANSLATOR } from "@/lib/sarvam/translate";
import type { Side } from "./side";

/** Changes with the paragraph's words or the translator, so old text is never shown beside new. */
export const sideVersion = (text: string, into: Side) =>
  createHash("sha256").update(`${into === "letters" ? "letters" : TRANSLATOR}\n${text}`).digest("hex").slice(0, 16);
