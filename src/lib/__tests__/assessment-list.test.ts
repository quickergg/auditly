import { describe, it, expect } from "vitest";
import {
  buildInsightBadge,
  deriveRowState,
  buildTopicStats,
  buildDiffStats,
  buildCogStats,
  buildAssessment,
  type RawAnswerForAssessment,
} from "@/lib/assessment-list";

describe("buildInsightBadge()", () => {
  it("≥85 → Strong", () => {
    expect(buildInsightBadge(85, 75)).toBe("Strong");
    expect(buildInsightBadge(100, 75)).toBe("Strong");
    expect(buildInsightBadge(85, 85)).toBe("Strong");
  });

  it("≥passingPercent but <85 → Satisfactory", () => {
    expect(buildInsightBadge(75, 75)).toBe("Satisfactory");
    expect(buildInsightBadge(84, 75)).toBe("Satisfactory");
  });

  it("≥passingPercent-15 but <passingPercent → At Risk", () => {
    expect(buildInsightBadge(60, 75)).toBe("At Risk");  // 75-15=60, 60 >= 60
    expect(buildInsightBadge(74, 75)).toBe("At Risk");
    expect(buildInsightBadge(65, 80)).toBe("At Risk");  // 80-15=65, 65 >= 65
  });

  it("<passingPercent-15 → Needs Review", () => {
    expect(buildInsightBadge(59, 75)).toBe("Needs Review");
    expect(buildInsightBadge(0, 75)).toBe("Needs Review");
    expect(buildInsightBadge(64, 80)).toBe("Needs Review");  // 64 < 65
  });

  it("bands are mutually exclusive — first match wins", () => {
    expect(buildInsightBadge(85, 75)).toBe("Strong");
    expect(buildInsightBadge(75, 75)).toBe("Satisfactory");
  });
});

describe("deriveRowState()", () => {
  it("no attempt → NOT_ENCODED regardless of publish state", () => {
    expect(deriveRowState(false, false)).toBe("NOT_ENCODED");
    expect(deriveRowState(false, true)).toBe("NOT_ENCODED");
  });

  it("attempt + resultsPublished false → ENCODED_PENDING_RELEASE", () => {
    expect(deriveRowState(true, false)).toBe("ENCODED_PENDING_RELEASE");
  });

  it("attempt + resultsPublished true → RELEASED", () => {
    expect(deriveRowState(true, true)).toBe("RELEASED");
  });
});

// ─── Helpers ──────────────────────────────────────────────────────────────────

function ans(
  isCorrect: boolean,
  overrides: Partial<RawAnswerForAssessment["question"]> = {}
): RawAnswerForAssessment {
  return { isCorrect, question: { topic: null, aiDifficulty: null, aiCognitiveLevel: null, ...overrides } };
}

// ─── buildTopicStats ─────────────────────────────────────────────────────────

describe("buildTopicStats()", () => {
  it("aggregates correct/total per topic and computes percent", () => {
    const answers = [
      ans(true,  { topic: "Laws" }),
      ans(true,  { topic: "Laws" }),
      ans(false, { topic: "Laws" }),
      ans(true,  { topic: "Algebra" }),
    ];
    const stats = buildTopicStats(answers);
    const laws = stats.find((s) => s.level === "Laws")!;
    expect(laws.correct).toBe(2);
    expect(laws.total).toBe(3);
    expect(laws.percent).toBe(67); // Math.round(2/3*100)
  });

  it("skips null/empty topic values", () => {
    const answers = [ans(true, { topic: null }), ans(false, { topic: "" })];
    expect(buildTopicStats(answers)).toHaveLength(0);
  });

  it("sorts by percent descending", () => {
    const answers = [
      ans(true,  { topic: "A" }),
      ans(false, { topic: "A" }),
      ans(true,  { topic: "B" }),
      ans(true,  { topic: "B" }),
    ];
    const stats = buildTopicStats(answers);
    expect(stats[0].level).toBe("B"); // 100% comes first
    expect(stats[1].level).toBe("A"); // 50%
  });
});

// ─── buildDiffStats ──────────────────────────────────────────────────────────

