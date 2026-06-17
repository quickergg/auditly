import type {
  AcademicYearRaw,
  TrendExamRaw,
  TrendDataPoint,
  InstitutionTrendsResult,
} from "./types";

export function buildInstitutionTrends(
  years: AcademicYearRaw[],
  exams: TrendExamRaw[],
): InstitutionTrendsResult {
  // Group exams by academicYearId; seed all years so missing entries get []
  const byYear = new Map<string, TrendExamRaw[]>();
  for (const y of years) byYear.set(y.id, []);
  for (const e of exams) {
    const arr = byYear.get(e.academicYearId);
    if (arr) arr.push(e);
  }

  // Defensive sort (facade provides pre-sorted; builder enforces)
  const sorted = [...years].sort(
    (a, b) => new Date(a.startsOn).getTime() - new Date(b.startsOn).getTime(),
  );

  const dataPoints: TrendDataPoint[] = sorted.map((year) => {
    const yearExams       = byYear.get(year.id) ?? [];
    const examVolume      = yearExams.length;
    const activeExams     = yearExams.filter((e) => e.submittedAttempts.length > 0);
    const activeExamCount = activeExams.length;

    if (activeExamCount === 0) {
      return {
        yearLabel:       year.label,
        startsOn:        year.startsOn,
        examVolume,
        activeExamCount: 0,
        passRate:        null,
        avgScore:        null,
        publicationRate: null,
      };
    }

    const allAttempts = activeExams.flatMap((e) => e.submittedAttempts);

    // Defensive guard: active exam must have attempts; shouldn't be reachable
    if (allAttempts.length === 0) {
      return {
        yearLabel:       year.label,
        startsOn:        year.startsOn,
        examVolume,
        activeExamCount,
        passRate:        null,
        avgScore:        null,
        publicationRate: null,
      };
    }

    const passRate =
      (allAttempts.filter((a) => a.passed === true).length / allAttempts.length) * 100;

    const scoredAttempts = allAttempts.filter(
      (a): a is { passed: boolean | null; percent: number } => a.percent !== null,
    );
    const avgScore =
      scoredAttempts.length > 0
        ? scoredAttempts.reduce((sum, a) => sum + a.percent, 0) / scoredAttempts.length
        : null;

    const publicationRate =
      (activeExams.filter((e) => e.resultsPublished).length / activeExamCount) * 100;

    return {
      yearLabel: year.label,
      startsOn:  year.startsOn,
      examVolume,
      activeExamCount,
      passRate,
      avgScore,
      publicationRate,
    };
  });

  const yearsWithData = dataPoints.filter((d) => d.activeExamCount > 0).length;

  return { dataPoints, yearsWithData };
}
