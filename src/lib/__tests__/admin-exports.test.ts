import { describe, it, expect } from "vitest";
import { toCsv } from "@/lib/admin/exports/toCsv";

describe("toCsv()", () => {
  it("produces header + data rows joined by newlines", () => {
    const result = toCsv(["Name", "Age"], [["Alice", "30"]]);
    expect(result).toBe("Name,Age\nAlice,30");
  });

  it("wraps fields containing commas in double quotes", () => {
    const result = toCsv(["Title"], [["Hello, World"]]);
    expect(result).toBe('Title\n"Hello, World"');
  });

  it("escapes internal double quotes by doubling them", () => {
    const result = toCsv(["Quote"], [['He said "hi"']]);
    expect(result).toBe('Quote\n"He said ""hi"""');
  });

  it("wraps fields containing newlines in double quotes", () => {
    const result = toCsv(["Text"], [["line1\nline2"]]);
    expect(result).toBe('Text\n"line1\nline2"');
  });

  it("returns only the header row when rows array is empty", () => {
    const result = toCsv(["A", "B"], []);
    expect(result).toBe("A,B");
  });

  it("preserves empty string fields as empty cells (no quotes)", () => {
    const result = toCsv(["A", "B"], [["", "val"]]);
    expect(result).toBe("A,B\n,val");
  });

  it("handles multiple rows", () => {
    const result = toCsv(["X"], [["a"], ["b"], ["c"]]);
    expect(result).toBe("X\na\nb\nc");
  });
});

import { vi } from "vitest";
import { exportStudents } from "@/lib/admin/exports/exportStudents";
import type { PrismaClient } from "@prisma/client";

// ── exportStudents ────────────────────────────────────────────────────────────

function makeMockPrismaStudents(rows: object[]) {
  return {
    studentProfile: { findMany: vi.fn().mockResolvedValue(rows) },
  } as unknown as PrismaClient;
}

const studentRow = {
  studentNumber: "S001",
  firstName: "Ana",
  lastName: "Reyes",
  yearLevel: 2,
  user: { email: "ana@school.edu", createdAt: new Date("2024-01-15") },
  attempts: [
    { percent: 80, passed: true },
    { percent: 60, passed: false },
  ],
};

describe("exportStudents()", () => {
  it("returns a filename starting with students_", async () => {
    const prisma = makeMockPrismaStudents([studentRow]);
    const { filename } = await exportStudents(prisma);
    expect(filename).toMatch(/^students_\d{4}-\d{2}-\d{2}\.csv$/);
  });

  it("CSV first line is the header", async () => {
    const prisma = makeMockPrismaStudents([studentRow]);
    const { csv } = await exportStudents(prisma);
    const firstLine = csv.split("\n")[0];
    expect(firstLine).toContain("Student Number");
    expect(firstLine).toContain("Average Score (%)");
  });

  it("one data row per student", async () => {
    const prisma = makeMockPrismaStudents([studentRow, studentRow]);
    const { csv } = await exportStudents(prisma);
    expect(csv.split("\n")).toHaveLength(3); // header + 2 rows
  });

  it("aggregates pass/fail counts correctly", async () => {
    const prisma = makeMockPrismaStudents([studentRow]);
    const { csv } = await exportStudents(prisma);
    const dataLine = csv.split("\n")[1];
    expect(dataLine).toContain("1"); // pass count
  });

  it("leaves average score blank for students with zero attempts", async () => {
    const noAttempts = { ...studentRow, attempts: [] };
    const prisma = makeMockPrismaStudents([noAttempts]);
    const { csv } = await exportStudents(prisma);
    const fields = csv.split("\n")[1].split(",");
    // Average Score (%) is column index 6 — should be empty
    expect(fields[6]).toBe("");
  });

  it("returns header-only CSV when no students exist", async () => {
    const prisma = makeMockPrismaStudents([]);
    const { csv } = await exportStudents(prisma);
    expect(csv.split("\n")).toHaveLength(1);
  });
});

import { exportFaculty } from "@/lib/admin/exports/exportFaculty";

function makeMockPrismaFaculty(rows: object[]) {
  return {
    facultyProfile: { findMany: vi.fn().mockResolvedValue(rows) },
  } as unknown as PrismaClient;
}

const facultyRow = {
  employeeId: "F001",
  firstName: "Jose",
  lastName: "Cruz",
  user: { email: "jose@school.edu", createdAt: new Date("2023-08-01") },
  classes: [
    {
      exams: [{ id: "e1" }, { id: "e2" }],
      enrollments: [{ studentId: "s1" }, { studentId: "s2" }],
    },
    {
      exams: [{ id: "e3" }],
      enrollments: [{ studentId: "s2" }, { studentId: "s3" }],
    },
  ],
};

describe("exportFaculty()", () => {
  it("returns a filename starting with faculty_", async () => {
    const prisma = makeMockPrismaFaculty([facultyRow]);
    const { filename } = await exportFaculty(prisma);
    expect(filename).toMatch(/^faculty_\d{4}-\d{2}-\d{2}\.csv$/);
  });

  it("CSV first line is the header", async () => {
    const prisma = makeMockPrismaFaculty([facultyRow]);
    const { csv } = await exportFaculty(prisma);
    expect(csv.split("\n")[0]).toContain("Employee ID");
    expect(csv.split("\n")[0]).toContain("Students Handled");
  });

  it("counts exams across all classes", async () => {
    const prisma = makeMockPrismaFaculty([facultyRow]);
    const { csv } = await exportFaculty(prisma);
    // facultyRow has 2 + 1 = 3 exams
    expect(csv.split("\n")[1]).toContain("3");
  });

  it("deduplicates students across classes", async () => {
    const prisma = makeMockPrismaFaculty([facultyRow]);
    const { csv } = await exportFaculty(prisma);
    // s1, s2, s3 — s2 appears in both classes but counted once
    const fields = csv.split("\n")[1].split(",");
    // Students Handled is column index 6
    expect(fields[6]).toBe("3");
  });

  it("returns header-only CSV when no faculty exist", async () => {
    const prisma = makeMockPrismaFaculty([]);
    const { csv } = await exportFaculty(prisma);
    expect(csv.split("\n")).toHaveLength(1);
  });
});

