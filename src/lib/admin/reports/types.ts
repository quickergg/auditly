// ─── Shared ──────────────────────────────────────────────────────────────────

export type InsightBadge = "Strong" | "Satisfactory" | "At Risk" | "Needs Review";

export interface ReportMeta {
  generatedAt: Date;
  generatedBy: string;         // actorEmail — written to AuditLog
  academicYear: string | null; // "2025-2026" or null (all years)
}

export interface StudentSummary {
  studentNumber: string;
  firstName: string;
  lastName: string;
  yearLevel: number;
}

export interface BufferResult {
  buffer: Buffer;
  contentType: string;
  filename: string;
}

// ─── Raw layer (DB-shaped; no computed analytics) ────────────────────────────

export interface ExamRaw {
  exam: {
    title: string;
    totalItems: number;
    passingPercent: number;
    publishedAt: Date | null;
    class: { name: string; code: string; academicYear: string };
    faculty: { firstName: string; lastName: string };
  };
  attempts: {
    student: StudentSummary;
    score: number | null;
    percent: number | null;
    passed: boolean | null;
  }[];
  questions: {
    number: number;
    topic: string | null;
    aiDifficulty: string | null;
    // counted at fetch time from AttemptAnswer rows; not analytics
    correctCount: number;
    totalAnswers: number;
  }[];
}

export interface ClassRaw {
  class: {
    name: string;
    code: string;
    academicYear: string;
    faculty: { firstName: string; lastName: string };
  };
  students: StudentSummary[];
  exams: { id: string; title: string; passingPercent: number }[];
  // studentNumber is normalized from Prisma studentId inside normalizeClassRaw()
  attempts: {
    studentNumber: string;
    examId: string;
    percent: number | null;
    passed: boolean | null;
  }[];
}

export interface StudentRaw {
  student: StudentSummary & { email: string };
  attempts: {
    percent: number | null;
    passed: boolean | null;
    enteredAt: Date | null;
    exam: { title: string; class: string; passingPercent: number };
  }[];
}

// ─── Analytics layer (pure functions of raw; no Prisma) ──────────────────────

export interface ExamAnalytics {
  stats: {
    attemptCount: number;
    passCount: number;
    failCount: number;
    avgPercent: number | null;
    passRate: number | null; // 0–100
  };
  perAttempt: { studentNumber: string; insightBadge: InsightBadge | null }[];
  perQuestion: { number: number; difficultyIndex: number }[]; // correctCount / totalAnswers
}

export interface ClassAnalytics {
  classStats: {
    totalStudents: number;
    totalExams: number;
    overallPassRate: number | null;
    overallAvgPercent: number | null;
  };
  perExam: { id: string; passRate: number | null; avgPercent: number | null }[];
  perStudent: { studentNumber: string; avgPercent: number | null; passCount: number }[];
}

export interface StudentAnalytics {
  stats: {
    totalAttempts: number;
    passCount: number;
    failCount: number;
    avgPercent: number | null;
  };
  // Linear regression slope over chronological percent sequence.
  // "insufficient_data" when fewer than 3 submitted attempts exist.
  trend: "improving" | "stable" | "declining" | "insufficient_data";
}

// ─── Combined report types ────────────────────────────────────────────────────

export interface ExamReportData    { meta: ReportMeta; raw: ExamRaw;    analytics: ExamAnalytics }
export interface ClassReportData   { meta: ReportMeta; raw: ClassRaw;   analytics: ClassAnalytics }
export interface StudentReportData { meta: ReportMeta; raw: StudentRaw; analytics: StudentAnalytics }

export type ReportData = ExamReportData | ClassReportData | StudentReportData;
export type ReportType = "exam" | "class" | "student";
export type OutputFormat = "pdf" | "excel";
