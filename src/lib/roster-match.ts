export interface EnrolledStudent {
  id: string;           // StudentProfile.id
  studentNumber: string;
  firstName: string;
  lastName: string;
}

export interface MatchCandidate {
  studentId: string;
  studentNumber: string;
  name: string;         // "LastName, FirstName"
  distance: number;
}

export interface RosterMatchResult {
  matchedStudentId: string | null;
  matchStatus: "MATCHED" | "UNMATCHED";
  topCandidates: MatchCandidate[]; // up to 3, sorted by distance ascending
}

/** Levenshtein edit distance between two strings. */
export function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, (_, i) =>
    Array.from({ length: n + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0))
  );
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] =
        a[i - 1] === b[j - 1]
          ? dp[i - 1][j - 1]
          : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }
  return dp[m][n];
}

/**
 * Match an OCR'd student number against all enrolled students.
 * Returns MATCHED if the best candidate has distance ≤ 2.
 * Comparison is case-insensitive.
 * topCandidates: up to 3 closest matches, ascending by distance.
 */
export function matchStudents(
  ocrStudentNo: string | null,
  enrolled: EnrolledStudent[]
): RosterMatchResult {
  if (!ocrStudentNo?.trim() || enrolled.length === 0) {
    return { matchedStudentId: null, matchStatus: "UNMATCHED", topCandidates: [] };
  }

  const normalized = ocrStudentNo.trim().toUpperCase();

  const candidates: MatchCandidate[] = enrolled.map((s) => ({
    studentId: s.id,
    studentNumber: s.studentNumber,
    name: `${s.lastName}, ${s.firstName}`,
    distance: levenshtein(normalized, s.studentNumber.toUpperCase()),
  }));

  candidates.sort((a, b) => a.distance - b.distance);
  const topCandidates = candidates.slice(0, 3);
  const best = candidates[0];

  if (best.distance <= 2) {
    return {
      matchedStudentId: best.studentId,
      matchStatus: "MATCHED",
      topCandidates,
    };
  }

  return { matchedStudentId: null, matchStatus: "UNMATCHED", topCandidates };
}