import { exportExams } from "@/lib/admin/exports/exportExams";

function makeMockPrismaExams(rows: object[]) {
  return {
    exam: { findMany: vi.fn().mockResolvedValue(rows) },
  } as unknown as PrismaClient;
}

const examRow = {
  title: "Midterm Exam",
  totalItems: 50,
  passingPercent: 75,
  resultsPublished: true,
  createdAt: new Date("2025-03-10"),
  class: {
    code: "CS101",
    faculty: { firstName: "Ana", lastName: "Santos" },
  },
  attempts: [
    { percent: 80 },
    { percent: 60 },
    { percent: 90 },
  ],
};

describe("exportExams()", () => {
  it("returns a filename starting with exams_", async () => {
    const prisma = makeMockPrismaExams([examRow]);
    const { filename } = await exportExams(prisma);
    expect(filename).toMatch(/^exams_\d{4}-\d{2}-\d{2}\.csv$/);
  });

  it("CSV first line is the header", async () => {
    const prisma = makeMockPrismaExams([examRow]);
    const { csv } = await exportExams(prisma);
    expect(csv.split("\n")[0]).toContain("Title");
    expect(csv.split("\n")[0]).toContain("Results Published");
  });

  it("computes average score across attempts", async () => {
    const prisma = makeMockPrismaExams([examRow]);
    const { csv } = await exportExams(prisma);
    // (80 + 60 + 90) / 3 = 76.7
    expect(csv.split("\n")[1]).toContain("76.7");
  });

  it("leaves average score blank for exams with zero attempts", async () => {
    const noAttempts = { ...examRow, attempts: [] };
    const prisma = makeMockPrismaExams([noAttempts]);
    const { csv } = await exportExams(prisma);
    const fields = csv.split("\n")[1].split(",");
    // Average Score (%) is column index 7
    expect(fields[7]).toBe("");
  });

  it("formats resultsPublished as Yes / No", async () => {
    const unpublished = { ...examRow, resultsPublished: false };
    const prisma = makeMockPrismaExams([unpublished]);
    const { csv } = await exportExams(prisma);
    expect(csv.split("\n")[1]).toContain("No");
  });

  it("returns header-only CSV when no exams exist", async () => {
    const prisma = makeMockPrismaExams([]);
    const { csv } = await exportExams(prisma);
    expect(csv.split("\n")).toHaveLength(1);
  });
});

import { exportAttempts } from "@/lib/admin/exports/exportAttempts";

function makeMockPrismaAttempts(rows: object[]) {
  return {
    examAttempt: { findMany: vi.fn().mockResolvedValue(rows) },
  } as unknown as PrismaClient;
}

const attemptRow = {
  score: 38,
  percent: 76.0,
  passed: true,
  enteredAt: new Date("2025-04-01"),
  student: { studentNumber: "S001", firstName: "Ana", lastName: "Reyes" },
  exam: {
    title: "Midterm",
    resultsPublished: true,
    class: { code: "CS101" },
  },
  enteredBy: { firstName: "Jose", lastName: "Cruz" },
};

describe("exportAttempts()", () => {
  it("returns a filename starting with attempts_", async () => {
    const prisma = makeMockPrismaAttempts([attemptRow]);
    const { filename } = await exportAttempts(prisma);
    expect(filename).toMatch(/^attempts_\d{4}-\d{2}-\d{2}\.csv$/);
  });

  it("CSV first line is the header", async () => {
    const prisma = makeMockPrismaAttempts([attemptRow]);
    const { csv } = await exportAttempts(prisma);
    expect(csv.split("\n")[0]).toContain("Student Number");
    expect(csv.split("\n")[0]).toContain("Encoded By");
  });

  it("formats passed=true as 'Pass'", async () => {
    const prisma = makeMockPrismaAttempts([attemptRow]);
    const { csv } = await exportAttempts(prisma);
    expect(csv.split("\n")[1]).toContain("Pass");
  });

  it("formats passed=false as 'Fail'", async () => {
    const failRow = { ...attemptRow, passed: false };
    const prisma = makeMockPrismaAttempts([failRow]);
    const { csv } = await exportAttempts(prisma);
    expect(csv.split("\n")[1]).toContain("Fail");
  });

  it("formats passed=null as '—'", async () => {
    const nullRow = { ...attemptRow, passed: null };
    const prisma = makeMockPrismaAttempts([nullRow]);
    const { csv } = await exportAttempts(prisma);
    expect(csv.split("\n")[1]).toContain("—");
  });

  it("formats null enteredBy as '—'", async () => {
    const noEncoder = { ...attemptRow, enteredBy: null };
    const prisma = makeMockPrismaAttempts([noEncoder]);
    const { csv } = await exportAttempts(prisma);
    // Column index 9 = Encoded By
    const fields = csv.split("\n")[1].split(",");
    expect(fields[9]).toBe("—");
  });

  it("returns header-only CSV when no attempts exist", async () => {
    const prisma = makeMockPrismaAttempts([]);
    const { csv } = await exportAttempts(prisma);
    expect(csv.split("\n")).toHaveLength(1);
  });
});
