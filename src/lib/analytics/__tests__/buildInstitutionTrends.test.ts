import { describe, it, expect } from "vitest";
import { buildInstitutionTrends } from "../buildInstitutionTrends";
import type { AcademicYearRaw, TrendExamRaw } from "../types";

function makeYear(id: string, label: string, year: number): AcademicYearRaw {
  return { id, label, startsOn: new Date(`${year}-06-01`) };
}

function makeExam(
  academicYearId: string,
  resultsPublished: boolean,
  attempts: Array<{ passed: boolean | null; percent: number | null }>,
): TrendExamRaw {
  return {
    academicYearId,
    resultsPublished,
    submittedAttempts: attempts,
  };
}

describe("buildInstitutionTrends", () => {
  it("returns empty dataPoints when years array is empty", () => {
    const result = buildInstitutionTrends([], []);
    expect(result.dataPoints).toEqual([]);
    expect(result.yearsWithData).toBe(0);
  });

  it("returns null metrics when year has no exams", () => {
    const years = [makeYear("y1", "2024-2025", 2024)];
    const result = buildInstitutionTrends(years, []);
    expect(result.dataPoints).toHaveLength(1);
    expect(result.dataPoints[0].examVolume).toBe(0);
    expect(result.dataPoints[0].activeExamCount).toBe(0);
    expect(result.dataPoints[0].passRate).toBeNull();
    expect(result.dataPoints[0].avgScore).toBeNull();
    expect(result.dataPoints[0].publicationRate).toBeNull();
    expect(result.yearsWithData).toBe(0);
  });

  it("examVolume counts exams regardless of submitted attempts", () => {
    const years = [makeYear("y1", "2024-2025", 2024)];
    const exams = [
      makeExam("y1", false, []),
      makeExam("y1", false, []),
    ];
    const result = buildInstitutionTrends(years, exams);
    expect(result.dataPoints[0].examVolume).toBe(2);
    expect(result.dataPoints[0].activeExamCount).toBe(0);
    expect(result.dataPoints[0].passRate).toBeNull();
  });

  it("computes pass rate as per-attempt ratio", () => {
    const years = [makeYear("y1", "2024-2025", 2024)];
    const exams = [
      makeExam("y1", false, [
        { passed: true,  percent: 80 },
        { passed: false, percent: 60 },
        { passed: true,  percent: 90 },
        { passed: false, percent: 50 },
      ]),
    ];
    const result = buildInstitutionTrends(years, exams);
    expect(result.dataPoints[0].passRate).toBeCloseTo(50);
  });

  it("computes pass rate across multiple active exams (not per-exam average)", () => {
    const years = [makeYear("y1", "2024-2025", 2024)];
    const exams = [
      makeExam("y1", false, [
        { passed: true, percent: 80 },
        { passed: true, percent: 90 },
      ]),
      makeExam("y1", false, [
        { passed: false, percent: 30 },
      ]),
    ];
    const result = buildInstitutionTrends(years, exams);
    // 2 passed out of 3 total attempts ≈ 66.67%
    expect(result.dataPoints[0].passRate).toBeCloseTo(66.67, 1);
  });

  it("computes avgScore excluding null percents, passRate includes all attempts", () => {
    const years = [makeYear("y1", "2024-2025", 2024)];
    const exams = [
      makeExam("y1", false, [
        { passed: true,  percent: 80 },
        { passed: true,  percent: null },  // null percent excluded from avgScore only
        { passed: false, percent: 60 },
      ]),
    ];
    const result = buildInstitutionTrends(years, exams);
    expect(result.dataPoints[0].passRate).toBeCloseTo(66.67, 1);
    expect(result.dataPoints[0].avgScore).toBeCloseTo(70);
  });

  it("returns null avgScore when all percents are null, passRate still valid", () => {
    const years = [makeYear("y1", "2024-2025", 2024)];
    const exams = [
      makeExam("y1", false, [
        { passed: true,  percent: null },
        { passed: false, percent: null },
      ]),
    ];
    const result = buildInstitutionTrends(years, exams);
    expect(result.dataPoints[0].passRate).toBeCloseTo(50);
    expect(result.dataPoints[0].avgScore).toBeNull();
  });

  it("publicationRate denominator is active exams only, not all exams", () => {
    const years = [makeYear("y1", "2024-2025", 2024)];
    const exams = [
      makeExam("y1", true,  [{ passed: true, percent: 80 }]),  // published, active
      makeExam("y1", false, [{ passed: false, percent: 40 }]), // not published, active
      makeExam("y1", true,  []),                               // published but NOT active
    ];
    const result = buildInstitutionTrends(years, exams);
    expect(result.dataPoints[0].examVolume).toBe(3);
    expect(result.dataPoints[0].activeExamCount).toBe(2);
    expect(result.dataPoints[0].publicationRate).toBeCloseTo(50);
  });

  it("publicationRate is 100 when all active exams have resultsPublished", () => {
    const years = [makeYear("y1", "2024-2025", 2024)];
    const exams = [
      makeExam("y1", true, [{ passed: true, percent: 80 }]),
      makeExam("y1", true, [{ passed: true, percent: 90 }]),
    ];
    const result = buildInstitutionTrends(years, exams);
    expect(result.dataPoints[0].publicationRate).toBeCloseTo(100);
  });

  it("publicationRate is 0 (not null) when no active exams published", () => {
    const years = [makeYear("y1", "2024-2025", 2024)];
    const exams = [
      makeExam("y1", false, [{ passed: true, percent: 80 }]),
    ];
    const result = buildInstitutionTrends(years, exams);
    expect(result.dataPoints[0].publicationRate).toBe(0);
  });

  it("sorts dataPoints by startsOn ascending regardless of input order", () => {
    const years = [
      makeYear("y2", "2025-2026", 2025),
      makeYear("y1", "2024-2025", 2024),
    ];
    const result = buildInstitutionTrends(years, []);
    expect(result.dataPoints[0].yearLabel).toBe("2024-2025");
    expect(result.dataPoints[1].yearLabel).toBe("2025-2026");
  });

  it("counts yearsWithData correctly across mixed years", () => {
    const years = [
      makeYear("y1", "2023-2024", 2023),
      makeYear("y2", "2024-2025", 2024),
      makeYear("y3", "2025-2026", 2025),
    ];
    const exams = [
      makeExam("y1", false, [{ passed: true, percent: 80 }]),
      // y2: no exams
      makeExam("y3", true,  [{ passed: false, percent: 45 }]),
    ];
    const result = buildInstitutionTrends(years, exams);
    expect(result.yearsWithData).toBe(2);
    expect(result.dataPoints[1].activeExamCount).toBe(0); // y2
  });

  it("ignores exams whose academicYearId is not in the years array", () => {
    const years = [makeYear("y1", "2024-2025", 2024)];
    const exams = [makeExam("y_unknown", false, [{ passed: true, percent: 80 }])];
    const result = buildInstitutionTrends(years, exams);
    expect(result.dataPoints[0].examVolume).toBe(0);
    expect(result.dataPoints[0].activeExamCount).toBe(0);
  });

  it("treats passed: null as not-passed in passRate computation", () => {
    const years = [makeYear("y1", "2024-2025", 2024)];
    const exams = [
      makeExam("y1", false, [
        { passed: true,  percent: 90 },
        { passed: null,  percent: 70 },  // null treated as not-passed
        { passed: false, percent: 50 },
      ]),
    ];
    const result = buildInstitutionTrends(years, exams);
    // Only 1 out of 3 attempts has passed === true
    expect(result.dataPoints[0].passRate).toBeCloseTo(33.33, 1);
  });
});
