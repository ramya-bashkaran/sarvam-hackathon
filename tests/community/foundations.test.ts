import { describe, expect, it } from "vitest";
import { isFullReader } from "@/lib/community/guard";
import { channelForChat, channelForRoom, channelForCompetition } from "@/lib/community/realtime";
import type { Reader } from "@/lib/supabase/server";

describe("Community Foundations", () => {
  describe("Reader Gating", () => {
    it("rejects null readers and guests", () => {
      expect(isFullReader(null)).toBe(false);

      const guest: Reader = { id: "00000000-0000-0000-0000-000000000001", isGuest: true, email: "" };
      expect(isFullReader(guest)).toBe(false);
    });

    it("accepts full authenticated readers", () => {
      const fullReader: Reader = { id: "00000000-0000-0000-0000-000000000002", isGuest: false, email: "asha@example.com" };
      expect(isFullReader(fullReader)).toBe(true);
    });
  });

  describe("Realtime Channels", () => {
    it("generates deterministic channel names", () => {
      expect(channelForChat("c-123")).toBe("community:chat:c-123");
      expect(channelForRoom("r-456")).toBe("community:room:r-456");
      expect(channelForCompetition("comp-789")).toBe("community:compete:comp-789");
    });
  });
});