describe("buildDiffStats()", () => {
  it("returns empty when fewer than 2 tagged questions", () => {
    const answers = [ans(true, { aiDifficulty: "Easy" })];
    expect(buildDiffStats(answers)).toHaveLength(0);
  });

  it("uses difficulty tier labels", () => {
    const answers = [
      ans(true,  { aiDifficulty: "Easy" }),
      ans(false, { aiDifficulty: "Hard" }),
    ];
    const stats = buildDiffStats(answers);
    expect(stats.find((s) => s.level === "Easy")?.label).toBe("Easy questions");
    expect(stats.find((s) => s.level === "Hard")?.label).toBe("Hard questions");
  });

  it("orders Easy → Medium → Hard", () => {
    const answers = [
      ans(true,  { aiDifficulty: "Hard" }),
      ans(false, { aiDifficulty: "Easy" }),
      ans(true,  { aiDifficulty: "Medium" }),
    ];
    const stats = buildDiffStats(answers);
    expect(stats.map((s) => s.level)).toEqual(["Easy", "Medium", "Hard"]);
  });

  it("returns populated stats when ≥ 2 tagged", () => {
    const answers = [
      ans(true,  { aiDifficulty: "Easy" }),
      ans(true,  { aiDifficulty: "Easy" }),
    ];
    const stats = buildDiffStats(answers);
    expect(stats).toHaveLength(1);
    expect(stats[0].percent).toBe(100);
  });
});

// ─── buildCogStats ───────────────────────────────────────────────────────────

describe("buildCogStats()", () => {
  it("returns empty when fewer than 2 tagged questions", () => {
    const answers = [ans(true, { aiCognitiveLevel: "Remember" })];
    expect(buildCogStats(answers)).toHaveLength(0);
  });

  it("maps cognitive levels to student-friendly labels", () => {
    const answers = [
      ans(true,  { aiCognitiveLevel: "Apply" }),
      ans(false, { aiCognitiveLevel: "Analyze" }),
    ];
    const stats = buildCogStats(answers);
    expect(stats.find((s) => s.level === "Apply")?.label).toBe("Application");
    expect(stats.find((s) => s.level === "Analyze")?.label).toBe("Analysis");
  });

  it("orders by Bloom's taxonomy", () => {
    const answers = [
      ans(true,  { aiCognitiveLevel: "Evaluate" }),
      ans(false, { aiCognitiveLevel: "Remember" }),
      ans(true,  { aiCognitiveLevel: "Apply" }),
    ];
    const stats = buildCogStats(answers);
    expect(stats.map((s) => s.level)).toEqual(["Remember", "Apply", "Evaluate"]);
  });
});

// ─── buildAssessment ─────────────────────────────────────────────────────────

