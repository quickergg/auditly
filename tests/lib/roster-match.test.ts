import { describe, it, expect } from "vitest";
import { levenshtein, matchStudents, type EnrolledStudent } from "@/lib/roster-match";

const students: EnrolledStudent[] = [
  { id: "s1", studentNumber: "2023-12345-LQ-0", firstName: "Juan", lastName: "Dela Cruz" },
  { id: "s2", studentNumber: "2023-67890-LQ-0", firstName: "Maria", lastName: "Santos" },
  { id: "s3", studentNumber: "2024-11111-LQ-0", firstName: "Pedro", lastName: "Reyes" },
];

describe("levenshtein", () => {
  it("returns 0 for identical strings", () => {
    expect(levenshtein("abc", "abc")).toBe(0);
  });

  it("returns 1 for single insertion", () => {
    expect(levenshtein("abc", "abcd")).toBe(1);
  });

  it("returns 1 for single deletion", () => {
    expect(levenshtein("abcd", "abc")).toBe(1);
  });

  it("returns 1 for single substitution", () => {
    expect(levenshtein("abc", "axc")).toBe(1);
  });

  it("handles empty strings", () => {
    expect(levenshtein("", "abc")).toBe(3);
    expect(levenshtein("abc", "")).toBe(3);
    expect(levenshtein("", "")).toBe(0);
  });

  it("handles student number format", () => {
    expect(levenshtein("2023-12345-LQ-0", "2023-12345-LQ-0")).toBe(0);
    expect(levenshtein("2023-12345-LQ-0", "2023-12346-LQ-0")).toBe(1);
    expect(levenshtein("2023-1234?-LQ-0", "2023-12345-LQ-0")).toBe(1);
  });
});

describe("matchStudents", () => {
  it("returns MATCHED on exact match", () => {
    const result = matchStudents("2023-12345-LQ-0", students);
    expect(result.matchedStudentId).toBe("s1");
    expect(result.matchStatus).toBe("MATCHED");
    expect(result.topCandidates[0].distance).toBe(0);
  });

  it("returns MATCHED on distance-1 match", () => {
    const result = matchStudents("2023-12346-LQ-0", students); // last digit off by 1
    expect(result.matchedStudentId).toBe("s1");
    expect(result.matchStatus).toBe("MATCHED");
    expect(result.topCandidates[0].distance).toBe(1);
  });

  it("returns MATCHED on distance-2 match", () => {
    const result2 = matchStudents("2023-1234X-LQ-X", students);
    expect(result2.matchedStudentId).toBe("s1");
    expect(result2.matchStatus).toBe("MATCHED");
    expect(result2.topCandidates[0].distance).toBeLessThanOrEqual(2);
  });

  it("returns UNMATCHED when distance > 2", () => {
    const result = matchStudents("9999-99999-ZZ-9", students);
    expect(result.matchedStudentId).toBeNull();
    expect(result.matchStatus).toBe("UNMATCHED");
  });

  it("returns UNMATCHED for null OCR result", () => {
    const result = matchStudents(null, students);
    expect(result.matchedStudentId).toBeNull();
    expect(result.matchStatus).toBe("UNMATCHED");
  });

  it("returns UNMATCHED for empty enrolled list", () => {
    const result = matchStudents("2023-12345-LQ-0", []);
    expect(result.matchedStudentId).toBeNull();
    expect(result.matchStatus).toBe("UNMATCHED");
  });

  it("returns up to 3 top candidates sorted by distance", () => {
    const result = matchStudents("2023-12345-LQ-0", students);
    expect(result.topCandidates.length).toBeLessThanOrEqual(3);
    for (let i = 1; i < result.topCandidates.length; i++) {
      expect(result.topCandidates[i].distance).toBeGreaterThanOrEqual(
        result.topCandidates[i - 1].distance
      );
    }
  });

  it("is case-insensitive", () => {
    const result = matchStudents("2023-12345-lq-0", students); // lowercase
    expect(result.matchedStudentId).toBe("s1");
    expect(result.matchStatus).toBe("MATCHED");
  });
});
