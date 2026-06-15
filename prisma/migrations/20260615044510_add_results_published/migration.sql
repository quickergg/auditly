-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Exam" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "classId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "instructions" TEXT NOT NULL DEFAULT '',
    "totalItems" INTEGER NOT NULL DEFAULT 75,
    "passingPercent" INTEGER NOT NULL DEFAULT 75,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resultsPublished" BOOLEAN NOT NULL DEFAULT false,
    "resultsPublishedAt" DATETIME,
    "publishedById" TEXT,
    CONSTRAINT "Exam_classId_fkey" FOREIGN KEY ("classId") REFERENCES "Class" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Exam_publishedById_fkey" FOREIGN KEY ("publishedById") REFERENCES "FacultyProfile" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Exam" ("classId", "createdAt", "id", "instructions", "passingPercent", "status", "title", "totalItems") SELECT "classId", "createdAt", "id", "instructions", "passingPercent", "status", "title", "totalItems" FROM "Exam";
DROP TABLE "Exam";
ALTER TABLE "new_Exam" RENAME TO "Exam";
CREATE INDEX "Exam_classId_idx" ON "Exam"("classId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