describe("buildAssessment()", () => {
  const noTopic = (isCorrect: boolean): RawAnswerForAssessment =>
    ans(isCorrect, { topic: null, aiDifficulty: null, aiCognitiveLevel: null });

  it("Case 5 (no metadata) with score → score-based fallback", () => {
    const result = buildAssessment([], [], [], 90, true, 67, 75);
    expect(result.insight).toContain("67 out of 75");
    expect(result.strengths).toHaveLength(0);
    expect(result.improvements).toHaveLength(0);
  });

  it("Case 5 (no metadata) without score → passed fallback", () => {
    const result = buildAssessment([], [], [], 90, true);
    expect(result.insight).toContain("passed");
  });

  it("Case 5 (no metadata) without score → near-pass fallback", () => {
    const result = buildAssessment([], [], [], 68, false);
    expect(result.insight).toContain("close to the passing threshold");
  });

  it("Case 1 (topics only) — strong topics", () => {
    const topicStats = [
      { level: "Laws", label: "Laws", correct: 10, total: 10, percent: 100 },
      { level: "Ethics", label: "Ethics", correct: 8, total: 10, percent: 80 },
    ];
    const result = buildAssessment(topicStats, [], [], 90, true);
    expect(result.insight).toContain("topics");
    expect(result.strengths.length).toBeGreaterThan(0);
    expect(result.improvements).toHaveLength(0);
  });

  it("Case 1 (topics only) — mixed topics → topic weaknesses drive recommendations", () => {
    const topicStats = [
      { level: "Laws", label: "Laws", correct: 8, total: 10, percent: 80 },
      { level: "Taxation", label: "Taxation", correct: 3, total: 10, percent: 30 },
    ];
    const result = buildAssessment(topicStats, [], [], 55, false);
    expect(result.insight).toContain("Laws");
    expect(result.insight).toContain("Taxation");
    expect(result.recommendations.some((r) => r.includes("Taxation"))).toBe(true);
  });

  it("Case 2 (difficulty only) — weak on Hard → specific guidance", () => {
    const diffStats = [
      { level: "Easy", label: "Easy questions", correct: 20, total: 20, percent: 100 },
      { level: "Hard", label: "Hard questions", correct: 4, total: 10, percent: 40 },
    ];
    const result = buildAssessment([], diffStats, [], 70, false);
    expect(result.insight).toContain("foundational questions");
    expect(result.insight).toContain("harder questions");
    expect(result.recommendations.some((r) => r.includes("advanced"))).toBe(true);
  });

  it("Case 3 (cognitive only) — weak Apply with strong Remember → targeted advice", () => {
    const cogStats = [
      { level: "Remember", label: "Recall",      correct: 18, total: 20, percent: 90 },
      { level: "Apply",    label: "Application", correct: 4,  total: 10, percent: 40 },
    ];
    const result = buildAssessment([], [], cogStats, 70, false);
    expect(result.insight).toContain("recall");
    expect(result.insight).toContain("application");
    expect(result.recommendations.some((r) => r.toLowerCase().includes("application"))).toBe(true);
  });

  it("Case 4 (full metadata) — combines all three dimensions in insight", () => {
    const topicStats = [
      { level: "Laws", label: "Laws", correct: 10, total: 10, percent: 100 },
      { level: "Taxation", label: "Taxation", correct: 4, total: 10, percent: 40 },
    ];
    const diffStats = [
      { level: "Easy", label: "Easy questions", correct: 15, total: 15, percent: 100 },
      { level: "Hard", label: "Hard questions", correct: 3,  total: 10, percent: 30 },
    ];
    const cogStats = [
      { level: "Remember", label: "Recall",      correct: 10, total: 10, percent: 100 },
      { level: "Apply",    label: "Application", correct: 3,  total: 10, percent: 30 },
    ];
    const result = buildAssessment(topicStats, diffStats, cogStats, 65, false);
    expect(result.insight).toContain("Laws");
    expect(result.insight.length).toBeGreaterThan(60);
    expect(result.strengths.length).toBeGreaterThan(0);
    expect(result.improvements.length).toBeGreaterThan(0);
    expect(result.recommendations.length).toBeGreaterThan(0);
  });

  it("coverage threshold — diff stats with < 2 tagged produce no diff insight", () => {
    // Only 1 diff-tagged question; buildDiffStats returns [] in the caller
    const result = buildAssessment(
      [{ level: "Laws", label: "Laws", correct: 5, total: 5, percent: 100 }],
      [], // caller already filtered
      [],
      100,
      true
    );
    expect(result.insight).not.toContain("foundational");
  });

  it("strengths are sorted descending by percent", () => {
    const topicStats = [
      { level: "A", label: "A", correct: 5, total: 10, percent: 80 },
      { level: "B", label: "B", correct: 10, total: 10, percent: 100 },
    ];
    const result = buildAssessment(topicStats, [], [], 90, true);
    expect(result.strengths[0].percent).toBeGreaterThanOrEqual(result.strengths[1]?.percent ?? 0);
  });

  it("improvements are sorted ascending by percent", () => {
    const topicStats = [
      { level: "A", label: "A", correct: 6, total: 10, percent: 60 },
      { level: "B", label: "B", correct: 4, total: 10, percent: 40 },
    ];
    const result = buildAssessment(topicStats, [], [], 50, false);
    expect(result.improvements[0].percent).toBeLessThanOrEqual(result.improvements[1]?.percent ?? 100);
  });
});
