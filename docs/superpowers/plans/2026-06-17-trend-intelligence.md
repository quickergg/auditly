# Phase 3.3 — Trend Intelligence Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Introduce a reusable `src/lib/analytics/` namespace with three pure builders (student risk, topic mastery, exam quality), a Prisma façade, and surface the results in an admin Intelligence page and two faculty panels.

**Architecture:** Pure builder functions receive pre-fetched typed data and return typed results — no Prisma, no side effects, fully unit-testable. A single façade (`getAnalytics.ts`) owns all Prisma queries and normalises AI metadata strings. Pages import only from the façade and pass results to presentational components that contain zero data-fetching logic.

**Tech Stack:** Next.js 14 App Router, TypeScript, Prisma 5.18/SQLite, Vitest 1.6.0 (`npm test` = `vitest run`), Tailwind CSS, existing UI component library at `src/components/ui/`.

---

## File Map

| Action | Path | Responsibility |
|--------|------|----------------|
| Create | `src/lib/analytics/types.ts` | All shared types, constants, literal unions |
| Create | `src/lib/analytics/computeSlope.ts` | Shared linear-regression slope helper |
| Modify | `src/lib/admin/reports/analytics/computeStudentAnalytics.ts` | Import slope from shared helper |
| Create | `src/lib/analytics/buildStudentRisk.ts` | Pure builder |
| Create | `src/lib/analytics/__tests__/buildStudentRisk.test.ts` | Unit tests |
| Create | `src/lib/analytics/buildTopicMastery.ts` | Pure builder |
| Create | `src/lib/analytics/__tests__/buildTopicMastery.test.ts` | Unit tests |
| Create | `src/lib/analytics/buildExamQuality.ts` | Pure builder |
| Create | `src/lib/analytics/__tests__/buildExamQuality.test.ts` | Unit tests |
| Create | `src/lib/analytics/getAnalytics.ts` | Façade: Prisma + normalisation + builder call |
| Modify | `src/lib/nav-config.ts` | Add `"intelligence"` IconKey + nav item |
| Modify | `src/components/Sidebar.tsx` | Add `IconBrain` + register in ICON_MAP |
| Create | `src/app/(admin)/admin/intelligence/page.tsx` | Server page (institution scope, parallel fetch) |
| Create | `src/app/(admin)/admin/intelligence/IntelligenceShell.tsx` | Client shell (three tabs, toggle) |
| Create | `src/app/(faculty)/faculty/exams/[examId]/results/ExamQualityPanel.tsx` | Presentational faculty panel |
| Create | `src/app/(faculty)/faculty/exams/[examId]/results/TopicMasteryPanel.tsx` | Presentational faculty panel |
| Modify | `src/app/(faculty)/faculty/exams/[examId]/results/page.tsx` | Fetch + render two panels |
| Modify | `src/app/(faculty)/faculty/classes/[classId]/page.tsx` | Risk badge column on student table |

---

## Task 1: `src/lib/analytics/types.ts` — All shared types and constants

**Files:**
- Create: `src/lib/analytics/types.ts`

- [ ] **Step 1: Create the file**

```ts
// src/lib/analytics/types.ts

export type AnalyticsScope =
  | { type: "exam";        examId: string }
  | { type: "class";       classId: string }
  | { type: "faculty";     facultyId: string }
  | { type: "institution" };

export type DifficultyLevel = "Easy" | "Medium" | "Hard";
export type CognitiveLevel  =
  | "Remember" | "Understand" | "Apply"
  | "Analyze"  | "Evaluate"   | "Create";

export const MIN_MASTERY_ANSWERS = 3;
export const MIN_QUALITY_ANSWERS = 5;

// ── Raw input types (consumed by builders) ─────────────────────────────────

export type StudentAnswerRaw = {
  isCorrect:      boolean;
  cognitiveLevel: CognitiveLevel | null;
  topic:          string | null;
};

export type StudentRaw = {
  id:            string;
  name:          string;
  studentNumber: string;
  attempts: Array<{
    percent:        number | null;
    passed:         boolean | null;
    passingPercent: number;
  }>;
  answers: StudentAnswerRaw[];
};

export type AnswerRaw = {
  isCorrect:    boolean;
  topic:        string | null;
  aiDifficulty: DifficultyLevel | null;
  aiCognitive:  CognitiveLevel  | null;
};

export type QuestionRaw = {
  number:       number;
  correctCount: number;
  totalAnswers: number;
};

export type ExamRaw = {
  id:        string;
  title:     string;
  questions: QuestionRaw[];
};

// ── Result types (returned by builders) ────────────────────────────────────

export type StudentRiskEntry = {
  studentId:     string;
  studentName:   string;
  studentNumber: string;
  riskLevel:     "high_risk" | "at_risk" | "declining" | "no_activity";
  reasons:       string[];
  stats: {
    totalAttempts:       number;
    failCount:           number;
    avgPercent:          number | null;
    avgPassingThreshold: number;
    trend:               "improving" | "declining" | "stable" | "insufficient_data";
  };
};

export type StudentRiskReport = {
  highRisk:   StudentRiskEntry[];
  atRisk:     StudentRiskEntry[];
  declining:  StudentRiskEntry[];
  noActivity: StudentRiskEntry[];
};

export type MasteryEntry = {
  label:       string;
  accuracy:    number;
  answerCount: number;
  smallSample: boolean;
};

export type TopicMasteryResult = {
  topicMastery:      MasteryEntry[] | null;
  difficultyMastery: MasteryEntry[] | null;
  cognitiveMastery:  MasteryEntry[] | null;
  coverage: {
    taggedAnswers: number;
    totalAnswers:  number;
  };
};

export type QuestionQualityFlag = "too_easy" | "too_difficult" | "healthy" | "unchecked";

export type QuestionQuality = {
  number:          number;
  difficultyIndex: number;
  flag:            QuestionQualityFlag;
  explanation:     string;
};

export type ExamQualityResult = {
  examId:         string;
  examTitle:      string;
  totalQuestions: number;
  flaggedCount:   number;
  healthyCount:   number;
  uncheckedCount: number;
  questions:      QuestionQuality[];
};
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit 2>&1 | head -20`
Expected: no new errors (there is one pre-existing error in `OmrUploadModal.tsx:471`; anything else is a problem to fix).

- [ ] **Step 3: Commit**

```bash
git add src/lib/analytics/types.ts
git commit -m "feat(analytics): add Phase 3.3 analytics types and constants"
```

---

## Task 2: Shared slope helper + `buildStudentRisk` (TDD)

**Files:**
- Create: `src/lib/analytics/computeSlope.ts`
- Modify: `src/lib/admin/reports/analytics/computeStudentAnalytics.ts`
- Create: `src/lib/analytics/buildStudentRisk.ts`
- Create: `src/lib/analytics/__tests__/buildStudentRisk.test.ts`

- [ ] **Step 1: Create `computeSlope.ts` — the shared slope helper**

```ts
// src/lib/analytics/computeSlope.ts

export const TREND_SLOPE_THRESHOLD = 2;

export function computeSlope(percents: number[]): number {
  const n = percents.length;
  const xMean = (n - 1) / 2;
  const yMean = percents.reduce((s, p) => s + p, 0) / n;
  let numerator = 0;
  let denominator = 0;
  for (let i = 0; i < n; i++) {
    numerator   += (i - xMean) * (percents[i] - yMean);
    denominator += (i - xMean) ** 2;
  }
  return denominator > 0 ? numerator / denominator : 0;
}
```

- [ ] **Step 2: Update `computeStudentAnalytics.ts` to import from the shared helper**

In `src/lib/admin/reports/analytics/computeStudentAnalytics.ts`, replace the two local constants with imports and remove the inline loop:

```ts
import type { StudentRaw, StudentAnalytics } from "@/lib/admin/reports/types";
import { computeSlope, TREND_SLOPE_THRESHOLD } from "@/lib/analytics/computeSlope";

export function computeStudentAnalytics(raw: StudentRaw): StudentAnalytics {
  const totalAttempts = raw.attempts.length;
  const passCount     = raw.attempts.filter((a) => a.passed === true).length;
  const failCount     = raw.attempts.filter((a) => a.passed === false).length;

  const nonNullPercents = raw.attempts
    .map((a) => a.percent)
    .filter((p): p is number => p !== null);

  const avgPercent =
    nonNullPercents.length > 0
      ? nonNullPercents.reduce((s, p) => s + p, 0) / nonNullPercents.length
      : null;

  let trend: StudentAnalytics["trend"] = "insufficient_data";

  if (nonNullPercents.length >= 3) {
    const slope = computeSlope(nonNullPercents);
    if (slope > TREND_SLOPE_THRESHOLD)       trend = "improving";
    else if (slope < -TREND_SLOPE_THRESHOLD) trend = "declining";
    else                                     trend = "stable";
  }

  return { stats: { totalAttempts, passCount, failCount, avgPercent }, trend };
}
```

