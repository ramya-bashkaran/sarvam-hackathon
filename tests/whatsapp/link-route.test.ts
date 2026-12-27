// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  reader: null as null | { id: string; isGuest: boolean },
  rpcResult: { data: "AB12CD34" as unknown, error: null as null | { message: string } },
  deleteError: null as null | { message: string },
  rpcCalls: [] as string[],
  deleted: [] as [string, string, string][],
}));

vi.mock("@/lib/supabase/server", () => ({
  getReader: async () => ({
    reader: h.reader,
    supabase: {
      rpc: async (name: string) => (h.rpcCalls.push(name), h.rpcResult),
      from: (table: string) => ({
        delete: () => ({
          eq: async (column: string, value: string) => (h.deleted.push([table, column, value]), { error: h.deleteError }),
        }),
      }),
    },
  }),
}));

const { POST, DELETE } = await import("@/app/api/whatsapp/link/route");

beforeEach(() => {
  Object.assign(h, {
    reader: { id: "u1", isGuest: false },
    rpcResult: { data: "AB12CD34", error: null },
    deleteError: null,
    rpcCalls: [],
    deleted: [],
  });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("making a WhatsApp code", () => {
  it("gives a signed-in reader a code", async () => {
    const response = await POST();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ code: "AB12CD34" });
    expect(h.rpcCalls).toEqual(["make_whatsapp_code"]);
  });
  it("asks the database for a fresh code every time, which replaces the older one", async () => {
    await POST();
    await POST();
    expect(h.rpcCalls).toEqual(["make_whatsapp_code", "make_whatsapp_code"]);
  });
  it("refuses a signed-out visitor", async () => {
    h.reader = null;
    expect((await POST()).status).toBe(401);
    expect(h.rpcCalls).toEqual([]);
  });
  it("gives a guest a code too", async () => {
    h.reader = { id: "g1", isGuest: true };
    expect((await POST()).status).toBe(200);
    expect(h.rpcCalls).toEqual(["make_whatsapp_code"]);
  });
  it("gives a plain message when the database fails", async () => {
    h.rpcResult = { data: null, error: { message: "connection string leaked" } };
    const response = await POST();
    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toContain("leaked");
  });
});

describe("unlinking WhatsApp", () => {
  it("removes only the signed-in reader's own link", async () => {
    const response = await DELETE();
    expect(response.status).toBe(200);
    expect(h.deleted).toEqual([["whatsapp_links", "user_id", "u1"]]);
  });
  it("refuses a signed-out visitor", async () => {
    h.reader = null;
    expect((await DELETE()).status).toBe(401);
    expect(h.deleted).toEqual([]);
  });
  it("gives a plain message when the database fails", async () => {
    h.deleteError = { message: "secret detail" };
    const response = await DELETE();
    expect(response.status).toBe(500);
    expect(JSON.stringify(await response.json())).not.toContain("secret");
  });
});
