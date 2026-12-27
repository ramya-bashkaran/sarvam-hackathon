import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { removeAudio } from "@/lib/supabase/audio";

/** A small copy of the two tables and the file storage. */
function store(buckets: Record<string, string[]>, shared: string[] = [], broken = false) {
  const files: Record<string, string[]> = { "whatsapp-voice": [], ...buckets };
  const batches: number[] = [];
  const rows: string[] = [];
  const admin = {
    from: (table: string) => ({
      select: () => ({ eq: () => ({ is: async () => ({ data: shared.map((id) => ({ id })), error: null }) }) }),
      delete: () => ({ eq: async (_column: string, reader: string) => { rows.push(`${table} of ${reader}`); return { data: null, error: null }; } }),
    }),
    storage: {
      from: (bucket: string) => ({
        list: async (path: string, { limit, offset }: { limit: number; offset: number }) => {
          const inside = files[bucket].filter((file) => file.startsWith(`${path}/`)).map((file) => file.slice(path.length + 1).split("/")[0]);
          return { data: [...new Set(inside)].slice(offset, offset + limit).map((name) => ({ name })), error: null };
        },
        remove: async (paths: string[]) => {
          if (broken) return { data: null, error: { message: "storage is down" } };
          batches.push(paths.length);
          files[bucket] = files[bucket].filter((file) => !paths.includes(file));
          return { data: [], error: null };
        },
      }),
    },
  };
  return { admin: admin as unknown as SupabaseClient, files, batches, rows };
}

describe("removing a reader's audio", () => {
  it("removes theirs and nobody else's", async () => {
    const s = store({ podcasts: ["me/p1/0.mp3", "me/p1/1.mp3", "you/p2/0.mp3"], narrations: ["me/n1/0.mp3", "mean/n2/0.mp3"] });
    await removeAudio(s.admin, "me");
    expect(s.files).toEqual({ podcasts: ["you/p2/0.mp3"], narrations: ["mean/n2/0.mp3"], "whatsapp-voice": [] });
    expect(s.rows).toEqual(["podcasts of me", "narrations of me"]);
  });

  it("removes their WhatsApp voice replies and nobody else's", async () => {
    const s = store({ podcasts: [], narrations: [], "whatsapp-voice": ["me/SM1.mp3", "me/SM2.mp3", "mean/SM3.mp3"] });
    await removeAudio(s.admin, "me");
    expect(s.files["whatsapp-voice"]).toEqual(["mean/SM3.mp3"]);
  });

  it("keeps audio the team shared with everyone", async () => {
    const s = store({ podcasts: [], narrations: ["me/shared/0.mp3", "me/mine/0.mp3"] }, ["shared"]);
    await removeAudio(s.admin, "me");
    expect(s.files.narrations).toEqual(["me/shared/0.mp3"]);
  });

  it("removes more files than Supabase takes at once", async () => {
    const s = store({ podcasts: [], narrations: Array.from({ length: 2300 }, (_, clip) => `me/n1/${clip}.mp3`) });
    await removeAudio(s.admin, "me");
    expect(s.files.narrations).toEqual([]);
    expect(s.batches).toEqual([1000, 1000, 300]);
  });

  it("says so when the files can't be removed", async () => {
    const s = store({ podcasts: ["me/p1/0.mp3"], narrations: [] }, [], true);
    await expect(removeAudio(s.admin, "me")).rejects.toThrow("storage is down");
  });
});
