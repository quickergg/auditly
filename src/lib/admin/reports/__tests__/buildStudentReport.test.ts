import { vi, describe, it, expect, beforeEach } from "vitest";
import type { PrismaClient } from "@prisma/client";

const mockStudent = {
  studentNumber: "2021-0001",
  firstName: "Alice",
  lastName: "Reyes",
  yearLevel: 4,
  user: { email: "alice@school.edu" },
};

const mockAttempts = [
  {
    percent: 80,
    passed: true,
    enteredAt: new Date("2025-09-01"),
    exam: { title: "Midterm", passingPercent: 75, class: { name: "BSA-4A" } },
  },
  {
    percent: 85,
    passed: true,
    enteredAt: new Date("2025-11-01"),
    exam: { title: "Final", passingPercent: 75, class: { name: "BSA-4A" } },
  },
  {
    percent: 90,
    passed: true,
    enteredAt: new Date("2026-01-01"),
    exam: { title: "Q3 Exam", passingPercent: 75, class: { name: "BSA-4A" } },
  },
];

function makeMockPrisma() {
  return {
    studentProfile: {
      findUniqueOrThrow: vi.fn().mockResolvedValue(mockStudent),
    },
    examAttempt: {
      findMany: vi.fn().mockResolvedValue(mockAttempts),
    },
  } as unknown as PrismaClient;
}

describe("buildStudentReport()", () => {
  let prisma: PrismaClient;

  beforeEach(() => {
    prisma = makeMockPrisma();
  });

  it("returns StudentReportData with meta, raw, analytics", async () => {
    const { buildStudentReport } = await import("@/lib/admin/reports/builders/buildStudentReport");
    const result = await buildStudentReport("student-1", { generatedBy: "admin@school.edu", academicYear: null }, prisma);
    expect(result.meta.generatedBy).toBe("admin@school.edu");
    expect(result.raw.student.email).toBe("alice@school.edu");
    expect(result.raw.attempts).toHaveLength(3);
  });

  it("maps exam.class.name to attempt.exam.class string", async () => {
    const { buildStudentReport } = await import("@/lib/admin/reports/builders/buildStudentReport");
    const result = await buildStudentReport("student-1", { generatedBy: "admin@school.edu", academicYear: null }, prisma);
    expect(result.raw.attempts[0].exam.class).toBe("BSA-4A");
  });

  it("computes improving trend for rising percents", async () => {
    const { buildStudentReport } = await import("@/lib/admin/reports/builders/buildStudentReport");
    const result = await buildStudentReport("student-1", { generatedBy: "admin@school.edu", academicYear: null }, prisma);
    expect(result.analytics.trend).toBe("improving");
  });

  it("queries studentProfile with the given studentId", async () => {
    const { buildStudentReport } = await import("@/lib/admin/reports/builders/buildStudentReport");
    await buildStudentReport("student-xyz", { generatedBy: "admin@school.edu", academicYear: null }, prisma);
    expect((prisma.studentProfile.findUniqueOrThrow as ReturnType<typeof vi.fn>)).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "student-xyz" } })
    );
  });
});