- [ ] **Step 3: Write failing tests for `buildStudentRisk`**

```ts
// src/lib/analytics/__tests__/buildStudentRisk.test.ts
import { describe, it, expect } from "vitest";
import { buildStudentRisk } from "../buildStudentRisk";
import type { StudentRaw, StudentAnswerRaw } from "../types";

function makeStudent(overrides: Partial<StudentRaw> & { id?: string }): StudentRaw {
  return {
    id:            overrides.id ?? "s1",
    name:          overrides.name ?? "Test Student",
    studentNumber: overrides.studentNumber ?? "2023-0001",
    attempts:      overrides.attempts ?? [],
    answers:       overrides.answers ?? [],
  };
}

function makeAttempt(percent: number | null, passed: boolean | null, passingPercent = 75) {
  return { percent, passed, passingPercent };
}

describe("buildStudentRisk", () => {
  it("classifies high_risk when failCount >= 2", () => {
    const s = makeStudent({
      attempts: [makeAttempt(40, false), makeAttempt(45, false)],
    });
    const report = buildStudentRisk([s]);
    expect(report.highRisk).toHaveLength(1);
    expect(report.highRisk[0].studentId).toBe("s1");
    expect(report.highRisk[0].riskLevel).toBe("high_risk");
  });

  it("classifies at_risk when failCount === 1", () => {
    const s = makeStudent({ attempts: [makeAttempt(70, false)] });
    const report = buildStudentRisk([s]);
    expect(report.atRisk).toHaveLength(1);
    expect(report.atRisk[0].riskLevel).toBe("at_risk");
  });

  it("classifies at_risk when avg < passing threshold and no failures", () => {
    const s = makeStudent({
      attempts: [makeAttempt(60, true, 75)],
    });
    const report = buildStudentRisk([s]);
    expect(report.atRisk).toHaveLength(1);
  });

  it("classifies declining when trend is declining over 3+ attempts", () => {
    const s = makeStudent({
      attempts: [
        makeAttempt(90, true),
        makeAttempt(75, true),
        makeAttempt(55, true),
      ],
    });
    const report = buildStudentRisk([s]);
    expect(report.declining).toHaveLength(1);
    expect(report.declining[0].stats.trend).toBe("declining");
  });

  it("classifies no_activity when no attempts", () => {
    const s = makeStudent({ attempts: [] });
    const report = buildStudentRisk([s]);
    expect(report.noActivity).toHaveLength(1);
  });

  it("excludes healthy students from all arrays", () => {
    const s = makeStudent({
      attempts: [makeAttempt(85, true), makeAttempt(90, true), makeAttempt(88, true)],
    });
    const report = buildStudentRisk([s]);
    const total = report.highRisk.length + report.atRisk.length + report.declining.length + report.noActivity.length;
    expect(total).toBe(0);
  });

  it("high_risk wins over declining (priority)", () => {
    const s = makeStudent({
      attempts: [
        makeAttempt(90, false),
        makeAttempt(75, false),
        makeAttempt(55, false),
      ],
    });
    const report = buildStudentRisk([s]);
    expect(report.highRisk).toHaveLength(1);
    expect(report.declining).toHaveLength(0);
  });

  it("includes reasons with fail count", () => {
    const s = makeStudent({
      attempts: [makeAttempt(40, false), makeAttempt(45, false)],
    });
    const report = buildStudentRisk([s]);
    expect(report.highRisk[0].reasons).toContain("Failed 2 exams");
  });

  it("includes cognitive weakness reason when accuracy < 60%", () => {
    const answers: StudentAnswerRaw[] = [
      { isCorrect: false, cognitiveLevel: "Apply", topic: null },
      { isCorrect: false, cognitiveLevel: "Apply", topic: null },
      { isCorrect: false, cognitiveLevel: "Apply", topic: null },
    ];
    const s = makeStudent({
      attempts: [makeAttempt(40, false), makeAttempt(45, false)],
      answers,
    });
    const report = buildStudentRisk([s]);
    const reasons = report.highRisk[0].reasons;
    expect(reasons.some((r) => r.includes("Apply"))).toBe(true);
  });

  it("includes topic weakness reason when accuracy < 50%", () => {
    const answers: StudentAnswerRaw[] = [
      { isCorrect: false, cognitiveLevel: null, topic: "Algebra" },
      { isCorrect: false, cognitiveLevel: null, topic: "Algebra" },
      { isCorrect: false, cognitiveLevel: null, topic: "Algebra" },
    ];
    const s = makeStudent({
      attempts: [makeAttempt(40, false), makeAttempt(45, false)],
      answers,
    });
    const report = buildStudentRisk([s]);
    const reasons = report.highRisk[0].reasons;
    expect(reasons.some((r) => r.includes("Algebra"))).toBe(true);
  });

  it("caps reasons at 4", () => {
    const answers: StudentAnswerRaw[] = [
      { isCorrect: false, cognitiveLevel: "Apply", topic: "Algebra" },
      { isCorrect: false, cognitiveLevel: "Apply", topic: "Algebra" },
      { isCorrect: false, cognitiveLevel: "Apply", topic: "Algebra" },
      { isCorrect: false, cognitiveLevel: null, topic: "Geometry" },
      { isCorrect: false, cognitiveLevel: null, topic: "Geometry" },
      { isCorrect: false, cognitiveLevel: null, topic: "Geometry" },
    ];
    const s = makeStudent({
      attempts: [
        makeAttempt(90, false),
        makeAttempt(75, false),
        makeAttempt(55, false),
      ],
      answers,
    });
    const report = buildStudentRisk([s]);
    expect(report.highRisk[0].reasons.length).toBeLessThanOrEqual(4);
  });

  it("uses dynamic passing threshold from attempts", () => {
    // passingPercent is 60 so 65% should be "at_risk" based on avg score < threshold
    const s = makeStudent({
      attempts: [makeAttempt(65, true, 60), makeAttempt(65, true, 60)],
    });
    const report = buildStudentRisk([s]);
    // avg 65 > passing 60, no fails → healthy
    const total = report.highRisk.length + report.atRisk.length + report.declining.length + report.noActivity.length;
    expect(total).toBe(0);
  });

  it("stats.avgPassingThreshold is the mean of attempt passingPercents", () => {
    const s = makeStudent({
      attempts: [makeAttempt(40, false, 60), makeAttempt(40, false, 80)],
    });
    const report = buildStudentRisk([s]);
    expect(report.highRisk[0].stats.avgPassingThreshold).toBe(70);
  });
});
```

- [ ] **Step 4: Run tests to verify they fail**

Run: `npm test -- src/lib/analytics/__tests__/buildStudentRisk.test.ts`
Expected: FAIL (cannot find module `../buildStudentRisk`)

- [ ] **Step 5: Implement `buildStudentRisk.ts`**

