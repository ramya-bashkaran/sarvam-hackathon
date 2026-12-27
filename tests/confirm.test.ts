// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  open: null as null | string,
  arrives: "guest" as string,
  pass: "google-pass" as string | null,
  restored: [] as unknown[],
  cookies: [] as { name: string; value: string; path?: string; maxAge?: number }[],
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getClaims: async () => ({ data: h.open ? { claims: { sub: h.open } } : null }),
      getSession: async () => ({ data: { session: h.open ? { access_token: `a-${h.open}`, refresh_token: `r-${h.open}` } : null } }),
      exchangeCodeForSession: async (code: string) => {
        if (code === "bad") return { data: { session: null, user: null }, error: new Error("bad code") };
        h.open = h.arrives;
        return { data: { user: { id: h.arrives }, session: { provider_token: h.pass } }, error: null };
      },
      refreshSession: async () => ({ data: { user: { id: h.open, user_metadata: {} } } }),
      signOut: async () => { h.open = null; },
      setSession: async (session: { access_token: string }) => { h.restored.push(session); h.open = session.access_token.slice(2); },
    },
  }),
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ delete: () => undefined, set: (name: string, value: string, options: object) => h.cookies.push({ name, value, ...options }) }),
}));

const { GET } = await import("@/app/auth/confirm/route");
const visit = async (query: string, next?: string) => {
  const request = new NextRequest(`https://readora.example/auth/confirm?${query}`, { headers: next ? { cookie: `readora-next=${encodeURIComponent(next)}` } : {} });
  return (await GET(request)).headers.get("location");
};
const DRIVE = "/library?drive=1";

beforeEach(() => Object.assign(h, { open: "guest", arrives: "guest", pass: "google-pass", restored: [], cookies: [] }));

describe("coming back from Google with Drive", () => {
  it("opens the Drive window again and hands over the pass, only to the Library page", async () => {
    expect(await visit("code=good", DRIVE)).toBe(DRIVE);
    expect(h.open).toBe("guest");
    expect(h.cookies).toEqual([{ name: "readora-drive", value: "google-pass", path: "/library", maxAge: 3000, sameSite: "strict", secure: true }]);
  });

  it("puts a reader back in their own library when they picked another Google account", async () => {
    h.arrives = "someone-else";
    expect(await visit("code=good", DRIVE)).toBe("/library?drive=other");
    expect(h.restored).toEqual([{ access_token: "a-guest", refresh_token: "r-guest" }]);
    expect(h.open).toBe("guest");
    expect(h.cookies).toEqual([]);
  });

  it.each([
    ["error=server_error&error_code=identity_already_exists", "/library?drive=taken"],
    ["error=access_denied", "/library?drive=cancelled"],
    ["code=bad", "/library?drive=expired"],
  ])("keeps the library open after %s", async (query, page) => {
    expect(await visit(query, DRIVE)).toBe(page);
    expect(h.open).toBe("guest");
    expect(h.cookies).toEqual([]);
  });
});

describe("coming back from Google without Drive", () => {
  it("signs in, and never keeps Google's pass", async () => {
    h.open = null;
    expect(await visit("code=good")).toBe("/home");
    expect(h.cookies).toEqual([]);
  });

  it("still sends a guest who added Google in Profile back there", async () => {
    expect(await visit("error=server_error&error_code=identity_already_exists", "/profile")).toBe("/profile?link=taken#account");
  });
});
