import { vi, describe, it, expect, beforeEach } from "vitest";
import type { PrismaClient } from "@prisma/client";

const mockExam = {
  title: "Midterm",
  totalItems: 50,
  passingPercent: 75,
  publishedAt: null,
  class: {
    name: "BSA-4A",
    code: "BSA4A-2025",
    academicYear: { label: "2025-2026" },
    faculty: { firstName: "Jane", lastName: "Santos" },
  },
};

const mockAttempts = [
  {
    student: { studentNumber: "2021-0001", firstName: "Alice", lastName: "Reyes", yearLevel: 4 },
    score: 40,
    percent: 80,
    passed: true,
  },
];

const mockQuestions = [
  {
    number: 1,
    topic: "Taxation",
    aiDifficulty: "Medium",
    attemptAnswers: [{ isCorrect: true }, { isCorrect: false }],
  },
];

function makeMockPrisma() {
  return {
    exam: {
      findUniqueOrThrow: vi.fn().mockResolvedValue(mockExam),
    },
    examAttempt: {
      findMany: vi.fn().mockResolvedValue(mockAttempts),
    },
    question: {
      findMany: vi.fn().mockResolvedValue(mockQuestions),
    },
  } as unknown as PrismaClient;
}

describe("buildExamReport()", () => {
  let prisma: PrismaClient;

  beforeEach(() => {
    prisma = makeMockPrisma();
  });

  it("returns an ExamReportData with meta, raw, and analytics fields", async () => {
    const { buildExamReport } = await import("@/lib/admin/reports/builders/buildExamReport");
    const result = await buildExamReport("exam-1", { generatedBy: "admin@school.edu", academicYear: "2025-2026" }, prisma);
    expect(result.meta.generatedBy).toBe("admin@school.edu");
    expect(result.meta.generatedAt).toBeInstanceOf(Date);
    expect(result.raw.exam.title).toBe("Midterm");
    expect(result.analytics.stats.attemptCount).toBe(1);
  });

  it("queries prisma.exam.findUniqueOrThrow with the given examId", async () => {
    const { buildExamReport } = await import("@/lib/admin/reports/builders/buildExamReport");
    await buildExamReport("exam-xyz", { generatedBy: "admin@school.edu", academicYear: null }, prisma);
    expect((prisma.exam.findUniqueOrThrow as ReturnType<typeof vi.fn>)).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "exam-xyz" } })
    );
  });

  it("normalizes questions into correctCount and totalAnswers", async () => {
    const { buildExamReport } = await import("@/lib/admin/reports/builders/buildExamReport");
    const result = await buildExamReport("exam-1", { generatedBy: "admin@school.edu", academicYear: null }, prisma);
    expect(result.raw.questions[0].correctCount).toBe(1);
    expect(result.raw.questions[0].totalAnswers).toBe(2);
  });

  it("computes difficultyIndex in analytics for each question", async () => {
    const { buildExamReport } = await import("@/lib/admin/reports/builders/buildExamReport");
    const result = await buildExamReport("exam-1", { generatedBy: "admin@school.edu", academicYear: null }, prisma);
    expect(result.analytics.perQuestion[0].difficultyIndex).toBeCloseTo(0.5);
  });
});
