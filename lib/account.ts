export const MIN_PASSWORD = 8;

/** Remembers where to go once signed in, while the reader is away at Google or in their email. */
export const NEXT_COOKIE = "readora-next";
export const nextCookie = (next: string) => `${NEXT_COOKIE}=${encodeURIComponent(next)}; path=/; max-age=1800; samesite=lax`;

/** Where Google sends a reader who connected Google Drive. The value says how it went. */
export const DRIVE_PAGE = "/library?drive=";
const DRIVE_NOTICES = ["1", "taken", "other", "cancelled", "expired"] as const;
export type DriveNotice = (typeof DRIVE_NOTICES)[number];
export const isDriveNotice = (value: unknown): value is DriveNotice => DRIVE_NOTICES.includes(value as DriveNotice);
/** Google's pass to the reader's Drive. It lasts under an hour, like the pass itself, and only the Library page gets it. */
export const DRIVE_COOKIE = "readora-drive";
export const DRIVE_COOKIE_PATH = "/library";
export const noDriveCookie = `${DRIVE_COOKIE}=; path=${DRIVE_COOKIE_PATH}; max-age=0; samesite=strict`;

/** Only our own pages, because anyone could set this cookie's value in a link or on a shared computer. */
export function safeNext(value: string | undefined): string {
  return value && /^\/(profile|settings\?reset=1|library\?drive=1|join\/[0-9a-f]{20})$/.test(value) ? value : "/home";
}

/** What to call a new reader. From Google we keep only the first name, because groups can see it. */
export function nameFrom(details: Record<string, unknown> | undefined): string | null {
  const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
  const name = text(details?.display_name) || text(details?.given_name) || text(details?.full_name ?? details?.name).split(/\s+/)[0];
  return name ? [...name].slice(0, 40).join("") : null;
}

/** Turns a sign-in error into something a reader can act on. */
export function authProblem(error: { code?: string; status?: number }): string {
  if (error.status === 429) return "Too many tries. Wait a few minutes and try again.";
  switch (error.code) {
    case "invalid_credentials": return "That email and password don't match.";
    case "user_already_exists":
    case "email_exists": return "That email already has a library. Log in instead.";
    case "weak_password": return "Choose a stronger password.";
    case "same_password": return "That's already your password.";
    case "email_address_invalid":
    case "validation_failed": return "Check the email address and try again.";
    case "email_not_confirmed": return "Open the link we emailed you first.";
    case "otp_disabled":
    case "user_not_found": return "We don't know that email. Sign up instead.";
    case "email_address_not_authorized": return "We can't send email to that address yet. Log in with your password.";
    case "manual_linking_disabled": return "Google can't be added to a guest library right now. Use an email and password.";
    default: return "That didn't work. Check your connection and try again.";
  }
}
