// src/lib/analytics/__tests__/buildTagTrends.test.ts
import { describe, it, expect } from "vitest";
import { buildTagTrends } from "../buildTagTrends";
import type { TagTrendAnswerRaw } from "../types";

const Y2024: Pick<TagTrendAnswerRaw, "yearId" | "yearLabel" | "startsOn"> = {
  yearId:    "year-2024",
  yearLabel: "2024-25",
  startsOn:  new Date("2024-06-01"),
};

const Y2025: Pick<TagTrendAnswerRaw, "yearId" | "yearLabel" | "startsOn"> = {
  yearId:    "year-2025",
  yearLabel: "2025-26",
  startsOn:  new Date("2025-06-01"),
};

function row(
  year: typeof Y2024 | typeof Y2025,
  isCorrect: boolean,
  overrides: Partial<Pick<TagTrendAnswerRaw, "topic" | "aiDifficulty" | "aiCognitive">> = {},
): TagTrendAnswerRaw {
  return {
    ...year,
    isCorrect,
    topic:        overrides.topic        ?? null,
    aiDifficulty: overrides.aiDifficulty ?? null,
    aiCognitive:  overrides.aiCognitive  ?? null,
  };
}

// ── Empty input ────────────────────────────────────────────────────────────────

describe("buildTagTrends — empty input", () => {
  it("returns all null dimensions and zero yearsWithData", () => {
    const result = buildTagTrends([]);
    expect(result.topicTrend).toBeNull();
    expect(result.difficultyTrend).toBeNull();
    expect(result.cognitiveTrend).toBeNull();
    expect(result.yearsWithData).toBe(0);
  });
});

// ── Untagged rows excluded per dimension ──────────────────────────────────────

describe("buildTagTrends — untagged rows", () => {
  it("excludes rows with no metadata from all dimensions", () => {
    const rows = [row(Y2024, true), row(Y2024, false)];
    const result = buildTagTrends(rows);
    expect(result.topicTrend).toBeNull();
    expect(result.difficultyTrend).toBeNull();
    expect(result.cognitiveTrend).toBeNull();
  });

  it("yearsWithData is 0 when all rows are untagged", () => {
    const result = buildTagTrends([row(Y2024, true), row(Y2025, false)]);
    expect(result.yearsWithData).toBe(0);
  });
});

// ── Topic only ────────────────────────────────────────────────────────────────

describe("buildTagTrends — topic metadata only", () => {
  it("populates topicTrend; other dimensions remain null", () => {
    const rows = [row(Y2024, true, { topic: "Receivables" })];
    const result = buildTagTrends(rows);
    expect(result.topicTrend).not.toBeNull();
    expect(result.difficultyTrend).toBeNull();
    expect(result.cognitiveTrend).toBeNull();
  });

  it("sets dimension to 'topic'", () => {
    const rows = [row(Y2024, true, { topic: "Receivables" })];
    expect(buildTagTrends(rows).topicTrend!.dimension).toBe("topic");
  });
});

// ── Difficulty only ───────────────────────────────────────────────────────────

describe("buildTagTrends — difficulty metadata only", () => {
  it("populates difficultyTrend; other dimensions remain null", () => {
    const rows = [row(Y2024, true, { aiDifficulty: "Medium" })];
    const result = buildTagTrends(rows);
    expect(result.topicTrend).toBeNull();
    expect(result.difficultyTrend).not.toBeNull();
    expect(result.cognitiveTrend).toBeNull();
  });

  it("sets dimension to 'difficulty'", () => {
    const rows = [row(Y2024, true, { aiDifficulty: "Hard" })];
    expect(buildTagTrends(rows).difficultyTrend!.dimension).toBe("difficulty");
  });
});

// ── Cognitive only ────────────────────────────────────────────────────────────

describe("buildTagTrends — cognitive metadata only", () => {
  it("populates cognitiveTrend; other dimensions remain null", () => {
    const rows = [row(Y2024, true, { aiCognitive: "Apply" })];
    const result = buildTagTrends(rows);
    expect(result.topicTrend).toBeNull();
    expect(result.difficultyTrend).toBeNull();
    expect(result.cognitiveTrend).not.toBeNull();
  });
});

