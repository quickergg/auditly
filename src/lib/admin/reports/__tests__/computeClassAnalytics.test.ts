import { describe, it, expect } from "vitest";
import { computeClassAnalytics } from "@/lib/admin/reports/analytics/computeClassAnalytics";
import type { ClassRaw } from "@/lib/admin/reports/types";

const baseClass: ClassRaw["class"] = {
  name: "Auditing Theory",
  code: "AUDT-4A",
  academicYear: "2025-2026",
  faculty: { firstName: "Jane", lastName: "Santos" },
};

const students = [
  { studentNumber: "2021-0001", firstName: "Alice", lastName: "Reyes",   yearLevel: 4 },
  { studentNumber: "2021-0002", firstName: "Bob",   lastName: "Santos",  yearLevel: 4 },
];

const exams = [
  { id: "exam-1", title: "Midterm", passingPercent: 75 },
  { id: "exam-2", title: "Final",   passingPercent: 75 },
];

describe("computeClassAnalytics()", () => {
  it("computes overall pass rate across all exams", () => {
    const raw: ClassRaw = {
      class: baseClass, students, exams,
      attempts: [
        { studentNumber: "2021-0001", examId: "exam-1", percent: 80, passed: true },
        { studentNumber: "2021-0002", examId: "exam-1", percent: 60, passed: false },
        { studentNumber: "2021-0001", examId: "exam-2", percent: 90, passed: true },
        { studentNumber: "2021-0002", examId: "exam-2", percent: 70, passed: false },
      ],
    };
    const result = computeClassAnalytics(raw);
    // 2 passed out of 4 attempts = 50%
    expect(result.classStats.overallPassRate).toBeCloseTo(50);
    expect(result.classStats.overallAvgPercent).toBeCloseTo(75);
  });

  it("returns null overallPassRate when no attempts", () => {
    const raw: ClassRaw = { class: baseClass, students, exams, attempts: [] };
    const result = computeClassAnalytics(raw);
    expect(result.classStats.overallPassRate).toBeNull();
    expect(result.classStats.overallAvgPercent).toBeNull();
  });

  it("reports totalStudents and totalExams from raw", () => {
    const raw: ClassRaw = { class: baseClass, students, exams, attempts: [] };
    const result = computeClassAnalytics(raw);
    expect(result.classStats.totalStudents).toBe(2);
    expect(result.classStats.totalExams).toBe(2);
  });

  it("computes perExam pass rate correctly", () => {
    const raw: ClassRaw = {
      class: baseClass, students, exams,
      attempts: [
        { studentNumber: "2021-0001", examId: "exam-1", percent: 80, passed: true },
        { studentNumber: "2021-0002", examId: "exam-1", percent: 60, passed: false },
      ],
    };
    const result = computeClassAnalytics(raw);
    const exam1 = result.perExam.find((e) => e.id === "exam-1")!;
    expect(exam1.passRate).toBeCloseTo(50);
    expect(exam1.avgPercent).toBeCloseTo(70);
    // exam-2 has no attempts
    const exam2 = result.perExam.find((e) => e.id === "exam-2")!;
    expect(exam2.passRate).toBeNull();
    expect(exam2.avgPercent).toBeNull();
  });

  it("computes perStudent avgPercent and passCount", () => {
    const raw: ClassRaw = {
      class: baseClass, students, exams,
      attempts: [
        { studentNumber: "2021-0001", examId: "exam-1", percent: 80, passed: true },
        { studentNumber: "2021-0001", examId: "exam-2", percent: 90, passed: true },
        { studentNumber: "2021-0002", examId: "exam-1", percent: 60, passed: false },
      ],
    };
    const result = computeClassAnalytics(raw);
    const alice = result.perStudent.find((s) => s.studentNumber === "2021-0001")!;
    expect(alice.avgPercent).toBeCloseTo(85);
    expect(alice.passCount).toBe(2);
    const bob = result.perStudent.find((s) => s.studentNumber === "2021-0002")!;
    expect(bob.avgPercent).toBeCloseTo(60);
    expect(bob.passCount).toBe(0);
  });
});
