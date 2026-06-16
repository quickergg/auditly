import { vi, describe, it, expect, beforeEach } from "vitest";
import type { PrismaClient } from "@prisma/client";

const mockClass = {
  name: "Auditing Theory",
  code: "AUDT-4A",
  faculty: { firstName: "Jane", lastName: "Santos" },
  academicYear: { label: "2025-2026" },
};

const mockEnrollments = [
  {
    studentId: "prisma-id-1",
    student: { studentNumber: "2021-0001", firstName: "Alice", lastName: "Reyes", yearLevel: 4 },
  },
  {
    studentId: "prisma-id-2",
    student: { studentNumber: "2021-0002", firstName: "Bob", lastName: "Santos", yearLevel: 4 },
  },
];

const mockAttempts = [
  {
    studentId: "prisma-id-1",
    examId: "exam-1",
    percent: 80,
    passed: true,
    exam: { id: "exam-1", title: "Midterm", passingPercent: 75 },
  },
  {
    studentId: "prisma-id-2",
    examId: "exam-1",
    percent: 60,
    passed: false,
    exam: { id: "exam-1", title: "Midterm", passingPercent: 75 },
  },
];

function makeMockPrisma() {
  return {
    class: {
      findUniqueOrThrow: vi.fn().mockResolvedValue(mockClass),
    },
    classEnrollment: {
      findMany: vi.fn().mockResolvedValue(mockEnrollments),
    },
    examAttempt: {
      findMany: vi.fn().mockResolvedValue(mockAttempts),
    },
  } as unknown as PrismaClient;
}

describe("buildClassReport()", () => {
  let prisma: PrismaClient;

  beforeEach(() => {
    prisma = makeMockPrisma();
  });

  it("returns ClassReportData with meta, raw, analytics", async () => {
    const { buildClassReport } = await import("@/lib/admin/reports/builders/buildClassReport");
    const result = await buildClassReport("class-1", { generatedBy: "admin@school.edu", academicYear: "2025-2026" }, prisma);
    expect(result.meta.generatedBy).toBe("admin@school.edu");
    expect(result.raw.class.name).toBe("Auditing Theory");
    expect(result.raw.students).toHaveLength(2);
  });

  it("normalizes studentId to studentNumber in attempts", async () => {
    const { buildClassReport } = await import("@/lib/admin/reports/builders/buildClassReport");
    const result = await buildClassReport("class-1", { generatedBy: "admin@school.edu", academicYear: null }, prisma);
    expect(result.raw.attempts[0].studentNumber).toBe("2021-0001");
    expect(result.raw.attempts[1].studentNumber).toBe("2021-0002");
  });

  it("derives unique exams from the attempts list", async () => {
    const { buildClassReport } = await import("@/lib/admin/reports/builders/buildClassReport");
    const result = await buildClassReport("class-1", { generatedBy: "admin@school.edu", academicYear: null }, prisma);
    expect(result.raw.exams).toHaveLength(1);
    expect(result.raw.exams[0].title).toBe("Midterm");
  });

  it("computes analytics.classStats correctly", async () => {
    const { buildClassReport } = await import("@/lib/admin/reports/builders/buildClassReport");
    const result = await buildClassReport("class-1", { generatedBy: "admin@school.edu", academicYear: null }, prisma);
    expect(result.analytics.classStats.totalStudents).toBe(2);
    expect(result.analytics.classStats.totalExams).toBe(1);
    expect(result.analytics.classStats.overallPassRate).toBeCloseTo(50);
  });
});