```ts
// src/lib/analytics/buildStudentRisk.ts
import { computeSlope, TREND_SLOPE_THRESHOLD } from "./computeSlope";
import type {
  StudentRaw, StudentAnswerRaw,
  StudentRiskEntry, StudentRiskReport,
} from "./types";

export function buildStudentRisk(students: StudentRaw[]): StudentRiskReport {
  const report: StudentRiskReport = { highRisk: [], atRisk: [], declining: [], noActivity: [] };

  for (const s of students) {
    const attempts = s.attempts;
    const failCount = attempts.filter((a) => a.passed === false).length;
    const totalAttempts = attempts.length;

    const percents = attempts
      .map((a) => a.percent)
      .filter((p): p is number => p !== null);

    const avgPercent =
      percents.length > 0
        ? percents.reduce((sum, p) => sum + p, 0) / percents.length
        : null;

    const avgPassingThreshold =
      attempts.length > 0
        ? attempts.reduce((sum, a) => sum + a.passingPercent, 0) / attempts.length
        : 75;

    let trend: StudentRiskEntry["stats"]["trend"] = "insufficient_data";
    if (percents.length >= 3) {
      const slope = computeSlope(percents);
      if (slope > TREND_SLOPE_THRESHOLD)       trend = "improving";
      else if (slope < -TREND_SLOPE_THRESHOLD) trend = "declining";
      else                                     trend = "stable";
    }

    const stats: StudentRiskEntry["stats"] = {
      totalAttempts, failCount, avgPercent, avgPassingThreshold, trend,
    };

    let riskLevel: StudentRiskEntry["riskLevel"] | null = null;
    if (failCount >= 2) {
      riskLevel = "high_risk";
    } else if (failCount === 1 || (avgPercent !== null && avgPercent < avgPassingThreshold)) {
      riskLevel = "at_risk";
    } else if (trend === "declining") {
      riskLevel = "declining";
    } else if (totalAttempts === 0) {
      riskLevel = "no_activity";
    }

    if (!riskLevel) continue;

    const reasons = buildReasons(s, stats, trend, percents.length);

    const entry: StudentRiskEntry = {
      studentId: s.id,
      studentName: s.name,
      studentNumber: s.studentNumber,
      riskLevel,
      reasons,
      stats,
    };

    const key = riskLevelKey(riskLevel);
    report[key].push(entry);
  }

  return report;
}

function riskLevelKey(level: StudentRiskEntry["riskLevel"]): keyof StudentRiskReport {
  if (level === "high_risk")  return "highRisk";
  if (level === "at_risk")    return "atRisk";
  if (level === "declining")  return "declining";
  return "noActivity";
}

function buildReasons(
  s: StudentRaw,
  stats: StudentRiskEntry["stats"],
  trend: StudentRiskEntry["stats"]["trend"],
  nonNullPercentCount: number,
): string[] {
  const reasons: string[] = [];

  if (stats.failCount >= 2)      reasons.push(`Failed ${stats.failCount} exams`);
  else if (stats.failCount === 1) reasons.push(`Failed 1 exam`);

  if (stats.avgPercent !== null && stats.avgPercent < stats.avgPassingThreshold) {
    reasons.push(`Average score ${Math.round(stats.avgPercent)}%`);
  }

  if (trend === "declining") {
    reasons.push(`Declining trend across last ${nonNullPercentCount} exams`);
  }

  // Cognitive weakness: accuracy < 60%, worst first, up to 1
  const cogMap = buildAccuracyMap(s.answers, (a) => a.cognitiveLevel);
  if (cogMap.size > 0) {
    const worst = rankByAccuracy(cogMap)
      .filter(({ pct }) => pct < 60)
      .slice(0, 1);
    for (const { label, pct } of worst) {
      reasons.push(`Weak in ${label} questions (${pct}% accuracy)`);
    }
  }

  // Topic weakness: accuracy < 50%, worst first, up to 2
  const topicMap = buildAccuracyMap(s.answers, (a) => a.topic);
  if (topicMap.size > 0) {
    const worst = rankByAccuracy(topicMap)
      .filter(({ pct }) => pct < 50)
      .slice(0, 2);
    for (const { label, pct } of worst) {
      reasons.push(`Weak in ${label} (${pct}% accuracy)`);
    }
  }

  return reasons.slice(0, 4);
}

function buildAccuracyMap(
  answers: StudentAnswerRaw[],
  getKey: (a: StudentAnswerRaw) => string | null,
): Map<string, { correct: number; total: number }> {
  const map = new Map<string, { correct: number; total: number }>();
  for (const a of answers) {
    const key = getKey(a);
    if (!key) continue;
    const cur = map.get(key) ?? { correct: 0, total: 0 };
    cur.total += 1;
    if (a.isCorrect) cur.correct += 1;
    map.set(key, cur);
  }
  return map;
}

function rankByAccuracy(map: Map<string, { correct: number; total: number }>) {
  return [...map.entries()]
    .map(([label, { correct, total }]) => ({
      label,
      pct: Math.round(100 * correct / total),
    }))
    .sort((a, b) => a.pct - b.pct);
}
```

- [ ] **Step 6: Run tests and verify they pass**

Run: `npm test -- src/lib/analytics/__tests__/buildStudentRisk.test.ts`
Expected: all tests PASS

- [ ] **Step 7: Run existing report tests to confirm no regression**

Run: `npm test -- src/lib/admin/reports/__tests__/computeStudentAnalytics.test.ts`
Expected: all tests PASS (the refactored import should be transparent)

- [ ] **Step 8: Commit**

```bash
git add src/lib/analytics/computeSlope.ts src/lib/analytics/buildStudentRisk.ts src/lib/analytics/__tests__/buildStudentRisk.test.ts src/lib/admin/reports/analytics/computeStudentAnalytics.ts
git commit -m "feat(analytics): add computeSlope helper and buildStudentRisk builder"
```

---

## Task 3: `buildTopicMastery` (TDD)

**Files:**
- Create: `src/lib/analytics/buildTopicMastery.ts`
- Create: `src/lib/analytics/__tests__/buildTopicMastery.test.ts`

- [ ] **Step 1: Write failing tests**

```ts
// src/lib/analytics/__tests__/buildTopicMastery.test.ts
import { describe, it, expect } from "vitest";
import { buildTopicMastery } from "../buildTopicMastery";
import type { AnswerRaw } from "../types";

function makeAnswer(overrides: Partial<AnswerRaw>): AnswerRaw {
  return {
    isCorrect:    overrides.isCorrect ?? true,
    topic:        overrides.topic ?? null,
    aiDifficulty: overrides.aiDifficulty ?? null,
    aiCognitive:  overrides.aiCognitive ?? null,
  };
}

describe("buildTopicMastery", () => {
  it("returns null topicMastery when no answers have a topic", () => {
    const answers = [makeAnswer({ isCorrect: true }), makeAnswer({ isCorrect: false })];
    const result = buildTopicMastery(answers);
    expect(result.topicMastery).toBeNull();
  });

  it("returns null difficultyMastery when no answers have aiDifficulty", () => {
    const answers = [makeAnswer({ topic: "Math" })];
    const result = buildTopicMastery(answers);
    expect(result.difficultyMastery).toBeNull();
  });

  it("returns null cognitiveMastery when no answers have aiCognitive", () => {
    const answers = [makeAnswer({ topic: "Math" })];
    const result = buildTopicMastery(answers);
    expect(result.cognitiveMastery).toBeNull();
  });

  it("computes accuracy correctly for topic groups", () => {
    const answers = [
      makeAnswer({ isCorrect: true,  topic: "Algebra" }),
      makeAnswer({ isCorrect: true,  topic: "Algebra" }),
      makeAnswer({ isCorrect: false, topic: "Algebra" }),
      makeAnswer({ isCorrect: true,  topic: "Geometry" }),
    ];
    const result = buildTopicMastery(answers);
    expect(result.topicMastery).not.toBeNull();
    const algebra = result.topicMastery!.find((e) => e.label === "Algebra")!;
    expect(algebra.accuracy).toBeCloseTo(2 / 3);
    expect(algebra.answerCount).toBe(3);
  });

  it("sorts worst-first (ascending accuracy)", () => {
    const answers = [
      makeAnswer({ isCorrect: false, topic: "Hard Topic" }),
      makeAnswer({ isCorrect: false, topic: "Hard Topic" }),
      makeAnswer({ isCorrect: true,  topic: "Hard Topic" }),
      makeAnswer({ isCorrect: true,  topic: "Easy Topic" }),
      makeAnswer({ isCorrect: true,  topic: "Easy Topic" }),
      makeAnswer({ isCorrect: true,  topic: "Easy Topic" }),
    ];
    const result = buildTopicMastery(answers);
    const labels = result.topicMastery!.map((e) => e.label);
    expect(labels[0]).toBe("Hard Topic");
  });

  it("flags smallSample when answerCount < MIN_MASTERY_ANSWERS (3)", () => {
    const answers = [
      makeAnswer({ isCorrect: true, topic: "Tiny" }),
      makeAnswer({ isCorrect: true, topic: "Tiny" }),
      makeAnswer({ isCorrect: true, topic: "Big" }),
      makeAnswer({ isCorrect: false, topic: "Big" }),
      makeAnswer({ isCorrect: true, topic: "Big" }),
    ];
    const result = buildTopicMastery(answers);
    const tiny = result.topicMastery!.find((e) => e.label === "Tiny")!;
    const big  = result.topicMastery!.find((e) => e.label === "Big")!;
    expect(tiny.smallSample).toBe(true);
    expect(big.smallSample).toBe(false);
  });

  it("never drops groups with insufficient answers (includes them as smallSample)", () => {
    const answers = [makeAnswer({ isCorrect: true, topic: "Solo" })];
    const result = buildTopicMastery(answers);
    expect(result.topicMastery).toHaveLength(1);
    expect(result.topicMastery![0].smallSample).toBe(true);
  });

  it("coverage.totalAnswers counts all answers including untagged", () => {
    const answers = [
      makeAnswer({ isCorrect: true,  topic: "Math" }),
      makeAnswer({ isCorrect: false }),
      makeAnswer({ isCorrect: true  }),
    ];
    const result = buildTopicMastery(answers);
    expect(result.coverage.totalAnswers).toBe(3);
  });

  it("coverage.taggedAnswers counts answers with at least one non-null dimension", () => {
    const answers = [
      makeAnswer({ topic: "Math" }),
      makeAnswer({ aiDifficulty: "Easy" }),
      makeAnswer({}),
    ];
    const result = buildTopicMastery(answers);
    expect(result.coverage.taggedAnswers).toBe(2);
  });

  it("handles empty answer array", () => {
    const result = buildTopicMastery([]);
    expect(result.topicMastery).toBeNull();
    expect(result.difficultyMastery).toBeNull();
    expect(result.cognitiveMastery).toBeNull();
    expect(result.coverage.totalAnswers).toBe(0);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- src/lib/analytics/__tests__/buildTopicMastery.test.ts`
