-- CreateTable
CREATE TABLE "OmrUpload" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "examId" TEXT NOT NULL,
    "facultyId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT NOT NULL,
    CONSTRAINT "OmrUpload_examId_fkey" FOREIGN KEY ("examId") REFERENCES "Exam" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "OmrUpload_facultyId_fkey" FOREIGN KEY ("facultyId") REFERENCES "FacultyProfile" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "OmrSheet" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "uploadId" TEXT NOT NULL,
    "imageStoragePath" TEXT NOT NULL,
    "detectedStudentNo" TEXT,
    "detectedName" TEXT,
    "ocrConfidence" REAL,
    "matchedStudentId" TEXT,
    "matchStatus" TEXT NOT NULL,
    "rawAnswers" TEXT NOT NULL,
    "bubbleIssues" TEXT,
    "savedAttemptId" TEXT,
    "processingError" TEXT,
    CONSTRAINT "OmrSheet_uploadId_fkey" FOREIGN KEY ("uploadId") REFERENCES "OmrUpload" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "OmrUpload_examId_idx" ON "OmrUpload"("examId");

-- CreateIndex
CREATE INDEX "OmrSheet_uploadId_idx" ON "OmrSheet"("uploadId");
