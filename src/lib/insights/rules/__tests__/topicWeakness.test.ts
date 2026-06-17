import { describe, it, expect } from "vitest";
import { topicWeaknessRule } from "../topicWeakness";
import type { InsightContext } from "../../types";
import type { MasteryEntry, TopicMasteryResult } from "@/lib/analytics/types";

function makeMastery(topics: MasteryEntry[]): TopicMasteryResult {
  return {
    topicMastery:      topics,
    difficultyMastery: null,
    cognitiveMastery:  null,
    coverage:          { taggedAnswers: 0, totalAnswers: 0 },
  };
}

function makeCtx(mastery: TopicMasteryResult): InsightContext {
  return {
    scope: { type: "institution" },
    bundle: {
      risk:    { highRisk: [], atRisk: [], declining: [], noActivity: [] },
      mastery,
      quality: [],
    },
  };
}

function makeTopic(label: string, accuracy: number, smallSample = false): MasteryEntry {
  return { label, accuracy, answerCount: 20, smallSample };
}

describe("topicWeaknessRule", () => {
  it("returns null when topicMastery is null", () => {
    const mastery: TopicMasteryResult = { topicMastery: null, difficultyMastery: null, cognitiveMastery: null, coverage: { taggedAnswers: 0, totalAnswers: 0 } };
    expect(topicWeaknessRule.evaluate(makeCtx(mastery))).toBeNull();
  });

  it("returns null when all topics are above warning threshold", () => {
    const mastery = makeMastery([makeTopic("Algebra", 70), makeTopic("Geometry", 80)]);
    expect(topicWeaknessRule.evaluate(makeCtx(mastery))).toBeNull();
  });

  it("suppresses smallSample topics even if below threshold", () => {
    const mastery = makeMastery([makeTopic("Tiny Topic", 30, true)]);
    expect(topicWeaknessRule.evaluate(makeCtx(mastery))).toBeNull();
  });

  it("fires warning when eligible topic accuracy is in [40, 50)", () => {
    const mastery = makeMastery([makeTopic("Algebra", 45)]);
    const result = topicWeaknessRule.evaluate(makeCtx(mastery));
    expect(result).not.toBeNull();
    expect(result!.severity).toBe("warning");
    expect(result!.kind).toBe("topic_weakness");
    expect(result!.data.weakTopics).toEqual([{ topic: "Algebra", accuracy: 45, answerCount: 20 }]);
  });

  it("fires critical when eligible topic accuracy < 40", () => {
    const mastery = makeMastery([makeTopic("Calculus", 35)]);
    const result = topicWeaknessRule.evaluate(makeCtx(mastery));
    expect(result!.severity).toBe("critical");
  });

  it("severity is highest across all weak topics (critical wins over warning)", () => {
    const mastery = makeMastery([
      makeTopic("TopicA", 45),  // warning
      makeTopic("TopicB", 35),  // critical
    ]);
    const result = topicWeaknessRule.evaluate(makeCtx(mastery));
    expect(result!.severity).toBe("critical");
    expect((result!.data.weakTopics as Array<{topic: string}>).map(t => t.topic)).toEqual(["TopicA", "TopicB"]);
  });

  it("excludes smallSample topics but still fires on eligible weak topics", () => {
    const mastery = makeMastery([
      makeTopic("Tiny", 20, true),   // suppressed
      makeTopic("Big", 45, false),   // eligible weak
    ]);
    const result = topicWeaknessRule.evaluate(makeCtx(mastery));
    expect(result).not.toBeNull();
    expect((result!.data.weakTopics as Array<{topic: string}>)).toHaveLength(1);
    expect((result!.data.weakTopics as Array<{topic: string}>)[0].topic).toBe("Big");
  });

  it("has correct metadata", () => {
    expect(topicWeaknessRule.id).toBe("topic_weakness");
    expect(topicWeaknessRule.priority).toBe(60);
    expect(topicWeaknessRule.supportedScopes).toEqual(["institution", "faculty", "class", "exam"]);
  });
});
