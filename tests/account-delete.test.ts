// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  reader: null as null | { id: string },
  deleted: [] as string[],
  deleteError: null as Error | null,
  signOuts: 0,
  signOutFails: false,
  cookies: [] as string[],
  removed: [] as string[],
  noKey: false,
  audioFails: false,
  voiceFails: false,
  steps: [] as string[],
}));

vi.mock("@/lib/supabase/server", () => ({
  getReader: async () => ({
    reader: h.reader,
    supabase: {
      auth: {
        signOut: async () => {
          h.signOuts += 1;
          if (h.signOutFails) throw new Error("User from sub claim in JWT does not exist");
          return { error: null };
        },
      },
    },
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => {
    if (h.noKey) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set.");
    return { from: (table: string) => ({ delete: () => ({ eq: async (column: string, id: string) => (h.steps.push(`${table} by ${column} of ${id}`), { error: null }) }) }), auth: {
      admin: {
        deleteUser: async (id: string) => {
          h.deleted.push(id);
          h.steps.push("account");
          return { error: h.deleteError };
        },
      },
    } };
  },
}));
vi.mock("@/lib/supabase/audio", () => ({
  removeAudio: async (_admin: unknown, id: string) => {
    h.steps.push(`audio of ${id}`);
    if (h.audioFails) throw new Error("storage is down");
  },
}));
vi.mock("@/lib/loved/remove", () => ({
  removeLovedVoice: async (_admin: unknown, id: string) => {
    if (h.voiceFails) throw new Error("Sarvam is down");
    h.steps.push(`voice of ${id}`);
  },
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ getAll: () => h.cookies.map((name) => ({ name, value: "x" })), delete: (cookie: string | { name: string; path: string }) => h.removed.push(typeof cookie === "string" ? cookie : cookie.name + cookie.path) }),
}));

const { DELETE } = await import("@/app/api/account/delete/route");

beforeEach(() => {
  Object.assign(h, { reader: { id: "u1" }, deleted: [], deleteError: null, signOuts: 0, signOutFails: false, cookies: ["sb-abc-auth-token", "sb-abc-auth-token.0", "readora-next", "theme"], removed: [], noKey: false, audioFails: false, voiceFails: false, steps: [] });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("DELETE /api/account/delete", () => {
  it("refuses a signed-out visitor and deletes nothing", async () => {
    h.reader = null;
    const response = await DELETE();
    expect(response.status).toBe(401);
    expect(h.deleted).toEqual([]);
    expect(h.removed).toEqual([]);
  });

  it("deletes only the signed-in reader and clears the auth cookies", async () => {
    const response = await DELETE();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ deleted: true });
    expect(h.deleted).toEqual(["u1"]);
    expect(h.signOuts).toBe(1);
    expect(h.removed).toEqual(["sb-abc-auth-token", "sb-abc-auth-token.0", "readora-next", "readora-drive/library"]);
  });

  it("still clears the cookies when signing out fails after the account is gone", async () => {
    h.signOutFails = true;
    const response = await DELETE();
    expect(response.status).toBe(200);
    expect(h.removed).toContain("sb-abc-auth-token");
  });

  it("keeps the session and says nothing about the cause when deletion fails", async () => {
    h.deleteError = new Error("database host db.internal refused the connection");
    const response = await DELETE();
    const text = await response.text();
    expect(response.status).toBe(500);
    expect(text).not.toContain("db.internal");
    expect(h.signOuts).toBe(0);
    expect(h.removed).toEqual([]);
  });

  it("removes the reader's copied voice and audio before the account", async () => {
    await DELETE();
    expect(h.steps).toEqual(["voice of u1", "audio of u1", "group_books by added_by of u1", "account"]);
  });

  it("keeps the account when the audio can't be removed, so the reader can try again", async () => {
    h.audioFails = true;
    expect((await DELETE()).status).toBe(500);
    expect(h.deleted).toEqual([]);
    expect(h.removed).toEqual([]);
  });

  it("keeps the account when the copied voice can't be deleted at Sarvam", async () => {
    h.voiceFails = true;
    expect((await DELETE()).status).toBe(500);
    expect(h.steps).toEqual([]);
  });

  it("removes nothing when the server has no key", async () => {
    h.noKey = true;
    expect((await DELETE()).status).toBe(500);
    expect(h.steps).toEqual([]);
  });
});
