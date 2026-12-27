/** Shared by the browser and the server. */
export const PAGES_PER_JOB = 10;
/** Vercel refuses requests over 4.5 MB, so a batch stays below that with room for the form around it. */
export const MAX_BATCH_BYTES = 4_000_000;