// ── Partial / mixed metadata ──────────────────────────────────────────────────

describe("buildTagTrends — partial mixed metadata", () => {
  it("independently populates dimensions present, leaves absent ones null", () => {
    const rows = [
      row(Y2024, true,  { topic: "Cash", aiDifficulty: "Easy" }),
      row(Y2024, false, { topic: "Cash" }),
    ];
    const result = buildTagTrends(rows);
    expect(result.topicTrend).not.toBeNull();
    expect(result.difficultyTrend).not.toBeNull();
    expect(result.cognitiveTrend).toBeNull();
  });

  it("a row can contribute to multiple dimensions simultaneously", () => {
    const rows = [
      row(Y2024, true,  { topic: "Inventory", aiDifficulty: "Hard", aiCognitive: "Apply" }),
      row(Y2024, false, { topic: "Inventory", aiDifficulty: "Hard", aiCognitive: "Apply" }),
    ];
    const result = buildTagTrends(rows);
    expect(result.topicTrend!.years[0].entries[0].label).toBe("Inventory");
    expect(result.difficultyTrend!.years[0].entries[0].label).toBe("Hard");
    expect(result.cognitiveTrend!.years[0].entries[0].label).toBe("Apply");
  });
});

// ── Accuracy computation ──────────────────────────────────────────────────────

describe("buildTagTrends — accuracy", () => {
  it("computes accuracy as correct / total for a label", () => {
    const rows = [
      row(Y2024, true,  { topic: "Receivables" }),
      row(Y2024, true,  { topic: "Receivables" }),
      row(Y2024, false, { topic: "Receivables" }),
    ];
    const entry = buildTagTrends(rows).topicTrend!.years[0].entries[0];
    expect(entry.accuracy).toBeCloseTo(2 / 3);
    expect(entry.answerCount).toBe(3);
  });

  it("accuracy is 0 when all answers are incorrect", () => {
    const rows = [
      row(Y2024, false, { aiDifficulty: "Hard" }),
      row(Y2024, false, { aiDifficulty: "Hard" }),
      row(Y2024, false, { aiDifficulty: "Hard" }),
    ];
    const entry = buildTagTrends(rows).difficultyTrend!.years[0].entries[0];
    expect(entry.accuracy).toBe(0);
  });

  it("accuracy is 1 when all answers are correct", () => {
    const rows = [
      row(Y2024, true, { aiCognitive: "Remember" }),
      row(Y2024, true, { aiCognitive: "Remember" }),
      row(Y2024, true, { aiCognitive: "Remember" }),
    ];
    const entry = buildTagTrends(rows).cognitiveTrend!.years[0].entries[0];
    expect(entry.accuracy).toBe(1);
  });
});

// ── Small sample ──────────────────────────────────────────────────────────────

describe("buildTagTrends — small sample (MIN_MASTERY_ANSWERS = 3)", () => {
  it("smallSample=true when answerCount < 3", () => {
    const rows = [
      row(Y2024, true, { topic: "Solo" }),
      row(Y2024, true, { topic: "Solo" }),
    ];
    const entry = buildTagTrends(rows).topicTrend!.years[0].entries[0];
    expect(entry.smallSample).toBe(true);
  });

  it("smallSample=false when answerCount >= 3", () => {
    const rows = [
      row(Y2024, true,  { topic: "Group" }),
      row(Y2024, true,  { topic: "Group" }),
      row(Y2024, false, { topic: "Group" }),
    ];
    const entry = buildTagTrends(rows).topicTrend!.years[0].entries[0];
    expect(entry.smallSample).toBe(false);
  });

  it("includes small-sample entries rather than dropping them", () => {
    const rows = [row(Y2024, true, { topic: "One" })];
    const entries = buildTagTrends(rows).topicTrend!.years[0].entries;
    expect(entries).toHaveLength(1);
    expect(entries[0].smallSample).toBe(true);
  });
});

// ── Entry sort order (worst first) ────────────────────────────────────────────