Expected: FAIL (cannot find module)

- [ ] **Step 3: Implement `buildTopicMastery.ts`**

```ts
// src/lib/analytics/buildTopicMastery.ts
import type { AnswerRaw, MasteryEntry, TopicMasteryResult } from "./types";
import { MIN_MASTERY_ANSWERS } from "./types";

export function buildTopicMastery(answers: AnswerRaw[]): TopicMasteryResult {
  const taggedAnswers = answers.filter(
    (a) => a.topic !== null || a.aiDifficulty !== null || a.aiCognitive !== null,
  ).length;

  return {
    topicMastery:      computeDimension(answers, (a) => a.topic),
    difficultyMastery: computeDimension(answers, (a) => a.aiDifficulty),
    cognitiveMastery:  computeDimension(answers, (a) => a.aiCognitive),
    coverage: { taggedAnswers, totalAnswers: answers.length },
  };
}

function computeDimension<K extends string>(
  answers: AnswerRaw[],
  getKey: (a: AnswerRaw) => K | null,
): MasteryEntry[] | null {
  const map = new Map<K, { correct: number; total: number }>();

  for (const a of answers) {
    const key = getKey(a);
    if (key === null) continue;
    const cur = map.get(key) ?? { correct: 0, total: 0 };
    cur.total += 1;
    if (a.isCorrect) cur.correct += 1;
    map.set(key, cur);
  }

  if (map.size === 0) return null;

  return [...map.entries()]
    .map(([label, { correct, total }]) => ({
      label,
      accuracy:    total > 0 ? correct / total : 0,
      answerCount: total,
      smallSample: total < MIN_MASTERY_ANSWERS,
    }))
    .sort((a, b) => a.accuracy - b.accuracy);
}
```

- [ ] **Step 4: Run tests and verify they pass**

Run: `npm test -- src/lib/analytics/__tests__/buildTopicMastery.test.ts`
Expected: all tests PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/analytics/buildTopicMastery.ts src/lib/analytics/__tests__/buildTopicMastery.test.ts
git commit -m "feat(analytics): add buildTopicMastery builder"
```

---

## Task 4: `buildExamQuality` (TDD)

**Files:**
- Create: `src/lib/analytics/buildExamQuality.ts`
- Create: `src/lib/analytics/__tests__/buildExamQuality.test.ts`

- [ ] **Step 1: Write failing tests**

```ts
// src/lib/analytics/__tests__/buildExamQuality.test.ts
import { describe, it, expect } from "vitest";
import { buildExamQuality } from "../buildExamQuality";
import type { ExamRaw, QuestionRaw } from "../types";

function makeExam(questions: QuestionRaw[], id = "e1"): ExamRaw {
  return { id, title: `Exam ${id}`, questions };
}

function makeQuestion(number: number, correctCount: number, totalAnswers: number): QuestionRaw {
  return { number, correctCount, totalAnswers };
}

