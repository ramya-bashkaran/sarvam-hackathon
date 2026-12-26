// Browser-side API access. All calls go to /api/*, which next.config.ts proxies
// to the FastAPI service (keeps cookies same-site).

export type Health = { status: string };

export async function fetchHealth(): Promise<Health> {
  const res = await fetch("/api/health");
  if (!res.ok) {
    throw new Error("API unhealthy");
  }
  return (await res.json()) as Health;
}

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

const GENERIC_ERROR = "Something went wrong. Try again.";

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      ...init,
      credentials: "same-origin",
      headers: init.body ? { "Content-Type": "application/json" } : undefined,
    });
  } catch {
    throw new ApiError("Cannot reach the server. Check your connection and try again.", 0);
  }
  if (res.status === 204) {
    return undefined as T;
  }
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const message =
      data && typeof data === "object" && "error" in data && typeof data.error === "string"
        ? data.error
        : GENERIC_ERROR;
    throw new ApiError(message, res.status);
  }
  return data as T;
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  body: JSON.stringify(body),
});

export type Traits = Record<string, string>;
export type Theme = "light" | "dark" | "system";
export type Visibility = "public" | "private";

export type Preferences = {
  timezone: string;
  theme: Theme;
  layout: "auto" | "website" | "phone";
  languages: string[];
  genres: string[];
  reading_goal_unit: string | null;
  reading_goal_amount: number | null;
  notify_in_app: boolean;
  notify_email: boolean;
  notify_daily_reminder: boolean;
  notify_streak_at_risk: boolean;
  notify_achievements: boolean;
  reminder_time: string;
};

export type Stats = {
  placeholder: boolean;
  books_completed: number;
  current_streak: number;
  longest_streak: number;
  xp: number;
  achievements: string[];
  reading_history: string[];
};

export type Me = {
  user: { id: string; email: string | null; is_guest: boolean };
  profile: {
    username: string | null;
    bio: string;
    visibility: Visibility;
    onboarding_completed: boolean;
  };
  preferences: Preferences;
  avatar: { traits: Traits } | null;
  stats: Stats;
};

export type PublicProfile = {
  username: string;
  bio: string;
  genres: string[];
  avatar: { traits: Traits };
  stats: Stats;
};

export type Choice = { id: string; label: string };
export type Options = { genres: Choice[]; languages: Choice[]; reading_goal_units: Choice[] };
export type AvatarOptions = { traits: Record<string, string[]>; defaults: Traits };
export type Providers = { password: boolean; guest: boolean; google: boolean };

export const getProviders = () => request<Providers>("/auth/providers");
export const signUp = (email: string, password: string) =>
  request<Me>("/auth/signup", json("POST", { email, password }));
export const signIn = (email: string, password: string) =>
  request<Me>("/auth/signin", json("POST", { email, password }));
export const startGuest = () => request<Me>("/auth/guest", { method: "POST" });
export const signOut = () => request<void>("/auth/signout", { method: "POST" });

export const getMe = () => request<Me>("/me");
export const getOptions = () => request<Options>("/options");
export const getAvatarOptions = () => request<AvatarOptions>("/avatar/options");
export const describeAvatar = (description: string) =>
  request<{ traits: Traits; source: "model" | "default" }>(
    "/avatar/describe",
    json("POST", { description }),
  );

export const patchProfile = (changes: {
  username?: string;
  bio?: string;
  visibility?: Visibility;
}) => request<Me>("/me/profile", json("PATCH", changes));
export const patchPreferences = (changes: Partial<Preferences>) =>
  request<Me>("/me/preferences", json("PATCH", changes));
export const putAvatar = (traits: Traits) =>
  request<Me>("/me/avatar", json("PUT", { traits }));
export const postOnboarding = (body: {
  username: string;
  bio: string;
  genres: string[];
  languages: string[];
  reading_goal_unit: string;
  reading_goal_amount: number;
  theme: Theme;
  timezone: string;
  avatar: Traits;
}) => request<Me>("/me/onboarding", json("POST", body));
export const deleteAccount = () =>
  request<void>("/me", json("DELETE", { confirm: "delete my account" }));
export const getPublicProfile = (username: string) =>
  request<PublicProfile>(`/profiles/${encodeURIComponent(username)}`);