describe("buildTagTrends — entry sort order", () => {
  it("sorts entries ascending by accuracy (worst first) within a year", () => {
    const rows = [
      row(Y2024, true,  { topic: "Easy Topic" }),
      row(Y2024, true,  { topic: "Easy Topic" }),
      row(Y2024, true,  { topic: "Easy Topic" }),
      row(Y2024, false, { topic: "Hard Topic" }),
      row(Y2024, false, { topic: "Hard Topic" }),
      row(Y2024, true,  { topic: "Hard Topic" }),
    ];
    const entries = buildTagTrends(rows).topicTrend!.years[0].entries;
    expect(entries[0].label).toBe("Hard Topic");
    expect(entries[1].label).toBe("Easy Topic");
  });
});

// ── Year sort order (ascending by startsOn) ───────────────────────────────────

describe("buildTagTrends — year sort order", () => {
  it("sorts years ascending by startsOn regardless of input order", () => {
    const rows = [
      row(Y2025, true, { topic: "Inventory" }),
      row(Y2024, true, { topic: "Inventory" }),
    ];
    const years = buildTagTrends(rows).topicTrend!.years;
    expect(years[0].yearLabel).toBe("2024-25");
    expect(years[1].yearLabel).toBe("2025-26");
  });
});

// ── Multiple years ────────────────────────────────────────────────────────────

describe("buildTagTrends — multiple academic years", () => {
  it("produces a year entry per year that has tagged data for the dimension", () => {
    const rows = [
      row(Y2024, true,  { topic: "Cash" }),
      row(Y2024, false, { topic: "Cash" }),
      row(Y2025, true,  { topic: "Cash" }),
      row(Y2025, true,  { topic: "Cash" }),
      row(Y2025, false, { topic: "Cash" }),
    ];
    const years = buildTagTrends(rows).topicTrend!.years;
    expect(years).toHaveLength(2);
    expect(years[0].yearLabel).toBe("2024-25");
    expect(years[1].yearLabel).toBe("2025-26");
  });

  it("skips a year for a dimension that has no entries in that year", () => {
    const rows = [
      row(Y2024, true,  { topic: "Cash" }),
      row(Y2025, true,  { aiDifficulty: "Easy" }), // no topic in 2025
    ];
    const topicYears = buildTagTrends(rows).topicTrend!.years;
    expect(topicYears).toHaveLength(1);
    expect(topicYears[0].yearLabel).toBe("2024-25");
  });

  it("tracks accuracy per label independently across years", () => {
    const rows = [
      row(Y2024, true,  { topic: "Receivables" }),
      row(Y2024, false, { topic: "Receivables" }),  // 50% in 2024
      row(Y2025, true,  { topic: "Receivables" }),
      row(Y2025, true,  { topic: "Receivables" }),
      row(Y2025, true,  { topic: "Receivables" }),  // 100% in 2025
    ];
    const years = buildTagTrends(rows).topicTrend!.years;
    const y2024entry = years[0].entries.find((e) => e.label === "Receivables")!;
    const y2025entry = years[1].entries.find((e) => e.label === "Receivables")!;
    expect(y2024entry.accuracy).toBeCloseTo(0.5);
    expect(y2025entry.accuracy).toBeCloseTo(1.0);
  });
});

// ── yearsWithData ─────────────────────────────────────────────────────────────

describe("buildTagTrends — yearsWithData", () => {
  it("is 0 for empty input", () => {
    expect(buildTagTrends([]).yearsWithData).toBe(0);
  });

  it("counts only years that have at least one tagged answer", () => {
    const rows = [
      row(Y2024, true,  { topic: "Cash" }),       // tagged year
      row(Y2025, true),                            // untagged year
    ];
    expect(buildTagTrends(rows).yearsWithData).toBe(1);
  });

  it("counts each distinct year once even with multiple tagged answers", () => {
    const rows = [
      row(Y2024, true,  { topic: "Cash" }),
      row(Y2024, false, { topic: "Cash" }),
      row(Y2025, true,  { topic: "Cash" }),
    ];
    expect(buildTagTrends(rows).yearsWithData).toBe(2);
  });

  it("counts a year even if only one dimension is tagged", () => {
    const rows = [
      row(Y2024, true,  { aiCognitive: "Remember" }),
    ];
    expect(buildTagTrends(rows).yearsWithData).toBe(1);
  });
});
