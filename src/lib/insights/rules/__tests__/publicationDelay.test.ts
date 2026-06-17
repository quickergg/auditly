import { describe, it, expect } from "vitest";
import { publicationDelayRule } from "../publicationDelay";
import type { InsightContext } from "../../types";
import type { PublicationStats } from "../../types";

function makeCtx(publication?: PublicationStats): InsightContext {
  return {
    scope: { type: "institution" },
    bundle: {
      risk:    { highRisk: [], atRisk: [], declining: [], noActivity: [] },
      mastery: { topicMastery: null, difficultyMastery: null, cognitiveMastery: null, coverage: { taggedAnswers: 0, totalAnswers: 0 } },
      quality: [],
      publication,
    },
  };
}

function makePub(totalActive: number, published: number): PublicationStats {
  return {
    totalActive,
    published,
    unpublished: totalActive - published,
    publicationRate: totalActive > 0 ? (published / totalActive) * 100 : null,
  };
}

describe("publicationDelayRule", () => {
  it("returns null when bundle.publication is absent", () => {
    expect(publicationDelayRule.evaluate(makeCtx(undefined))).toBeNull();
  });

  it("returns null when totalActive === 0", () => {
    expect(publicationDelayRule.evaluate(makeCtx(makePub(0, 0)))).toBeNull();
  });

  it("returns null when rate >= 80 (no alert needed)", () => {
    // 8/10 = 80% — exactly at boundary, no alert
    expect(publicationDelayRule.evaluate(makeCtx(makePub(10, 8)))).toBeNull();
  });

  it("returns warning when rate is between 60 and 80 (exclusive)", () => {
    // 7/10 = 70%
    const result = publicationDelayRule.evaluate(makeCtx(makePub(10, 7)));
    expect(result).not.toBeNull();
    expect(result!.severity).toBe("warning");
    expect(result!.kind).toBe("publication_delay");
    expect(result!.data).toEqual({
      rate: 70,
      unpublishedCount: 3,
      totalActive: 10,
    });
  });

  it("returns critical when rate < 60", () => {
    // 5/10 = 50%
    const result = publicationDelayRule.evaluate(makeCtx(makePub(10, 5)));
    expect(result).not.toBeNull();
    expect(result!.severity).toBe("critical");
    expect(result!.data.rate).toBe(50);
  });

  it("returns critical at exactly 59% (boundary)", () => {
    // approx 6/10.17... — use 59 published / 100 total
    const result = publicationDelayRule.evaluate(makeCtx(makePub(100, 59)));
    expect(result!.severity).toBe("critical");
  });

  it("returns warning at exactly 79% (just below warning threshold)", () => {
    const result = publicationDelayRule.evaluate(makeCtx(makePub(100, 79)));
    expect(result!.severity).toBe("warning");
  });

  it("has correct metadata", () => {
    expect(publicationDelayRule.id).toBe("publication_delay");
    expect(publicationDelayRule.priority).toBe(80);
    expect(publicationDelayRule.supportedScopes).toEqual(["institution", "faculty", "class", "exam"]);
  });
});
