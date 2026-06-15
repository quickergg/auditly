import { describe, it, expect } from "vitest";
import { buildInsightBadge, deriveRowState } from "@/lib/assessment-list";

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
    // 85 matches '>=85' first, not '>=passingPercent'
    expect(buildInsightBadge(85, 75)).toBe("Strong");
    // 75 matches '>=passingPercent' but not '>=85'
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