describe("buildExamQuality", () => {
  it("flags too_difficult when difficultyIndex <= 0.20 and totalAnswers >= 5", () => {
    const exam = makeExam([makeQuestion(1, 1, 10)]);
    const [result] = buildExamQuality([exam]);
    expect(result.questions[0].flag).toBe("too_difficult");
    expect(result.questions[0].explanation).toMatch(/Too Difficult/);
  });

  it("flags too_easy when difficultyIndex >= 0.90 and totalAnswers >= 5", () => {
    const exam = makeExam([makeQuestion(1, 9, 10)]);
    const [result] = buildExamQuality([exam]);
    expect(result.questions[0].flag).toBe("too_easy");
    expect(result.questions[0].explanation).toMatch(/Too Easy/);
  });

  it("flags healthy when index is 0.21–0.89 and totalAnswers >= 5", () => {
    const exam = makeExam([makeQuestion(1, 5, 10)]);
    const [result] = buildExamQuality([exam]);
    expect(result.questions[0].flag).toBe("healthy");
  });

  it("flags unchecked when totalAnswers < 5", () => {
    const exam = makeExam([makeQuestion(1, 3, 4)]);
    const [result] = buildExamQuality([exam]);
    expect(result.questions[0].flag).toBe("unchecked");
    expect(result.questions[0].explanation).toMatch(/Insufficient data/);
  });

  it("flags unchecked when totalAnswers === 0", () => {
    const exam = makeExam([makeQuestion(1, 0, 0)]);
    const [result] = buildExamQuality([exam]);
    expect(result.questions[0].flag).toBe("unchecked");
  });

  it("unchecked questions are NOT included in flaggedCount", () => {
    const exam = makeExam([
      makeQuestion(1, 0, 3),
      makeQuestion(2, 1, 10),
    ]);
    const [result] = buildExamQuality([exam]);
    expect(result.flaggedCount).toBe(1);
    expect(result.uncheckedCount).toBe(1);
  });

  it("flaggedCount counts only too_easy + too_difficult", () => {
    const exam = makeExam([
      makeQuestion(1, 1, 10),
      makeQuestion(2, 9, 10),
      makeQuestion(3, 5, 10),
    ]);
    const [result] = buildExamQuality([exam]);
    expect(result.flaggedCount).toBe(2);
    expect(result.healthyCount).toBe(1);
  });

  it("returns one result per exam", () => {
    const exams = [
      makeExam([makeQuestion(1, 5, 10)], "e1"),
      makeExam([makeQuestion(1, 1, 10)], "e2"),
    ];
    const results = buildExamQuality(exams);
    expect(results).toHaveLength(2);
    expect(results[0].examId).toBe("e1");
    expect(results[1].examId).toBe("e2");
  });

  it("explanation includes the formatted difficultyIndex", () => {
    const exam = makeExam([makeQuestion(1, 2, 10)]);
    const [result] = buildExamQuality([exam]);
    expect(result.questions[0].explanation).toContain("0.20");
  });

  it("totalQuestions reflects the number of questions in the exam", () => {
    const exam = makeExam([
      makeQuestion(1, 5, 10),
      makeQuestion(2, 5, 10),
      makeQuestion(3, 5, 10),
    ]);
    const [result] = buildExamQuality([exam]);
    expect(result.totalQuestions).toBe(3);
  });

  it("handles exam with no questions", () => {
    const exam = makeExam([]);
    const [result] = buildExamQuality([exam]);
    expect(result.totalQuestions).toBe(0);
    expect(result.flaggedCount).toBe(0);
    expect(result.healthyCount).toBe(0);
    expect(result.uncheckedCount).toBe(0);
  });

  it("unchecked explanation uses singular 'answer' when totalAnswers === 1", () => {
    const exam = makeExam([makeQuestion(1, 1, 1)]);
    const [result] = buildExamQuality([exam]);
    expect(result.questions[0].explanation).toMatch(/1 answer[^s]/);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- src/lib/analytics/__tests__/buildExamQuality.test.ts`
Expected: FAIL (cannot find module)

- [ ] **Step 3: Implement `buildExamQuality.ts`**

```ts
// src/lib/analytics/buildExamQuality.ts
import type {
  ExamRaw, ExamQualityResult, QuestionQuality, QuestionQualityFlag,
} from "./types";
import { MIN_QUALITY_ANSWERS } from "./types";

export function buildExamQuality(exams: ExamRaw[]): ExamQualityResult[] {
  return exams.map((exam) => {
    const questions: QuestionQuality[] = exam.questions.map((q) => classifyQuestion(q));

    const flaggedCount   = questions.filter((q) => q.flag === "too_easy" || q.flag === "too_difficult").length;
    const healthyCount   = questions.filter((q) => q.flag === "healthy").length;
    const uncheckedCount = questions.filter((q) => q.flag === "unchecked").length;

    return {
      examId:         exam.id,
      examTitle:      exam.title,
      totalQuestions: exam.questions.length,
      flaggedCount,
      healthyCount,
      uncheckedCount,
      questions,
    };
  });
}

function classifyQuestion(q: ExamRaw["questions"][number]): QuestionQuality {
  const { number, correctCount, totalAnswers } = q;
  const difficultyIndex = totalAnswers > 0 ? correctCount / totalAnswers : 0;

  if (totalAnswers < MIN_QUALITY_ANSWERS) {
    return {
      number,
      difficultyIndex,
      flag:        "unchecked",
      explanation: `Insufficient data (${totalAnswers} answer${totalAnswers === 1 ? "" : "s"})`,
    };
  }

  let flag: QuestionQualityFlag;
  let explanation: string;
  const idxStr = difficultyIndex.toFixed(2);

  if (difficultyIndex <= 0.20) {
    flag        = "too_difficult";
    explanation = `Too Difficult (index ${idxStr})`;
  } else if (difficultyIndex >= 0.90) {
    flag        = "too_easy";
    explanation = `Too Easy (index ${idxStr})`;
  } else {
    flag        = "healthy";
    explanation = `Healthy (index ${idxStr})`;
  }

  return { number, difficultyIndex, flag, explanation };
}
```

- [ ] **Step 4: Run tests and verify they pass**

Run: `npm test -- src/lib/analytics/__tests__/buildExamQuality.test.ts`
Expected: all tests PASS

- [ ] **Step 5: Run full test suite to confirm no regressions**

Run: `npm test`
Expected: all tests PASS

- [ ] **Step 6: Commit**

```bash
git add src/lib/analytics/buildExamQuality.ts src/lib/analytics/__tests__/buildExamQuality.test.ts
git commit -m "feat(analytics): add buildExamQuality builder"
```

---

## Task 5: `getAnalytics.ts` — Prisma façade

**Files:**
- Create: `src/lib/analytics/getAnalytics.ts`

This is the only file in the analytics namespace that imports Prisma. It fetches raw data, normalises AI metadata strings, and calls the appropriate builder.

- [ ] **Step 1: Create `getAnalytics.ts`**

```ts
// src/lib/analytics/getAnalytics.ts
import { prisma } from "@/lib/db";
import { buildStudentRisk } from "./buildStudentRisk";
import { buildTopicMastery } from "./buildTopicMastery";
import { buildExamQuality }  from "./buildExamQuality";
import type {
  AnalyticsScope,
  DifficultyLevel, CognitiveLevel,
  AnswerRaw, ExamRaw, StudentRaw,
  StudentRiskReport, TopicMasteryResult, ExamQualityResult,
} from "./types";

// ── Normalisation helpers ────────────────────────────────────────────────────

const DIFFICULTY_SET = new Set<string>(["Easy", "Medium", "Hard"]);
const COGNITIVE_SET  = new Set<string>([
  "Remember", "Understand", "Apply", "Analyze", "Evaluate", "Create",
]);

function normDifficulty(v: string | null): DifficultyLevel | null {
  return v && DIFFICULTY_SET.has(v) ? (v as DifficultyLevel) : null;
}

function normCognitive(v: string | null): CognitiveLevel | null {
  return v && COGNITIVE_SET.has(v) ? (v as CognitiveLevel) : null;
}

// ── Scope → Prisma WHERE helpers ─────────────────────────────────────────────

function studentWhere(scope: AnalyticsScope) {
  if (scope.type === "exam")        return { attempts: { some: { examId: scope.examId } } };
  if (scope.type === "class")       return { enrollments: { some: { classId: scope.classId } } };
  if (scope.type === "faculty")     return { enrollments: { some: { class: { facultyId: scope.facultyId } } } };
  return {};
}

function attemptWhere(scope: AnalyticsScope) {
  const base = { status: "SUBMITTED" as const };
  if (scope.type === "exam")    return { ...base, examId: scope.examId };
  if (scope.type === "class")   return { ...base, exam: { classId: scope.classId } };
  if (scope.type === "faculty") return { ...base, exam: { class: { facultyId: scope.facultyId } } };
  return base;
}

function examWhere(scope: AnalyticsScope) {
  if (scope.type === "exam")    return { id: scope.examId };
  if (scope.type === "class")   return { classId: scope.classId };
  if (scope.type === "faculty") return { class: { facultyId: scope.facultyId } };
  return {};
}

// ── Public façade ─────────────────────────────────────────────────────────────

export async function getStudentRisk(scope: AnalyticsScope): Promise<StudentRiskReport> {
  const rows = await prisma.studentProfile.findMany({
    where: studentWhere(scope),
    select: {
      id:            true,
      firstName:     true,
      lastName:      true,
      studentNumber: true,
      attempts: {
        where:   attemptWhere(scope),
        orderBy: { enteredAt: "asc" },
        select: {
          percent: true,
          passed:  true,
          exam:    { select: { passingPercent: true } },
          answers: {
            select: {
              isCorrect: true,
              question:  { select: { aiCognitiveLevel: true, topic: true } },
            },
          },
        },
      },
    },
  });

  const students: StudentRaw[] = rows.map((r) => ({
    id:            r.id,
    name:          `${r.firstName} ${r.lastName}`,
    studentNumber: r.studentNumber,
    attempts: r.attempts.map((a) => ({
      percent:        a.percent,
      passed:         a.passed,
      passingPercent: a.exam.passingPercent,
    })),
    answers: r.attempts.flatMap((a) =>
      a.answers.map((ans) => ({
        isCorrect:      ans.isCorrect,
        cognitiveLevel: normCognitive(ans.question?.aiCognitiveLevel ?? null),
        topic:          ans.question?.topic ?? null,
      })),
    ),
  }));

  return buildStudentRisk(students);
}

export async function getTopicMastery(scope: AnalyticsScope): Promise<TopicMasteryResult> {
  const rows = await prisma.attemptAnswer.findMany({
    where: { attempt: attemptWhere(scope) },
    select: {
      isCorrect: true,
      question: {
        select: { topic: true, aiDifficulty: true, aiCognitiveLevel: true },
      },
    },
  });

  const answers: AnswerRaw[] = rows.map((r) => ({
    isCorrect:    r.isCorrect,
    topic:        r.question?.topic ?? null,
    aiDifficulty: normDifficulty(r.question?.aiDifficulty ?? null),
    aiCognitive:  normCognitive(r.question?.aiCognitiveLevel ?? null),
  }));

  return buildTopicMastery(answers);
}

export async function getExamQuality(scope: AnalyticsScope): Promise<ExamQualityResult[]> {
  const exams = await prisma.exam.findMany({
    where: examWhere(scope),
    select: {
      id:    true,
      title: true,
      questions: {
        select: {
          id:     true,
          number: true,
          attemptAnswers: {
            where:  { attempt: { status: "SUBMITTED" } },
            select: { isCorrect: true },
          },
        },
      },
    },
  });

  const examRaws: ExamRaw[] = exams.map((e) => ({
    id:    e.id,
    title: e.title,
    questions: e.questions.map((q) => ({
      number:       q.number,
      correctCount: q.attemptAnswers.filter((a) => a.isCorrect).length,
      totalAnswers: q.attemptAnswers.length,
    })),
  }));

  return buildExamQuality(examRaws);
}
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit 2>&1 | head -30`
Expected: only the pre-existing `OmrUploadModal.tsx:471` error; no new errors.

- [ ] **Step 3: Commit**

```bash
git add src/lib/analytics/getAnalytics.ts
git commit -m "feat(analytics): add getAnalytics facade with Prisma queries"
```

---

## Task 6: Navigation + `/admin/intelligence` page + `IntelligenceShell.tsx`

**Files:**
- Modify: `src/lib/nav-config.ts`
- Modify: `src/components/Sidebar.tsx`
- Create: `src/app/(admin)/admin/intelligence/page.tsx`
- Create: `src/app/(admin)/admin/intelligence/IntelligenceShell.tsx`

- [ ] **Step 1: Update `src/lib/nav-config.ts`**

Add `"intelligence"` to the `IconKey` union and insert the nav item between Reports and Scheduled Reports:

```ts
// In the IconKey type, add "intelligence":
export type IconKey =
  | "dashboard"
  | "classes"
  | "notifications"
  | "users"
  | "academic-years"
  | "exams"
  | "reports"
  | "intelligence"
  | "scheduled-reports";
```

In the `adminNav` ANALYTICS group, change:
```ts
{
  label: "ANALYTICS",
  items: [
    {
      href: "/admin/reports",
      label: "Reports",
      iconKey: "reports",
      isActive: (p) => p.startsWith("/admin/reports"),
    },
    {
      href: "/admin/intelligence",
      label: "Intelligence",
      iconKey: "intelligence",
      isActive: (p) => p.startsWith("/admin/intelligence"),
    },
    {
      href: "/admin/scheduled-reports",
      label: "Scheduled Reports",
      iconKey: "scheduled-reports",
      isActive: (p) => p.startsWith("/admin/scheduled-reports"),
    },
  ],
},
```

- [ ] **Step 2: Update `src/components/Sidebar.tsx`**

Add `IconBrain` function after `IconClock` (around line 80):

```tsx
function IconBrain() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9.5 2A2.5 2.5 0 017 4.5v.5H6a4 4 0 00-4 4v1a4 4 0 004 4h.5v.5A2.5 2.5 0 009.5 17h1a2.5 2.5 0 002.5-2.5V14h.5a4 4 0 004-4v-1a4 4 0 00-4-4H13v-.5A2.5 2.5 0 0010.5 2h-1z" />
      <line x1="9" y1="9" x2="9" y2="12" /><line x1="12" y1="9" x2="12" y2="12" />
    </svg>
  );
}
```

In the `ICON_MAP`, add the `"intelligence"` entry:

```ts
const ICON_MAP: Record<string, React.ReactNode> = {
  dashboard: <IconDashboard />,
  classes: <IconClasses />,
  notifications: <IconNotifications />,
  users: <IconUsers />,
  "academic-years": <IconCalendar />,
  exams: <IconExams />,
  reports: <IconReports />,
  intelligence: <IconBrain />,
  "scheduled-reports": <IconClock />,
};
```

- [ ] **Step 3: Create `src/app/(admin)/admin/intelligence/page.tsx`**

```tsx
// src/app/(admin)/admin/intelligence/page.tsx
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { getStudentRisk, getTopicMastery, getExamQuality } from "@/lib/analytics/getAnalytics";
import { IntelligenceShell } from "./IntelligenceShell";

export default async function IntelligencePage() {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") redirect("/login");

  const [riskReport, mastery, qualityResults, allStudents] = await Promise.all([
    getStudentRisk({ type: "institution" }),
    getTopicMastery({ type: "institution" }),
    getExamQuality({ type: "institution" }),
    prisma.studentProfile.findMany({
      select: { id: true, firstName: true, lastName: true, studentNumber: true },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    }),
  ]);

  return (
    <div className="space-y-6">
      <h1 className="page-title">Intelligence</h1>
      <IntelligenceShell
        riskReport={riskReport}
        mastery={mastery}
        qualityResults={qualityResults}
        allStudents={allStudents}
      />
    </div>
  );
}
```

- [ ] **Step 4: Create `src/app/(admin)/admin/intelligence/IntelligenceShell.tsx`**

```tsx
// src/app/(admin)/admin/intelligence/IntelligenceShell.tsx
"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody } from "@/components/ui/Card";
import type {
  StudentRiskReport, StudentRiskEntry,
  TopicMasteryResult, MasteryEntry,
  ExamQualityResult,
} from "@/lib/analytics/types";

type AllStudent = { id: string; firstName: string; lastName: string; studentNumber: string };
type Tab = "risk" | "mastery" | "quality";

type Props = {
  riskReport:     StudentRiskReport;
  mastery:        TopicMasteryResult;
  qualityResults: ExamQualityResult[];
  allStudents:    AllStudent[];
};

const RISK_VARIANT: Record<StudentRiskEntry["riskLevel"], "danger" | "warning" | "default"> = {
  high_risk:   "danger",
  at_risk:     "warning",
  declining:   "warning",
  no_activity: "default",
};

const RISK_LABEL: Record<StudentRiskEntry["riskLevel"], string> = {
  high_risk:   "High Risk",
  at_risk:     "At Risk",
  declining:   "Declining",
  no_activity: "No Activity",
};

export function IntelligenceShell({ riskReport, mastery, qualityResults, allStudents }: Props) {
  const [activeTab, setActiveTab] = useState<Tab>("risk");
  const [showAll, setShowAll] = useState(false);

  const tabs: [Tab, string][] = [
    ["risk",    "Student Risk"],
    ["mastery", "Topic Mastery"],
    ["quality", "Exam Quality"],
  ];

  return (
    <div className="space-y-4">
      {/* Tab bar */}
      <div className="flex gap-0 border-b border-slate-200 dark:border-zinc-700">
        {tabs.map(([tab, label]) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
              activeTab === tab
                ? "border-brand-600 text-brand-700 dark:text-brand-400"
                : "border-transparent text-slate-500 hover:text-slate-700 dark:text-zinc-400 hover:border-slate-300"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {activeTab === "risk" && (
        <RiskTab report={riskReport} showAll={showAll} onToggle={setShowAll} allStudents={allStudents} />
      )}
      {activeTab === "mastery" && <MasteryTab mastery={mastery} />}
      {activeTab === "quality" && <QualityTab results={qualityResults} />}
    </div>
  );
}

// ── Risk Tab ─────────────────────────────────────────────────────────────────

function RiskTab({
  report,
  showAll,
  onToggle,
  allStudents,
}: {
  report: StudentRiskReport;
  showAll: boolean;
  onToggle: (v: boolean) => void;
  allStudents: AllStudent[];
}) {
  const totalFlagged =
    report.highRisk.length + report.atRisk.length +
    report.declining.length + report.noActivity.length;

  const allEmpty = totalFlagged === 0;

  const sections: [string, string, StudentRiskEntry[]][] = [
    ["🔴", "High Risk",   report.highRisk],
    ["🟡", "At Risk",     report.atRisk],
    ["🟠", "Declining",   report.declining],
    ["⚪", "No Activity", report.noActivity],
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <p className="text-sm text-slate-600 dark:text-zinc-400">
          {totalFlagged > 0
            ? <><span className="font-semibold text-slate-800 dark:text-zinc-100">{totalFlagged}</span> student{totalFlagged !== 1 ? "s" : ""} flagged for attention</>
            : "All students are currently on track."}
        </p>
        <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-zinc-400 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={showAll}
            onChange={(e) => onToggle(e.target.checked)}
            className="rounded border-slate-300 dark:border-zinc-600 text-brand-600"
          />
          Show all students
        </label>
      </div>

      {allEmpty && !showAll ? (
        <Card><CardBody><p className="text-sm text-slate-500 dark:text-zinc-400 text-center py-4">All students are currently on track.</p></CardBody></Card>
      ) : (
        sections.map(([emoji, label, entries]) => entries.length === 0 ? null : (
          <div key={label} className="space-y-2">
            <div className="flex items-center gap-2">
              <span className="text-base">{emoji}</span>
              <h3 className="text-sm font-semibold text-slate-700 dark:text-zinc-200">{label}</h3>
              <Badge variant="info">{entries.length}</Badge>
            </div>
            <Card>
              <div className="divide-y divide-slate-50 dark:divide-zinc-800">
                {entries.map((e) => (
                  <RiskRow key={e.studentId} entry={e} />
                ))}
              </div>
            </Card>
          </div>
        ))
      )}

      {showAll && (
        <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-zinc-700">
          <h3 className="text-sm font-semibold text-slate-500 dark:text-zinc-400">All Students ({allStudents.length})</h3>
          <Card>
            <div className="divide-y divide-slate-50 dark:divide-zinc-800">
              {allStudents.map((s) => (
                <div key={s.id} className="flex items-center gap-3 px-4 py-2 text-sm">
                  <span className="font-mono text-xs text-slate-400 w-24 shrink-0">{s.studentNumber}</span>
                  <span className="text-slate-700 dark:text-zinc-200">{s.lastName}, {s.firstName}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}

function RiskRow({ entry }: { entry: StudentRiskEntry }) {
  return (
    <div className="flex items-start gap-3 px-4 py-3">
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-medium text-sm text-slate-800 dark:text-zinc-100">{entry.studentName}</span>
          <span className="font-mono text-xs text-slate-400">{entry.studentNumber}</span>
          <Badge variant={RISK_VARIANT[entry.riskLevel]}>{RISK_LABEL[entry.riskLevel]}</Badge>
        </div>
        {entry.reasons.length > 0 && (
          <div className="flex flex-wrap gap-1 mt-1.5">
            {entry.reasons.map((r) => (
              <span key={r} className="inline-block text-xs bg-slate-100 dark:bg-zinc-700 text-slate-600 dark:text-zinc-300 rounded-full px-2 py-0.5">
                {r}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Mastery Tab ───────────────────────────────────────────────────────────────

function MasteryTab({ mastery }: { mastery: TopicMasteryResult }) {
  const allNull = !mastery.topicMastery && !mastery.difficultyMastery && !mastery.cognitiveMastery;

  if (allNull) {
    return (
      <Card>
        <CardBody>
          <p className="text-sm text-slate-500 dark:text-zinc-400 text-center py-4">
            No tagged question data available for this view yet.
          </p>
        </CardBody>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-500 dark:text-zinc-400">
        <span className="font-semibold text-slate-700 dark:text-zinc-200">{mastery.coverage.taggedAnswers}</span>
        {" of "}
        <span className="font-semibold text-slate-700 dark:text-zinc-200">{mastery.coverage.totalAnswers}</span>
        {" answers tagged"}
      </p>

      {mastery.topicMastery && (
        <MasterySection title="Topics" entries={mastery.topicMastery} />
      )}
      {mastery.difficultyMastery && (
        <MasterySection title="Difficulty" entries={mastery.difficultyMastery} />
      )}
      {mastery.cognitiveMastery && (
        <MasterySection title="Cognitive Level" entries={mastery.cognitiveMastery} />
      )}
    </div>
  );
}

function MasterySection({ title, entries }: { title: string; entries: MasteryEntry[] }) {
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold text-slate-700 dark:text-zinc-200">{title}</h3>
      <Card>
        <div className="divide-y divide-slate-50 dark:divide-zinc-800">
          {entries.map((e) => (
            <div key={e.label} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              <span className="flex-1 text-slate-700 dark:text-zinc-200">
                {e.smallSample && <span className="text-slate-400 mr-1">~</span>}
                {e.label}
              </span>
              <span className="font-mono text-xs text-slate-500 dark:text-zinc-400">
                {Math.round(e.accuracy * 100)}%
              </span>
              <span className="text-xs text-slate-400">({e.answerCount} ans)</span>
              {e.smallSample && (
                <span className="text-xs text-amber-600 dark:text-amber-400">(small sample)</span>
              )}
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

// ── Quality Tab ───────────────────────────────────────────────────────────────

function QualityTab({ results }: { results: ExamQualityResult[] }) {
  const totalAnalyzed = results.length;
  const totalFlagged  = results.filter((r) => r.flaggedCount > 0).length;
  const flaggedExams  = results.filter((r) => r.flaggedCount > 0);

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600 dark:text-zinc-400">
        <span className="font-semibold text-slate-800 dark:text-zinc-100">{totalAnalyzed}</span>
        {" exams analyzed · "}
        <span className="font-semibold text-slate-800 dark:text-zinc-100">{totalFlagged}</span>
        {" require attention"}
      </p>

      {flaggedExams.length === 0 ? (
        <Card>
          <CardBody>
            <p className="text-sm text-slate-500 dark:text-zinc-400 text-center py-4">
              All examined questions are within the healthy difficulty range.
            </p>
          </CardBody>
        </Card>
      ) : (
        <div className="space-y-3">
          {flaggedExams.map((exam) => (
            <ExamQualityCard key={exam.examId} exam={exam} />
          ))}
        </div>
      )}
    </div>
  );
}

const FLAG_VARIANT: Record<string, "danger" | "warning" | "success" | "default"> = {
  too_difficult: "danger",
  too_easy:      "warning",
  healthy:       "success",
  unchecked:     "default",
};

function ExamQualityCard({ exam }: { exam: ExamQualityResult }) {
  const [expanded, setExpanded] = useState(false);
  const flagged = exam.questions.filter(
    (q) => q.flag === "too_easy" || q.flag === "too_difficult",
  );

  return (
    <Card>
      <button
        className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-zinc-700/30 transition-colors"
        onClick={() => setExpanded((v) => !v)}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-sm font-medium text-slate-800 dark:text-zinc-100 truncate">{exam.examTitle}</span>
          <Badge variant="danger">{exam.flaggedCount} flagged</Badge>
        </div>
        <span className="text-slate-400 text-xs ml-2">{expanded ? "▲" : "▼"}</span>
      </button>

      {expanded && (
        <div className="border-t border-slate-100 dark:border-zinc-700 divide-y divide-slate-50 dark:divide-zinc-800">
          {flagged.map((q) => (
            <div key={q.number} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              <span className="text-slate-500 dark:text-zinc-400 w-12 shrink-0">Q{q.number}</span>
              <Badge variant={FLAG_VARIANT[q.flag] ?? "default"}>{q.flag.replace("_", " ")}</Badge>
              <span className="text-slate-600 dark:text-zinc-300 text-xs">{q.explanation}</span>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
```

- [ ] **Step 5: Verify TypeScript compiles**

Run: `npx tsc --noEmit 2>&1 | head -30`
Expected: only the pre-existing `OmrUploadModal.tsx:471` error.

- [ ] **Step 6: Commit**

```bash
git add src/lib/nav-config.ts src/components/Sidebar.tsx src/app/(admin)/admin/intelligence/page.tsx src/app/(admin)/admin/intelligence/IntelligenceShell.tsx
git commit -m "feat(intelligence): add admin Intelligence page with three-tab shell"
```

---

## Task 7: `ExamQualityPanel` + `TopicMasteryPanel` (faculty)

**Files:**
- Create: `src/app/(faculty)/faculty/exams/[examId]/results/ExamQualityPanel.tsx`
- Create: `src/app/(faculty)/faculty/exams/[examId]/results/TopicMasteryPanel.tsx`
- Modify: `src/app/(faculty)/faculty/exams/[examId]/results/page.tsx`

- [ ] **Step 1: Create `ExamQualityPanel.tsx`**

```tsx
// src/app/(faculty)/faculty/exams/[examId]/results/ExamQualityPanel.tsx
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import type { ExamQualityResult } from "@/lib/analytics/types";

const FLAG_VARIANT: Record<string, "danger" | "warning" | "success" | "default"> = {
  too_difficult: "danger",
  too_easy:      "warning",
  healthy:       "success",
  unchecked:     "default",
};

export function ExamQualityPanel({ result }: { result: ExamQualityResult }) {
  if (result.flaggedCount === 0 && result.uncheckedCount === 0) return null;

  const showQuestions = result.questions.filter(
    (q) => q.flag === "too_easy" || q.flag === "too_difficult",
  );

  return (
    <Card>
      <CardHeader>
        <h2 className="card-title">Exam Quality</h2>
        <div className="flex items-center gap-2">
          {result.flaggedCount > 0 && (
            <Badge variant="danger">{result.flaggedCount} flagged</Badge>
          )}
          {result.uncheckedCount > 0 && (
            <Badge variant="default">{result.uncheckedCount} unchecked</Badge>
          )}
        </div>
      </CardHeader>
      <CardBody className="p-0">
        {showQuestions.length === 0 ? (
          <p className="px-5 py-4 text-sm text-slate-500 dark:text-zinc-400">
            No difficulty flags — all questions are within the healthy range or have insufficient data.
          </p>
        ) : (
          <div className="divide-y divide-slate-50 dark:divide-zinc-800">
            {showQuestions.map((q) => (
              <div key={q.number} className="flex items-center gap-3 px-5 py-3 text-sm">
                <span className="text-slate-500 dark:text-zinc-400 w-12 shrink-0 font-mono text-xs">Q{q.number}</span>
                <Badge variant={FLAG_VARIANT[q.flag] ?? "default"}>{q.flag.replace("_", " ")}</Badge>
                <span className="text-slate-600 dark:text-zinc-300 text-xs">{q.explanation}</span>
              </div>
            ))}
          </div>
        )}
      </CardBody>
    </Card>
  );
}
```

- [ ] **Step 2: Create `TopicMasteryPanel.tsx`**

```tsx
// src/app/(faculty)/faculty/exams/[examId]/results/TopicMasteryPanel.tsx
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import type { TopicMasteryResult, MasteryEntry } from "@/lib/analytics/types";

export function TopicMasteryPanel({ result }: { result: TopicMasteryResult }) {
  const allNull =
    !result.topicMastery && !result.difficultyMastery && !result.cognitiveMastery;

  return (
    <Card>
      <CardHeader>
        <h2 className="card-title">Topic Mastery</h2>
        <span className="caption-text text-xs text-slate-400">
          {result.coverage.taggedAnswers} / {result.coverage.totalAnswers} answers tagged
        </span>
      </CardHeader>
      <CardBody>
        {allNull ? (
          <p className="text-sm text-slate-500 dark:text-zinc-400">
            No tagged question data available for this view yet.
          </p>
        ) : (
          <div className="space-y-5">
            {result.topicMastery && (
              <MasterySection title="Topics" entries={result.topicMastery} />
            )}
            {result.difficultyMastery && (
              <MasterySection title="Difficulty" entries={result.difficultyMastery} />
            )}
            {result.cognitiveMastery && (
              <MasterySection title="Cognitive Level" entries={result.cognitiveMastery} />
            )}
          </div>
        )}
      </CardBody>
    </Card>
  );
}

function MasterySection({ title, entries }: { title: string; entries: MasteryEntry[] }) {
  return (
    <div className="space-y-2">
      <h3 className="text-xs font-semibold text-slate-500 dark:text-zinc-400 uppercase tracking-wider">{title}</h3>
      <div className="space-y-1">
        {entries.map((e) => (
          <div key={e.label} className="flex items-center gap-2 text-sm">
            <span className="flex-1 text-slate-700 dark:text-zinc-200">
              {e.smallSample && <span className="text-slate-400 mr-1">~</span>}
              {e.label}
              {e.smallSample && (
                <span className="ml-1 text-xs text-amber-600 dark:text-amber-400">(small sample)</span>
              )}
            </span>
            <span className="font-mono text-xs text-slate-500 dark:text-zinc-400">
              {Math.round(e.accuracy * 100)}%
            </span>
            <span className="text-xs text-slate-400">({e.answerCount})</span>
          </div>
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Modify `src/app/(faculty)/faculty/exams/[examId]/results/page.tsx`**

At the top, add imports after the existing import block:

```ts
import { getExamQuality, getTopicMastery } from "@/lib/analytics/getAnalytics";
import { ExamQualityPanel } from "./ExamQualityPanel";
import { TopicMasteryPanel } from "./TopicMasteryPanel";
```

In the `ResultsPage` function, after `if (exam.class.facultyId !== user.facultyId) redirect("/faculty");`, add parallel fetches:

```ts
const [examQualityResults, topicMastery] = await Promise.all([
  getExamQuality({ type: "exam", examId: params.examId }),
  getTopicMastery({ type: "exam", examId: params.examId }),
]);
const examQuality = examQualityResults[0];
```

At the end of the JSX return, before the final closing `</div>` (after the `pendingStudents` card around line 617), add:

```tsx
      {examQuality && <ExamQualityPanel result={examQuality} />}
      <TopicMasteryPanel result={topicMastery} />
```

- [ ] **Step 4: Verify TypeScript compiles**

Run: `npx tsc --noEmit 2>&1 | head -30`
Expected: only the pre-existing `OmrUploadModal.tsx:471` error.

- [ ] **Step 5: Commit**

```bash
git add "src/app/(faculty)/faculty/exams/[examId]/results/ExamQualityPanel.tsx" "src/app/(faculty)/faculty/exams/[examId]/results/TopicMasteryPanel.tsx" "src/app/(faculty)/faculty/exams/[examId]/results/page.tsx"
git commit -m "feat(intelligence): add ExamQualityPanel and TopicMasteryPanel to faculty results page"
```

---

## Task 8: Student risk badge on faculty class detail page

**Files:**
- Modify: `src/app/(faculty)/faculty/classes/[classId]/page.tsx`

- [ ] **Step 1: Modify `src/app/(faculty)/faculty/classes/[classId]/page.tsx`**

Add import at the top of the file (after existing imports):

```ts
import { getStudentRisk } from "@/lib/analytics/getAnalytics";
import type { StudentRiskEntry } from "@/lib/analytics/types";
```

In the `ClassDetail` server component, after `if (klass.facultyId !== user.facultyId) redirect("/faculty");`, add:

```ts
  const riskReport = await getStudentRisk({ type: "class", classId: params.classId });

  const riskMap = new Map<string, StudentRiskEntry>();
  for (const entry of [
    ...riskReport.highRisk,
    ...riskReport.atRisk,
    ...riskReport.declining,
    ...riskReport.noActivity,
  ]) {
    riskMap.set(entry.studentId, entry);
  }
```

Add constants for risk display after the existing `statusVariant` constant:

```ts
const RISK_VARIANT = {
  high_risk:   "danger",
  at_risk:     "warning",
  declining:   "warning",
  no_activity: "default",
} as const;

const RISK_LABEL = {
  high_risk:   "High Risk",
  at_risk:     "At Risk",
  declining:   "Declining",
  no_activity: "No Activity",
} as const;
```

In the student table `<THead>`, add a new column header after `<TH>Email</TH>`:

```tsx
<TH>Risk</TH>
```

In the student table body row (`<TR key={e.studentId}>`), add a new `<TD>` after the email cell:

```tsx
                    <TD>
                      {(() => {
                        const entry = riskMap.get(e.studentId);
                        if (!entry) return null;
                        return (
                          <Badge variant={RISK_VARIANT[entry.riskLevel]}>
                            {RISK_LABEL[entry.riskLevel]}
                          </Badge>
                        );
                      })()}
                    </TD>
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit 2>&1 | head -30`
Expected: only the pre-existing `OmrUploadModal.tsx:471` error.

- [ ] **Step 3: Run full test suite**

Run: `npm test`
Expected: all tests PASS

- [ ] **Step 4: Commit**

```bash
git add "src/app/(faculty)/faculty/classes/[classId]/page.tsx"
git commit -m "feat(intelligence): add student risk badge column to class detail page"
```

---

## Self-Review Checklist

**Spec coverage:**

| Spec requirement | Task |
|---|---|
| `AnalyticsScope` type union | Task 1 |
| `DifficultyLevel`, `CognitiveLevel` literal unions | Task 1 |
| `MIN_MASTERY_ANSWERS = 3`, `MIN_QUALITY_ANSWERS = 5` | Task 1 |
| All raw input types | Task 1 |
| All result types | Task 1 |
| `buildStudentRisk` — dynamic threshold, priority-ordered risk, reasons capped at 4 | Task 2 |
| Shared slope helper | Task 2 |
| `buildTopicMastery` — graceful degradation, smallSample, coverage | Task 3 |
| `buildExamQuality` — all four flags, unchecked not in flaggedCount | Task 4 |
| `getAnalytics.ts` — only Prisma location, normalisation | Task 5 |
| Navigation: Intelligence between Reports and Scheduled Reports | Task 6 |
| Admin `/admin/intelligence` page: three-tab shell | Task 6 |
| "Show all students" toggle | Task 6 |
| Summary counts on each tab | Task 6 |
| `ExamQualityPanel` hidden when flaggedCount === 0 and uncheckedCount === 0 | Task 7 |
| `TopicMasteryPanel` on faculty results page | Task 7 |
| Student risk badge on class detail page, `{ type: "class", classId }` scope | Task 8 |
| Ownership check in server component before getAnalytics call | Task 7, 8 (existing check) |
| `correctChoice` never in any result type or raw input | ✅ (types.ts has no such field) |
| `passwordHash` never fetched | ✅ (getAnalytics.ts selects only needed fields) |

**Placeholder scan:** None — all steps contain complete code.

**Type consistency:**
- `StudentRiskReport.highRisk | atRisk | declining | noActivity` — matches `riskLevelKey()` in buildStudentRisk
- `ExamQualityResult[]` returned by `getExamQuality` and consumed in pages/panels
- `TopicMasteryResult` returned by `getTopicMastery` and consumed in panels
- `StudentRiskEntry.riskLevel` union — matches `RISK_VARIANT` and `RISK_LABEL` maps
