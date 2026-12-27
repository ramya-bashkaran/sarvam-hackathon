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
  createAdminClient: () => ({
    auth: {
      admin: {
        deleteUser: async (id: string) => {
          h.deleted.push(id);
          return { error: h.deleteError };
        },
      },
    },
  }),
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ getAll: () => h.cookies.map((name) => ({ name, value: "x" })), delete: (name: string) => h.removed.push(name) }),
}));

const { DELETE } = await import("@/app/api/account/delete/route");

beforeEach(() => {
  Object.assign(h, { reader: { id: "u1" }, deleted: [], deleteError: null, signOuts: 0, signOutFails: false, cookies: ["sb-abc-auth-token", "sb-abc-auth-token.0", "readora-next", "theme"], removed: [] });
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
    expect(h.removed).toEqual(["sb-abc-auth-token", "sb-abc-auth-token.0", "readora-next"]);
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
});
