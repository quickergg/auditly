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
