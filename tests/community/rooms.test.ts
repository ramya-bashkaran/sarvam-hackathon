import { describe, expect, it } from "vitest";
import {
  formatTime,
  remainingSeconds,
  timerProgress,
  isAttendanceCounted,
} from "@/lib/community/rooms";

describe("Virtual Reading Rooms", () => {
  describe("Time Formatting", () => {
    it("formats standard sprint durations as mm:ss", () => {
      expect(formatTime(1500)).toBe("25:00");
      expect(formatTime(900)).toBe("15:00");
      expect(formatTime(2700)).toBe("45:00");
      expect(formatTime(3600)).toBe("60:00");
    });

    it("formats fractional, zero, and small seconds", () => {
      expect(formatTime(0)).toBe("00:00");
      expect(formatTime(5)).toBe("00:05");
      expect(formatTime(65)).toBe("01:05");
      expect(formatTime(65.8)).toBe("01:05");
    });

    it("clamps negative seconds to 00:00", () => {
      expect(formatTime(-10)).toBe("00:00");
    });
  });

  describe("Remaining Seconds & Progress", () => {
    it("computes remaining seconds accurately", () => {
      expect(remainingSeconds(1500, 0)).toBe(1500);
      expect(remainingSeconds(1500, 500)).toBe(1000);
      expect(remainingSeconds(1500, 1500)).toBe(0);
      expect(remainingSeconds(1500, 1600)).toBe(0); // Clamped
    });

    it("computes progress ratio from 0 to 1", () => {
      expect(timerProgress(0, 1500)).toBe(0);
      expect(timerProgress(750, 1500)).toBe(0.5);
      expect(timerProgress(1500, 1500)).toBe(1);
      expect(timerProgress(2000, 1500)).toBe(1); // Clamped
      expect(timerProgress(-10, 1500)).toBe(0);
      expect(timerProgress(100, 0)).toBe(1); // Edge case 0 target
    });
  });

  describe("Attendance Thresholds", () => {
    it("requires at least 50% attendance for a standard 25m sprint", () => {
      const target = 1500; // 25 mins
      expect(isAttendanceCounted(750, target)).toBe(true);
      expect(isAttendanceCounted(749, target)).toBe(false);
      expect(isAttendanceCounted(1500, target)).toBe(true);
      expect(isAttendanceCounted(0, target)).toBe(false);
    });

    it("enforces minimum 300 seconds threshold for shorter sprints", () => {
      const target = 300; // 5 mins
      expect(isAttendanceCounted(300, target)).toBe(true);
      expect(isAttendanceCounted(299, target)).toBe(false);
    });
  });

  describe("Pause & Resume Segment Math", () => {
    it("accurately sums elapsed seconds across multiple paused segments", () => {
      // Simulate:
      // Start at t=0, pause at t=300 (segment 1 = 300s)
      // Resume at t=500, pause at t=800 (segment 2 = 300s, total = 600s)
      // Resume at t=1000, complete at t=1400 (segment 3 = 400s, total = 1000s)

      let elapsedBeforePause = 0;
      let startedAt = 0;
      let resumedAt: number | null = null;

      // Start
      startedAt = 0;

      // Pause at t=300
      let now = 300;
      let currSegment = now - (resumedAt ?? startedAt);
      elapsedBeforePause += currSegment;
      expect(elapsedBeforePause).toBe(300);

      // Resume at t=500
      now = 500;
      resumedAt = now;

      // Pause at t=800
      now = 800;
      currSegment = now - (resumedAt ?? startedAt);
      elapsedBeforePause += currSegment;
      expect(elapsedBeforePause).toBe(600);

      // Resume at t=1000
      now = 1000;
      resumedAt = now;

      // Check current elapsed at t=1200
      now = 1200;
      const totalElapsedAt1200 = elapsedBeforePause + (now - (resumedAt ?? startedAt));
      expect(totalElapsedAt1200).toBe(800);

      // Complete at t=1400
      now = 1400;
      const totalElapsedFinal = elapsedBeforePause + (now - (resumedAt ?? startedAt));
      expect(totalElapsedFinal).toBe(1000);
      expect(remainingSeconds(1500, totalElapsedFinal)).toBe(500);
    });
  });
});
