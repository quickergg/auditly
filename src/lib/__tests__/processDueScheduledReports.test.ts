import { vi, describe, it, expect, beforeEach } from "vitest";

vi.mock("@/lib/db", () => ({
  prisma: {
    $executeRaw:     vi.fn(),
    $transaction:    vi.fn(),
    scheduledReport: { findMany: vi.fn(), update: vi.fn() },
    notification:    { create: vi.fn() },
  },
}));

import { processDueScheduledReports } from "@/lib/admin/reports/scheduler/processDueScheduledReports";
import { prisma } from "@/lib/db";

const mockSchedule = {
  id:           "sched-1",
  entityType:   "exam",
  entityId:     "exam-abc",
  format:       "pdf",
  academicYear: null,
  frequency:    "DAILY",
  nextRunAt:    new Date("2026-06-15T10:00:00.000Z"), // in the past
  createdById:  "user-1",
};

beforeEach(() => {
  vi.clearAllMocks();
  // Default: lock acquired, no due schedules
  vi.mocked(prisma.$executeRaw).mockResolvedValue(1);
  vi.mocked(prisma.scheduledReport.findMany).mockResolvedValue([]);
  vi.mocked(prisma.$transaction).mockResolvedValue([undefined, undefined]);
  vi.mocked(prisma.scheduledReport.update).mockResolvedValue({} as never);
});

describe("processDueScheduledReports()", () => {
  describe("lock acquisition", () => {
    it("returns early without querying schedules when lock is not acquired", async () => {
      vi.mocked(prisma.$executeRaw).mockResolvedValue(0);

      await processDueScheduledReports();

      expect(prisma.scheduledReport.findMany).not.toHaveBeenCalled();
    });

    it("proceeds to query schedules when lock is acquired", async () => {
      await processDueScheduledReports();

      expect(prisma.scheduledReport.findMany).toHaveBeenCalledOnce();
    });
  });

  describe("schedule processing", () => {
    it("calls $transaction with update and notification when a due schedule is found", async () => {
      vi.mocked(prisma.scheduledReport.findMany).mockResolvedValue([mockSchedule] as never);

      await processDueScheduledReports();

      expect(prisma.$transaction).toHaveBeenCalledOnce();
      expect(prisma.scheduledReport.update).toHaveBeenCalledOnce();
      expect(prisma.notification.create).toHaveBeenCalledOnce();
    });

    it("sets isActive=false and nextRunAt=null for a ONCE schedule", async () => {
      const onceSchedule = { ...mockSchedule, frequency: "ONCE" };
      vi.mocked(prisma.scheduledReport.findMany).mockResolvedValue([onceSchedule] as never);

      await processDueScheduledReports();

      expect(prisma.scheduledReport.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ isActive: false, nextRunAt: null }),
        })
      );
    });

    it("sets isActive=true and a future nextRunAt for a DAILY schedule", async () => {
      vi.mocked(prisma.scheduledReport.findMany).mockResolvedValue([mockSchedule] as never);

      await processDueScheduledReports();

      const updateCall = vi.mocked(prisma.scheduledReport.update).mock.calls[0][0];
      expect(updateCall.data.isActive).toBe(true);
      expect(updateCall.data.nextRunAt).toBeInstanceOf(Date);
    });

    it("uses the original nextRunAt as the dedupeKey prefix", async () => {
      vi.mocked(prisma.scheduledReport.findMany).mockResolvedValue([mockSchedule] as never);

      await processDueScheduledReports();

      const createCall = vi.mocked(prisma.notification.create).mock.calls[0][0];
      expect(createCall.data.dedupeKey).toContain("sched-1");
      expect(createCall.data.dedupeKey).toContain(mockSchedule.nextRunAt.toISOString());
    });

    it("constructs a download URL with entityType and entityId", async () => {
      vi.mocked(prisma.scheduledReport.findMany).mockResolvedValue([mockSchedule] as never);

      await processDueScheduledReports();

      const createCall = vi.mocked(prisma.notification.create).mock.calls[0][0];
      const payload = JSON.parse(createCall.data.payload);
      expect(payload.downloadUrl).toContain("/api/admin/reports/exam/generate");
      expect(payload.downloadUrl).toContain("id=exam-abc");
    });

    it("includes academicYear in the download URL when present", async () => {
      const scheduleWithAY = { ...mockSchedule, academicYear: "2025-2026" };
      vi.mocked(prisma.scheduledReport.findMany).mockResolvedValue([scheduleWithAY] as never);

      await processDueScheduledReports();

      const createCall = vi.mocked(prisma.notification.create).mock.calls[0][0];
      const payload = JSON.parse(createCall.data.payload);
      expect(payload.downloadUrl).toContain("ay=2025-2026");
    });
  });

  describe("error handling", () => {
    it("records lastError when $transaction throws a non-P2002 error", async () => {
      vi.mocked(prisma.scheduledReport.findMany).mockResolvedValue([mockSchedule] as never);
      vi.mocked(prisma.$transaction).mockRejectedValueOnce(new Error("DB connection lost"));

      await processDueScheduledReports();

      // The advancement call sets lastError: null (clearing it).
      // The error-recording call sets lastError to a string.
      // Use typeof === "string" to find only the error-recording call.
      const calls = vi.mocked(prisma.scheduledReport.update).mock.calls;
      const errorCall = calls.find((c) => typeof c[0].data.lastError === "string");
      expect(errorCall?.[0].data.lastError).toBe("DB connection lost");
    });

    it("does not record lastError when $transaction throws P2002 (dedupeKey conflict)", async () => {
      vi.mocked(prisma.scheduledReport.findMany).mockResolvedValue([mockSchedule] as never);
      const p2002 = Object.assign(new Error("Unique constraint"), { code: "P2002" });
      vi.mocked(prisma.$transaction).mockRejectedValueOnce(p2002);

      await processDueScheduledReports();

      // P2002 is swallowed — no error-recording update should be made
      const calls = vi.mocked(prisma.scheduledReport.update).mock.calls;
      const errorCall = calls.find((c) => typeof c[0].data.lastError === "string");
      expect(errorCall).toBeUndefined();
    });

    it("continues processing remaining schedules after one fails", async () => {
      const scheduleA = { ...mockSchedule, id: "sched-a" };
      const scheduleB = { ...mockSchedule, id: "sched-b" };
      vi.mocked(prisma.scheduledReport.findMany).mockResolvedValue([scheduleA, scheduleB] as never);
      // First schedule fails, second succeeds
      vi.mocked(prisma.$transaction)
        .mockRejectedValueOnce(new Error("fail"))
        .mockResolvedValueOnce([undefined, undefined]);

      await processDueScheduledReports();

      expect(prisma.$transaction).toHaveBeenCalledTimes(2);
    });
  });
});
