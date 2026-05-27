-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_OmrUpload" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "examId" TEXT NOT NULL,
    "facultyId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT NOT NULL DEFAULT 'PROCESSING',
    CONSTRAINT "OmrUpload_examId_fkey" FOREIGN KEY ("examId") REFERENCES "Exam" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "OmrUpload_facultyId_fkey" FOREIGN KEY ("facultyId") REFERENCES "FacultyProfile" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_OmrUpload" ("createdAt", "examId", "facultyId", "id", "status") SELECT "createdAt", "examId", "facultyId", "id", "status" FROM "OmrUpload";
DROP TABLE "OmrUpload";
ALTER TABLE "new_OmrUpload" RENAME TO "OmrUpload";
CREATE INDEX "OmrUpload_examId_idx" ON "OmrUpload"("examId");
CREATE INDEX "OmrUpload_facultyId_idx" ON "OmrUpload"("facultyId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
