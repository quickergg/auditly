import { prisma } from "@/lib/db";
import { computeNextRunAt } from "./computeNextRunAt";
import type { ReportFrequency } from "@/lib/admin/reports/scheduledReports";

const LOCK_ID    = "scheduled-reports";
const BATCH_SIZE = 50;

export async function processDueScheduledReports(): Promise<void> {
  const now = new Date();

  // Atomic lock acquisition — 1 = we won, 0 = another instance holds it
  const claimed = await prisma.$executeRaw`
    INSERT INTO SchedulerLock (id, lockedAt)
    VALUES (${LOCK_ID}, ${now})
    ON CONFLICT(id) DO UPDATE SET lockedAt = excluded.lockedAt
    WHERE SchedulerLock.lockedAt <= datetime('now', '-60 seconds')
  `;

  if (claimed === 0) return;

  const due = await prisma.scheduledReport.findMany({
    where:   { isActive: true, nextRunAt: { lte: now } },
    orderBy: { nextRunAt: "asc" },
    take:    BATCH_SIZE,
  });

  for (const schedule of due) {
    try {
      const nextRunAt = computeNextRunAt(schedule.frequency as ReportFrequency, now);

      const params = new URLSearchParams({ format: schedule.format, id: schedule.entityId });
      if (schedule.academicYear) params.set("ay", schedule.academicYear);
      const downloadUrl = `/api/admin/reports/${schedule.entityType}/generate?${params}`;

      await prisma.$transaction([
        prisma.scheduledReport.update({
          where: { id: schedule.id },
          data: {
            lastRunAt: now,
            lastError: null,
            isActive:  nextRunAt !== null,
            nextRunAt: nextRunAt,
          },
        }),
        prisma.notification.create({
          data: {
            userId:    schedule.createdById,
            type:      "SCHEDULED_REPORT_READY",
            dedupeKey: `${schedule.id}:${schedule.nextRunAt!.toISOString()}`,
            payload:   JSON.stringify({
              scheduleId:   schedule.id,
              entityType:   schedule.entityType,
              entityId:     schedule.entityId,
              format:       schedule.format,
              academicYear: schedule.academicYear ?? null,
              scheduledAt:  now.toISOString(),
              downloadUrl,
            }),
          },
        }),
      ]).catch((err: unknown) => {
        if ((err as { code?: string }).code !== "P2002") throw err;
        // P2002 = dedupeKey conflict — notification already exists for this run slot
      });

    } catch (err) {
      await prisma.scheduledReport.update({
        where: { id: schedule.id },
        data: {
          lastError: err instanceof Error ? err.message.slice(0, 500) : "Unknown error",
        },
      }).catch(() => {});
      console.error(`[scheduler] schedule ${schedule.id} failed:`, err);
    }
  }
}
