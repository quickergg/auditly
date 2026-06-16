-- AlterTable: add dedupeKey to Notification
ALTER TABLE "Notification" ADD COLUMN "dedupeKey" TEXT;

-- CreateUniqueIndex on Notification.dedupeKey
CREATE UNIQUE INDEX "Notification_dedupeKey_key" ON "Notification"("dedupeKey");

-- CreateTable: ScheduledReport
CREATE TABLE "ScheduledReport" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "academicYear" TEXT,
    "frequency" TEXT NOT NULL,
    "nextRunAt" DATETIME,
    "lastRunAt" DATETIME,
    "lastError" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ScheduledReport_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable: SchedulerLock
CREATE TABLE "SchedulerLock" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "lockedAt" DATETIME NOT NULL
);

-- CreateIndex on ScheduledReport
CREATE INDEX "ScheduledReport_isActive_nextRunAt_idx" ON "ScheduledReport"("isActive", "nextRunAt");

-- CreateIndex on ScheduledReport
CREATE INDEX "ScheduledReport_createdById_idx" ON "ScheduledReport"("createdById");

-- CreateIndex on ScheduledReport
CREATE INDEX "ScheduledReport_entityType_entityId_idx" ON "ScheduledReport"("entityType", "entityId");
