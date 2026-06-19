-- DropIndex on ScheduledReport
DROP INDEX IF EXISTS "ScheduledReport_entityType_entityId_idx";

-- DropIndex on ScheduledReport
DROP INDEX IF EXISTS "ScheduledReport_createdById_idx";

-- DropIndex on ScheduledReport
DROP INDEX IF EXISTS "ScheduledReport_isActive_nextRunAt_idx";

-- DropTable: ScheduledReport
DROP TABLE IF EXISTS "ScheduledReport";

-- DropTable: SchedulerLock
DROP TABLE IF EXISTS "SchedulerLock";

-- DropIndex on Notification.dedupeKey
DROP INDEX IF EXISTS "Notification_dedupeKey_key";

-- AlterTable: remove dedupeKey from Notification (SQLite workaround — recreate table)
PRAGMA foreign_keys=OFF;

CREATE TABLE "Notification_new" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "payload" TEXT NOT NULL,
    "readAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

INSERT INTO "Notification_new" ("id", "userId", "type", "payload", "readAt", "createdAt")
SELECT "id", "userId", "type", "payload", "readAt", "createdAt"
FROM "Notification";

DROP TABLE "Notification";

ALTER TABLE "Notification_new" RENAME TO "Notification";

-- RecreateIndex on Notification
CREATE INDEX "Notification_userId_readAt_idx" ON "Notification"("userId", "readAt");

PRAGMA foreign_keys=ON;
