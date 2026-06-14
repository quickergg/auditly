/*
  Warnings:

  - Added the required column `updatedAt` to the `Question` table without a default value. This is not possible if the table is not empty.

*/
-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Question" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "examId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "prompt" TEXT NOT NULL,
    "choiceA" TEXT NOT NULL,
    "choiceB" TEXT NOT NULL,
    "choiceC" TEXT NOT NULL,
    "choiceD" TEXT NOT NULL,
    "choiceE" TEXT NOT NULL,
    "correctChoice" TEXT NOT NULL,
    "topic" TEXT,
    "choicesMeta" TEXT,
    "aiDifficulty" TEXT,
    "aiCognitiveLevel" TEXT,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Question_examId_fkey" FOREIGN KEY ("examId") REFERENCES "Exam" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Question" ("aiCognitiveLevel", "aiDifficulty", "choiceA", "choiceB", "choiceC", "choiceD", "choiceE", "choicesMeta", "correctChoice", "examId", "id", "number", "prompt", "topic", "updatedAt") SELECT "aiCognitiveLevel", "aiDifficulty", "choiceA", "choiceB", "choiceC", "choiceD", "choiceE", "choicesMeta", "correctChoice", "examId", "id", "number", "prompt", "topic", CURRENT_TIMESTAMP FROM "Question";
DROP TABLE "Question";
ALTER TABLE "new_Question" RENAME TO "Question";
CREATE UNIQUE INDEX "Question_examId_number_key" ON "Question"("examId", "number");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
