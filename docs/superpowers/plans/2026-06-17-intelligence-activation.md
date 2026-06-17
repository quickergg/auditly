# Phase 3.4 — Intelligence Activation Layer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a rule-based insight engine that reads existing analytics bundles and surfaces actionable alerts on the admin intelligence page, faculty dashboard, and faculty exam results page.

**Architecture:** Pure-builder pattern — five rules in `src/lib/insights/rules/` each implement `InsightRule`, receiving an `InsightContext` (scope + bundle) and returning a typed `Insight | null`. `buildInsights()` filters by `supportedScopes`, sorts by `priority`, evaluates, and returns non-null results. `InsightsPanel` server component renders wording from structured `data` facts.

**Tech Stack:** TypeScript, Next.js 14 App Router, Vitest (`npm test`), Prisma 5 / SQLite, Tailwind CSS

---

## File Map

| Path | Action | Wave |
|---|---|---|
| `src/lib/insights/types.ts` | Create | 1 |
| `src/lib/insights/constants.ts` | Create | 1 |
| `src/lib/insights/__tests__/buildInsights.test.ts` | Create | 2 |
| `src/lib/insights/buildInsights.ts` | Create | 2 |
| `src/lib/insights/rules/__tests__/passRateDrop.test.ts` | Create | 2 |
| `src/lib/insights/rules/passRateDrop.ts` | Create | 2 |
| `src/lib/insights/rules/__tests__/riskCluster.test.ts` | Create | 2 |
| `src/lib/insights/rules/riskCluster.ts` | Create | 2 |
| `src/lib/insights/rules/__tests__/publicationDelay.test.ts` | Create | 2 |
| `src/lib/insights/rules/publicationDelay.ts` | Create | 2 |
| `src/lib/insights/rules/__tests__/examQuality.test.ts` | Create | 2 |
| `src/lib/insights/rules/examQuality.ts` | Create | 2 |
| `src/lib/insights/rules/__tests__/topicWeakness.test.ts` | Create | 2 |
| `src/lib/insights/rules/topicWeakness.ts` | Create | 2 |
| `src/lib/analytics/getAnalytics.ts` | Modify | 3 |
| `src/components/InsightsPanel.tsx` | Create | 4 |
| `src/app/(admin)/admin/intelligence/page.tsx` | Modify | 4 |
| `src/app/(faculty)/faculty/page.tsx` | Modify | 4 |
| `src/app/(faculty)/faculty/exams/[examId]/results/page.tsx` | Modify | 4 |

---

## Wave 1 — Types and Constants

### Task 1: Types and constants

**Files:**
- Create: `src/lib/insights/types.ts`
- Create: `src/lib/insights/constants.ts`

- [ ] **Step 1: Create `src/lib/insights/types.ts`**

```ts
// src/lib/insights/types.ts
import type {
  AnalyticsScope,
  StudentRiskReport,
  TopicMasteryResult,
  ExamQualityResult,
  InstitutionTrendsResult,
} from "@/lib/analytics/types";

export type InsightSeverity = "info" | "warning" | "critical";

export type InsightKind =
  | "pass_rate_drop"
  | "topic_weakness"
  | "publication_delay"
  | "risk_cluster"
  | "exam_quality";

export type Insight = {
  id:       string;
  kind:     InsightKind;
  severity: InsightSeverity;
  data:     Record<string, unknown>;
};

// Derived from AnalyticsScope["type"] — prevents silent drift when new scope types are added.
export type RuleScope = AnalyticsScope["type"];

export interface InsightRule {
  id:              string;
  priority:        number;
  supportedScopes: RuleScope[];
  evaluate(ctx: InsightContext): Insight | null;
}

export type PublicationStats = {
  totalActive:     number;
  published:       number;
  unpublished:     number;
  publicationRate: number | null;
};

export type AnalyticsBundle = {
  risk:         StudentRiskReport;
  mastery:      TopicMasteryResult;
  quality:      ExamQualityResult[];
  publication?: PublicationStats;
  trends?:      InstitutionTrendsResult;
};

export type InsightContext = {
  scope:  AnalyticsScope;
  bundle: AnalyticsBundle;
};
```

- [ ] **Step 2: Create `src/lib/insights/constants.ts`**

```ts
// src/lib/insights/constants.ts
export const PASS_RATE_DROP_WARNING  = 10;
export const PASS_RATE_DROP_CRITICAL = 20;

export const LOW_TOPIC_ACCURACY_WARNING  = 50;
export const LOW_TOPIC_ACCURACY_CRITICAL = 40;

export const LOW_PUBLICATION_RATE_WARNING  = 80;
export const LOW_PUBLICATION_RATE_CRITICAL = 60;

export const RISK_CLUSTER_SIZE = 5;

export const EXAM_DIFFICULTY_THRESHOLD = 0.20;
export const EXAM_EASY_THRESHOLD       = 0.90;
```

- [ ] **Step 3: Verify TypeScript compiles**

Run: `npx tsc --noEmit`
Expected: no errors

- [ ] **Step 4: Commit**

```bash
git add src/lib/insights/types.ts src/lib/insights/constants.ts
git commit -m "feat(insights): add types and constants for Phase 3.4 insight engine"
```

---

## Wave 2 — Rules (Pure Logic + TDD)

### Task 2: buildInsights evaluator

**Files:**
- Create: `src/lib/insights/__tests__/buildInsights.test.ts`
- Create: `src/lib/insights/buildInsights.ts`

- [ ] **Step 1: Write the failing test**

Create `src/lib/insights/__tests__/buildInsights.test.ts`:

```ts
import { describe, it, expect, vi } from "vitest";
import { buildInsights } from "../buildInsights";
import type { InsightRule, InsightContext, Insight } from "../types";

function makeCtx(scopeType: "institution" | "faculty" | "class" | "exam"): InsightContext {
  const scope =
    scopeType === "institution" ? { type: "institution" as const }
    : scopeType === "faculty"   ? { type: "faculty" as const, facultyId: "f1" }
    : scopeType === "class"     ? { type: "class"   as const, classId:   "c1" }
    :                             { type: "exam"     as const, examId:    "e1" };
  return {
    scope,
    bundle: {
      risk:    { highRisk: [], atRisk: [], declining: [], noActivity: [] },
      mastery: { topicMastery: null, difficultyMastery: null, cognitiveMastery: null, coverage: { taggedAnswers: 0, totalAnswers: 0 } },
      quality: [],
    },
  };
}

function makeRule(id: string, priority: number, scopes: string[], result: Insight | null): InsightRule {
  return {
    id,
    priority,
    supportedScopes: scopes as InsightRule["supportedScopes"],
    evaluate: vi.fn().mockReturnValue(result),
  };
}

const MOCK_INSIGHT: Insight = { id: "r1", kind: "risk_cluster", severity: "warning", data: {} };

describe("buildInsights", () => {
  it("returns empty array when no rules match scope", () => {
    const rule = makeRule("r1", 100, ["institution"], MOCK_INSIGHT);
    const result = buildInsights(makeCtx("faculty"), [rule]);
    expect(result).toEqual([]);
    expect(rule.evaluate).not.toHaveBeenCalled();
  });

  it("calls evaluate only for rules whose supportedScopes include scope.type", () => {
    const r1 = makeRule("r1", 100, ["institution"], MOCK_INSIGHT);
    const r2 = makeRule("r2", 90, ["faculty"], null);
    const result = buildInsights(makeCtx("institution"), [r1, r2]);
    expect(r1.evaluate).toHaveBeenCalledOnce();
    expect(r2.evaluate).not.toHaveBeenCalled();
    expect(result).toEqual([MOCK_INSIGHT]);
  });

  it("filters out null results from evaluate", () => {
    const r1 = makeRule("r1", 100, ["institution"], null);
    const r2 = makeRule("r2", 90,  ["institution"], MOCK_INSIGHT);
    const result = buildInsights(makeCtx("institution"), [r1, r2]);
    expect(result).toEqual([MOCK_INSIGHT]);
  });

  it("sorts by priority descending before evaluating", () => {
    const order: string[] = [];
    const r1: InsightRule = { id: "low",  priority: 10,  supportedScopes: ["institution"], evaluate: () => { order.push("low");  return null; } };
    const r2: InsightRule = { id: "high", priority: 100, supportedScopes: ["institution"], evaluate: () => { order.push("high"); return null; } };
    buildInsights(makeCtx("institution"), [r1, r2]);
    expect(order).toEqual(["high", "low"]);
  });

  it("returns multiple insights in priority order", () => {
    const i1: Insight = { id: "r1", kind: "pass_rate_drop",    severity: "critical", data: {} };
    const i2: Insight = { id: "r2", kind: "publication_delay", severity: "warning",  data: {} };
    const r1 = makeRule("r1", 100, ["institution"], i1);
    const r2 = makeRule("r2", 80,  ["institution"], i2);
    const result = buildInsights(makeCtx("institution"), [r1, r2]);
    expect(result).toEqual([i1, i2]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/lib/insights/__tests__/buildInsights.test.ts`
Expected: FAIL — `buildInsights` not found

- [ ] **Step 3: Implement `buildInsights.ts`**

Create `src/lib/insights/buildInsights.ts`:

```ts
// src/lib/insights/buildInsights.ts
import type { Insight, InsightContext, InsightRule } from "./types";

export function buildInsights(
  ctx:   InsightContext,
  rules: InsightRule[],
): Insight[] {
  const scopeType = ctx.scope.type;
  return rules
    .filter((r) => r.supportedScopes.includes(scopeType))
    .sort((a, b) => b.priority - a.priority)
    .map((r) => r.evaluate(ctx))
    .filter((i): i is Insight => i !== null);
}
```

Note: `ALL_RULES` is added in Task 7 after all rule files exist.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- src/lib/insights/__tests__/buildInsights.test.ts`
Expected: 5 tests PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/insights/__tests__/buildInsights.test.ts src/lib/insights/buildInsights.ts
git commit -m "feat(insights): add buildInsights evaluator with tests"
```

---

### Task 3: passRateDrop rule

**Files:**
- Create: `src/lib/insights/rules/__tests__/passRateDrop.test.ts`
- Create: `src/lib/insights/rules/passRateDrop.ts`

- [ ] **Step 1: Write the failing test**

Create `src/lib/insights/rules/__tests__/passRateDrop.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { passRateDropRule } from "../passRateDrop";
import type { InsightContext, AnalyticsBundle } from "../../types";
import type { TrendDataPoint } from "@/lib/analytics/types";

function makeBundle(overrides: Partial<AnalyticsBundle> = {}): AnalyticsBundle {
  return {
    risk:    { highRisk: [], atRisk: [], declining: [], noActivity: [] },
    mastery: { topicMastery: null, difficultyMastery: null, cognitiveMastery: null, coverage: { taggedAnswers: 0, totalAnswers: 0 } },
    quality: [],
    ...overrides,
  };
}

function makePoint(yearLabel: string, year: number, passRate: number | null, activeExamCount = 1): TrendDataPoint {
  return { yearLabel, startsOn: new Date(`${year}-06-01`), examVolume: 3, activeExamCount, passRate, avgScore: null, publicationRate: null };
}

const SCOPE = { type: "institution" as const };

describe("passRateDropRule", () => {
  it("has id 'pass_rate_drop', priority 100, supportedScopes ['institution']", () => {
    expect(passRateDropRule.id).toBe("pass_rate_drop");
    expect(passRateDropRule.priority).toBe(100);
    expect(passRateDropRule.supportedScopes).toEqual(["institution"]);
  });

  it("returns null when bundle.trends is absent", () => {
    const ctx: InsightContext = { scope: SCOPE, bundle: makeBundle() };
    expect(passRateDropRule.evaluate(ctx)).toBeNull();
  });

  it("returns null when fewer than 2 active data points", () => {
    const ctx: InsightContext = {
      scope: SCOPE,
      bundle: makeBundle({ trends: { dataPoints: [makePoint("2024-2025", 2024, 70)], yearsWithData: 1 } }),
    };
    expect(passRateDropRule.evaluate(ctx)).toBeNull();
  });

  it("returns null when either active year has passRate === null", () => {
    const ctx: InsightContext = {
      scope: SCOPE,
      bundle: makeBundle({ trends: {
        dataPoints: [makePoint("2023-2024", 2023, null), makePoint("2024-2025", 2024, 70)],
        yearsWithData: 2,
      }}),
    };
    expect(passRateDropRule.evaluate(ctx)).toBeNull();
  });

  it("returns null when drop < PASS_RATE_DROP_WARNING (10)", () => {
    const ctx: InsightContext = {
      scope: SCOPE,
      bundle: makeBundle({ trends: {
        dataPoints: [makePoint("2023-2024", 2023, 80), makePoint("2024-2025", 2024, 73)],
        yearsWithData: 2,
      }}),
    };
    expect(passRateDropRule.evaluate(ctx)).toBeNull();
  });

  it("returns warning when drop >= 10 and < 20", () => {
    const ctx: InsightContext = {
      scope: SCOPE,
      bundle: makeBundle({ trends: {
        dataPoints: [makePoint("2023-2024", 2023, 80), makePoint("2024-2025", 2024, 65)],
        yearsWithData: 2,
      }}),
    };
    const result = passRateDropRule.evaluate(ctx);
    expect(result?.severity).toBe("warning");
    expect(result?.kind).toBe("pass_rate_drop");
    expect(result?.data).toMatchObject({ drop: 15, currentRate: 65, previousRate: 80, currentYear: "2024-2025", previousYear: "2023-2024" });
  });

  it("returns critical when drop >= 20", () => {
    const ctx: InsightContext = {
      scope: SCOPE,
      bundle: makeBundle({ trends: {
        dataPoints: [makePoint("2023-2024", 2023, 85), makePoint("2024-2025", 2024, 60)],
        yearsWithData: 2,
      }}),
    };
    const result = passRateDropRule.evaluate(ctx);
    expect(result?.severity).toBe("critical");
    expect(result?.data.drop).toBe(25);
  });

  it("uses the two most recent ACTIVE points, skipping inactive years", () => {
    const ctx: InsightContext = {
      scope: SCOPE,
      bundle: makeBundle({ trends: {
        dataPoints: [
          makePoint("2022-2023", 2022, 90, 0),
          makePoint("2023-2024", 2023, 80, 2),
          makePoint("2024-2025", 2024, 55, 3),
        ],
        yearsWithData: 2,
      }}),
    };
    const result = passRateDropRule.evaluate(ctx);
    expect(result?.data.drop).toBe(25);
    expect(result?.data.previousYear).toBe("2023-2024");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/lib/insights/rules/__tests__/passRateDrop.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement `passRateDrop.ts`**

Create `src/lib/insights/rules/passRateDrop.ts`:

```ts
// src/lib/insights/rules/passRateDrop.ts
import { PASS_RATE_DROP_WARNING, PASS_RATE_DROP_CRITICAL } from "../../constants";
import type { Insight, InsightContext, InsightRule } from "../../types";

export const passRateDropRule: InsightRule = {
  id:              "pass_rate_drop",
  priority:        100,
  supportedScopes: ["institution"],

  evaluate(ctx: InsightContext): Insight | null {
    if (!ctx.bundle.trends) return null;

    const active = ctx.bundle.trends.dataPoints
      .filter((p) => p.activeExamCount > 0)
      .sort((a, b) => new Date(a.startsOn).getTime() - new Date(b.startsOn).getTime());

    if (active.length < 2) return null;

    const previous = active[active.length - 2];
    const current  = active[active.length - 1];

    if (previous.passRate === null || current.passRate === null) return null;

    const drop = previous.passRate - current.passRate;
    if (drop < PASS_RATE_DROP_WARNING) return null;

    return {
      id:       "pass_rate_drop",
      kind:     "pass_rate_drop",
      severity: drop >= PASS_RATE_DROP_CRITICAL ? "critical" : "warning",
      data: {
        drop,
        currentRate:  current.passRate,
        previousRate: previous.passRate,
        currentYear:  current.yearLabel,
        previousYear: previous.yearLabel,
      },
    };
  },
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- src/lib/insights/rules/__tests__/passRateDrop.test.ts`
Expected: 7 tests PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/insights/rules/__tests__/passRateDrop.test.ts src/lib/insights/rules/passRateDrop.ts
git commit -m "feat(insights): add passRateDrop rule with tests"
```

---

### Task 4: riskCluster rule

**Files:**
- Create: `src/lib/insights/rules/__tests__/riskCluster.test.ts`
- Create: `src/lib/insights/rules/riskCluster.ts`

- [ ] **Step 1: Write the failing test**

Create `src/lib/insights/rules/__tests__/riskCluster.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { riskClusterRule } from "../riskCluster";
import type { InsightContext } from "../../types";
import type { StudentRiskEntry, StudentRiskReport } from "@/lib/analytics/types";

function makeEntry(id: string): StudentRiskEntry {
  return {
    studentId: id, studentName: `Student ${id}`, studentNumber: `SN${id}`,
    riskLevel: "high_risk", reasons: [],
    stats: { totalAttempts: 1, failCount: 1, avgPercent: 40, avgPassingThreshold: 75, trend: "declining" },
  };
}

function makeRisk(highRisk: number, atRisk: number, declining = 0, noActivity = 0): StudentRiskReport {
  return {
    highRisk:   Array.from({ length: highRisk   }, (_, i) => makeEntry(`h${i}`)),
    atRisk:     Array.from({ length: atRisk     }, (_, i) => makeEntry(`a${i}`)),
    declining:  Array.from({ length: declining  }, (_, i) => makeEntry(`d${i}`)),
    noActivity: Array.from({ length: noActivity }, (_, i) => makeEntry(`n${i}`)),
  };
}

function makeCtx(risk: StudentRiskReport, scopeType: "institution" | "faculty" | "class" | "exam" = "institution"): InsightContext {
  const scope =
    scopeType === "institution" ? { type: "institution" as const }
    : scopeType === "faculty"   ? { type: "faculty" as const, facultyId: "f1" }
    : scopeType === "class"     ? { type: "class"   as const, classId:   "c1" }
    :                             { type: "exam"     as const, examId:    "e1" };
  return {
    scope,
    bundle: {
      risk,
      mastery: { topicMastery: null, difficultyMastery: null, cognitiveMastery: null, coverage: { taggedAnswers: 0, totalAnswers: 0 } },
      quality: [],
    },
  };
}

describe("riskClusterRule", () => {
  it("has id 'risk_cluster', priority 90, all four scopes", () => {
    expect(riskClusterRule.id).toBe("risk_cluster");
    expect(riskClusterRule.priority).toBe(90);
    expect(riskClusterRule.supportedScopes).toContain("institution");
    expect(riskClusterRule.supportedScopes).toContain("faculty");
    expect(riskClusterRule.supportedScopes).toContain("class");
    expect(riskClusterRule.supportedScopes).toContain("exam");
  });

  it("returns null when combined count < 5", () => {
    expect(riskClusterRule.evaluate(makeCtx(makeRisk(2, 2)))).toBeNull();
  });

  it("returns warning when combined count === 5", () => {
    const result = riskClusterRule.evaluate(makeCtx(makeRisk(3, 2)));
    expect(result?.severity).toBe("warning");
    expect(result?.kind).toBe("risk_cluster");
  });

  it("data.count = highRisk + atRisk", () => {
    const result = riskClusterRule.evaluate(makeCtx(makeRisk(3, 4, 5, 2)));
    expect(result?.data.count).toBe(7);
  });

  it("data.total = sum of all four buckets", () => {
    const result = riskClusterRule.evaluate(makeCtx(makeRisk(3, 4, 5, 2)));
    expect(result?.data.total).toBe(14);
  });

  it("data.classId is set when scope is class", () => {
    const result = riskClusterRule.evaluate(makeCtx(makeRisk(5, 0), "class"));
    expect(result?.data.classId).toBe("c1");
  });

  it("data.examId is set when scope is exam", () => {
    const result = riskClusterRule.evaluate(makeCtx(makeRisk(5, 0), "exam"));
    expect(result?.data.examId).toBe("e1");
  });

  it("data.classId absent when scope is institution", () => {
    const result = riskClusterRule.evaluate(makeCtx(makeRisk(5, 0), "institution"));
    expect(result?.data.classId).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/lib/insights/rules/__tests__/riskCluster.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement `riskCluster.ts`**

Create `src/lib/insights/rules/riskCluster.ts`:

```ts
// src/lib/insights/rules/riskCluster.ts
import { RISK_CLUSTER_SIZE } from "../../constants";
import type { Insight, InsightContext, InsightRule } from "../../types";

export const riskClusterRule: InsightRule = {
  id:              "risk_cluster",
  priority:        90,
  supportedScopes: ["institution", "faculty", "class", "exam"],

  evaluate(ctx: InsightContext): Insight | null {
    const { risk } = ctx.bundle;
    const count = risk.highRisk.length + risk.atRisk.length;
    if (count < RISK_CLUSTER_SIZE) return null;

    const total = count + risk.declining.length + risk.noActivity.length;

    const scopeData: Record<string, unknown> =
      ctx.scope.type === "class" ? { classId: ctx.scope.classId }
      : ctx.scope.type === "exam" ? { examId: ctx.scope.examId }
      : {};

    return {
      id:       "risk_cluster",
      kind:     "risk_cluster",
      severity: "warning",
      data:     { count, total, ...scopeData },
    };
  },
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- src/lib/insights/rules/__tests__/riskCluster.test.ts`
Expected: 7 tests PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/insights/rules/__tests__/riskCluster.test.ts src/lib/insights/rules/riskCluster.ts
git commit -m "feat(insights): add riskCluster rule with tests"
```

---

### Task 5: publicationDelay rule

**Files:**
- Create: `src/lib/insights/rules/__tests__/publicationDelay.test.ts`
- Create: `src/lib/insights/rules/publicationDelay.ts`

- [ ] **Step 1: Write the failing test**

Create `src/lib/insights/rules/__tests__/publicationDelay.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { publicationDelayRule } from "../publicationDelay";
import type { InsightContext, PublicationStats } from "../../types";

function makeCtx(pub?: PublicationStats): InsightContext {
  return {
    scope: { type: "institution" as const },
    bundle: {
      risk:        { highRisk: [], atRisk: [], declining: [], noActivity: [] },
      mastery:     { topicMastery: null, difficultyMastery: null, cognitiveMastery: null, coverage: { taggedAnswers: 0, totalAnswers: 0 } },
      quality:     [],
      publication: pub,
    },
  };
}

function makePub(totalActive: number, published: number): PublicationStats {
  const unpublished = totalActive - published;
  const publicationRate = totalActive > 0 ? (published / totalActive) * 100 : null;
  return { totalActive, published, unpublished, publicationRate };
}

describe("publicationDelayRule", () => {
  it("has id 'publication_delay', priority 80, all four scopes", () => {
    expect(publicationDelayRule.id).toBe("publication_delay");
    expect(publicationDelayRule.priority).toBe(80);
    expect(publicationDelayRule.supportedScopes).toEqual(["institution", "faculty", "class", "exam"]);
  });

  it("returns null when bundle.publication is absent", () => {
    expect(publicationDelayRule.evaluate(makeCtx(undefined))).toBeNull();
  });

  it("returns null when totalActive === 0", () => {
    expect(publicationDelayRule.evaluate(makeCtx(makePub(0, 0)))).toBeNull();
  });

  it("returns null when publicationRate >= 80", () => {
    expect(publicationDelayRule.evaluate(makeCtx(makePub(10, 9)))).toBeNull();
  });

  it("returns null when publicationRate === 80 exactly", () => {
    expect(publicationDelayRule.evaluate(makeCtx(makePub(10, 8)))).toBeNull();
  });

  it("returns warning when publicationRate < 80 and >= 60", () => {
    const result = publicationDelayRule.evaluate(makeCtx(makePub(10, 7)));
    expect(result?.severity).toBe("warning");
    expect(result?.kind).toBe("publication_delay");
    expect(result?.data).toMatchObject({ rate: 70, unpublishedCount: 3, totalActive: 10 });
  });

  it("returns critical when publicationRate < 60", () => {
    const result = publicationDelayRule.evaluate(makeCtx(makePub(10, 5)));
    expect(result?.severity).toBe("critical");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/lib/insights/rules/__tests__/publicationDelay.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement `publicationDelay.ts`**

Create `src/lib/insights/rules/publicationDelay.ts`:

```ts
// src/lib/insights/rules/publicationDelay.ts
import { LOW_PUBLICATION_RATE_WARNING, LOW_PUBLICATION_RATE_CRITICAL } from "../../constants";
import type { Insight, InsightContext, InsightRule } from "../../types";

export const publicationDelayRule: InsightRule = {
  id:              "publication_delay",
  priority:        80,
  supportedScopes: ["institution", "faculty", "class", "exam"],

  evaluate(ctx: InsightContext): Insight | null {
    const pub = ctx.bundle.publication;
    if (!pub || pub.totalActive === 0 || pub.publicationRate === null) return null;
    if (pub.publicationRate >= LOW_PUBLICATION_RATE_WARNING) return null;

    return {
      id:       "publication_delay",
      kind:     "publication_delay",
      severity: pub.publicationRate < LOW_PUBLICATION_RATE_CRITICAL ? "critical" : "warning",
      data: {
        rate:             pub.publicationRate,
        unpublishedCount: pub.unpublished,
        totalActive:      pub.totalActive,
      },
    };
  },
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- src/lib/insights/rules/__tests__/publicationDelay.test.ts`
Expected: 7 tests PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/insights/rules/__tests__/publicationDelay.test.ts src/lib/insights/rules/publicationDelay.ts
git commit -m "feat(insights): add publicationDelay rule with tests"
```

---

### Task 6: examQuality rule

**Files:**
- Create: `src/lib/insights/rules/__tests__/examQuality.test.ts`
- Create: `src/lib/insights/rules/examQuality.ts`

- [ ] **Step 1: Write the failing test**

Create `src/lib/insights/rules/__tests__/examQuality.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { examQualityRule } from "../examQuality";
import type { InsightContext } from "../../types";
import type { ExamQualityResult } from "@/lib/analytics/types";

function makeQuality(examId: string, flaggedCount: number): ExamQualityResult {
  return {
    examId, examTitle: `Exam ${examId}`,
    totalQuestions: 10, flaggedCount, healthyCount: 10 - flaggedCount, uncheckedCount: 0,
    questions: [],
  };
}

function makeCtx(quality: ExamQualityResult[]): InsightContext {
  return {
    scope: { type: "institution" as const },
    bundle: {
      risk:    { highRisk: [], atRisk: [], declining: [], noActivity: [] },
      mastery: { topicMastery: null, difficultyMastery: null, cognitiveMastery: null, coverage: { taggedAnswers: 0, totalAnswers: 0 } },
      quality,
    },
  };
}

describe("examQualityRule", () => {
  it("has id 'exam_quality', priority 70, all four scopes", () => {
    expect(examQualityRule.id).toBe("exam_quality");
    expect(examQualityRule.priority).toBe(70);
    expect(examQualityRule.supportedScopes).toEqual(["institution", "faculty", "class", "exam"]);
  });

  it("returns null when quality is empty", () => {
    expect(examQualityRule.evaluate(makeCtx([]))).toBeNull();
  });

  it("returns null when no exam has flaggedCount > 0", () => {
    expect(examQualityRule.evaluate(makeCtx([makeQuality("e1", 0), makeQuality("e2", 0)]))).toBeNull();
  });

  it("returns warning when minority of exams are flagged (ratio <= 0.5)", () => {
    const result = examQualityRule.evaluate(makeCtx([makeQuality("e1", 2), makeQuality("e2", 0), makeQuality("e3", 0)]));
    expect(result?.severity).toBe("warning");
    expect(result?.kind).toBe("exam_quality");
    expect(result?.data).toMatchObject({ affectedExamCount: 1, totalExamCount: 3, examIds: ["e1"] });
  });

  it("returns warning when exactly 50% are flagged", () => {
    const result = examQualityRule.evaluate(makeCtx([makeQuality("e1", 1), makeQuality("e2", 0)]));
    expect(result?.severity).toBe("warning");
  });

  it("returns critical when majority of exams are flagged (ratio > 0.5)", () => {
    const result = examQualityRule.evaluate(makeCtx([makeQuality("e1", 2), makeQuality("e2", 1), makeQuality("e3", 0)]));
    expect(result?.severity).toBe("critical");
    expect(result?.data.affectedExamCount).toBe(2);
  });

  it("examIds contains IDs of all flagged exams", () => {
    const result = examQualityRule.evaluate(makeCtx([makeQuality("alpha", 3), makeQuality("beta", 0), makeQuality("gamma", 1)]));
    expect(result?.data.examIds).toEqual(["alpha", "gamma"]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/lib/insights/rules/__tests__/examQuality.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement `examQuality.ts`**

Create `src/lib/insights/rules/examQuality.ts`:

```ts
// src/lib/insights/rules/examQuality.ts
import type { Insight, InsightContext, InsightRule } from "../../types";

export const examQualityRule: InsightRule = {
  id:              "exam_quality",
  priority:        70,
  supportedScopes: ["institution", "faculty", "class", "exam"],

  evaluate(ctx: InsightContext): Insight | null {
    const { quality } = ctx.bundle;
    if (quality.length === 0) return null;

    const flagged = quality.filter((q) => q.flaggedCount > 0);
    if (flagged.length === 0) return null;

    const ratio = flagged.length / quality.length;

    return {
      id:       "exam_quality",
      kind:     "exam_quality",
      severity: ratio > 0.5 ? "critical" : "warning",
      data: {
        affectedExamCount: flagged.length,
        totalExamCount:    quality.length,
        examIds:           flagged.map((q) => q.examId),
      },
    };
  },
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- src/lib/insights/rules/__tests__/examQuality.test.ts`
Expected: 7 tests PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/insights/rules/__tests__/examQuality.test.ts src/lib/insights/rules/examQuality.ts
git commit -m "feat(insights): add examQuality rule with tests"
```

---

### Task 7: topicWeakness rule + ALL_RULES export

**Files:**
- Create: `src/lib/insights/rules/__tests__/topicWeakness.test.ts`
- Create: `src/lib/insights/rules/topicWeakness.ts`
- Modify: `src/lib/insights/buildInsights.ts`

- [ ] **Step 1: Write the failing test**

Create `src/lib/insights/rules/__tests__/topicWeakness.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { topicWeaknessRule } from "../topicWeakness";
import type { InsightContext } from "../../types";
import type { MasteryEntry, TopicMasteryResult } from "@/lib/analytics/types";

function makeMastery(entries: Partial<MasteryEntry>[]): TopicMasteryResult {
  const topics: MasteryEntry[] = entries.map((e, i) => ({
    label:       e.label       ?? `Topic${i}`,
    accuracy:    e.accuracy    ?? 70,
    answerCount: e.answerCount ?? 10,
    smallSample: e.smallSample ?? false,
  }));
  return { topicMastery: topics, difficultyMastery: null, cognitiveMastery: null, coverage: { taggedAnswers: 0, totalAnswers: 0 } };
}

function makeCtx(mastery: TopicMasteryResult): InsightContext {
  return {
    scope: { type: "institution" as const },
    bundle: {
      risk:    { highRisk: [], atRisk: [], declining: [], noActivity: [] },
      mastery,
      quality: [],
    },
  };
}

describe("topicWeaknessRule", () => {
  it("has id 'topic_weakness', priority 60, all four scopes", () => {
    expect(topicWeaknessRule.id).toBe("topic_weakness");
    expect(topicWeaknessRule.priority).toBe(60);
    expect(topicWeaknessRule.supportedScopes).toEqual(["institution", "faculty", "class", "exam"]);
  });

  it("returns null when topicMastery is null", () => {
    const ctx = makeCtx({ topicMastery: null, difficultyMastery: null, cognitiveMastery: null, coverage: { taggedAnswers: 0, totalAnswers: 0 } });
    expect(topicWeaknessRule.evaluate(ctx)).toBeNull();
  });

  it("returns null when all topics are above the warning threshold", () => {
    const ctx = makeCtx(makeMastery([{ accuracy: 80 }, { accuracy: 90 }]));
    expect(topicWeaknessRule.evaluate(ctx)).toBeNull();
  });

  it("suppresses topics where smallSample === true even if accuracy is low", () => {
    const ctx = makeCtx(makeMastery([{ accuracy: 30, smallSample: true }]));
    expect(topicWeaknessRule.evaluate(ctx)).toBeNull();
  });

  it("returns warning when a topic accuracy is in [40, 50)", () => {
    const ctx = makeCtx(makeMastery([{ label: "Algebra", accuracy: 45, smallSample: false }]));
    const result = topicWeaknessRule.evaluate(ctx);
    expect(result?.severity).toBe("warning");
    expect(result?.kind).toBe("topic_weakness");
    expect(result?.data.weakTopics).toHaveLength(1);
    expect((result?.data.weakTopics as Array<{ topic: string }>)[0].topic).toBe("Algebra");
  });

  it("returns critical when any topic accuracy < 40", () => {
    const ctx = makeCtx(makeMastery([{ accuracy: 35, smallSample: false }]));
    expect(topicWeaknessRule.evaluate(ctx)?.severity).toBe("critical");
  });

  it("uses highest severity across all weak topics", () => {
    const ctx = makeCtx(makeMastery([
      { label: "T1", accuracy: 45, smallSample: false },
      { label: "T2", accuracy: 30, smallSample: false },
    ]));
    expect(topicWeaknessRule.evaluate(ctx)?.severity).toBe("critical");
  });

  it("includes all weak topics in data.weakTopics", () => {
    const ctx = makeCtx(makeMastery([
      { label: "Weak1", accuracy: 45, answerCount: 12, smallSample: false },
      { label: "Strong", accuracy: 80, smallSample: false },
      { label: "Weak2", accuracy: 38, answerCount: 8, smallSample: false },
    ]));
    const result = topicWeaknessRule.evaluate(ctx);
    expect(result?.data.weakTopics).toHaveLength(2);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- src/lib/insights/rules/__tests__/topicWeakness.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement `topicWeakness.ts`**

Create `src/lib/insights/rules/topicWeakness.ts`:

```ts
// src/lib/insights/rules/topicWeakness.ts
import { LOW_TOPIC_ACCURACY_WARNING, LOW_TOPIC_ACCURACY_CRITICAL } from "../../constants";
import type { Insight, InsightContext, InsightRule } from "../../types";

export const topicWeaknessRule: InsightRule = {
  id:              "topic_weakness",
  priority:        60,
  supportedScopes: ["institution", "faculty", "class", "exam"],

  evaluate(ctx: InsightContext): Insight | null {
    const topics = ctx.bundle.mastery.topicMastery;
    if (!topics) return null;

    const eligible = topics.filter((t) => !t.smallSample);
    const weak = eligible.filter((t) => t.accuracy < LOW_TOPIC_ACCURACY_WARNING);
    if (weak.length === 0) return null;

    const hasCritical = weak.some((t) => t.accuracy < LOW_TOPIC_ACCURACY_CRITICAL);

    return {
      id:       "topic_weakness",
      kind:     "topic_weakness",
      severity: hasCritical ? "critical" : "warning",
      data: {
        weakTopics: weak.map((t) => ({
          topic:       t.label,
          accuracy:    t.accuracy,
          answerCount: t.answerCount,
        })),
      },
    };
  },
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- src/lib/insights/rules/__tests__/topicWeakness.test.ts`
Expected: 8 tests PASS

- [ ] **Step 5: Add ALL_RULES to buildInsights.ts**

Replace `src/lib/insights/buildInsights.ts` with:

```ts
// src/lib/insights/buildInsights.ts
import type { Insight, InsightContext, InsightRule } from "./types";
import { passRateDropRule }     from "./rules/passRateDrop";
import { riskClusterRule }      from "./rules/riskCluster";
import { publicationDelayRule } from "./rules/publicationDelay";
import { examQualityRule }      from "./rules/examQuality";
import { topicWeaknessRule }    from "./rules/topicWeakness";

export function buildInsights(
  ctx:   InsightContext,
  rules: InsightRule[] = ALL_RULES,
): Insight[] {
  const scopeType = ctx.scope.type;
  return rules
    .filter((r) => r.supportedScopes.includes(scopeType))
    .sort((a, b) => b.priority - a.priority)
    .map((r) => r.evaluate(ctx))
    .filter((i): i is Insight => i !== null);
}

export const ALL_RULES: InsightRule[] = [
  passRateDropRule,
  riskClusterRule,
  publicationDelayRule,
  examQualityRule,
  topicWeaknessRule,
];
```

- [ ] **Step 6: Run full test suite**

Run: `npm test`
Expected: all existing tests pass plus 40+ new insight tests

- [ ] **Step 7: Commit**

```bash
git add src/lib/insights/rules/__tests__/topicWeakness.test.ts src/lib/insights/rules/topicWeakness.ts src/lib/insights/buildInsights.ts
git commit -m "feat(insights): add topicWeakness rule, wire ALL_RULES into buildInsights"
```

---

## Wave 3 — Analytics Integration

### Task 8: getPublicationStats facade

**Files:**
- Modify: `src/lib/analytics/getAnalytics.ts`

`examWhere(scope)` already exists in this file and handles all four scope types.

- [ ] **Step 1: Add PublicationStats import**

In `src/lib/analytics/getAnalytics.ts`, add this import after the existing imports:

```ts
import type { PublicationStats } from "@/lib/insights/types";
```

- [ ] **Step 2: Append getPublicationStats function**

Append to the end of `src/lib/analytics/getAnalytics.ts`:

```ts
export async function getPublicationStats(
  scope: AnalyticsScope,
): Promise<PublicationStats> {
  const where = {
    status: { in: ["PUBLISHED", "CLOSED"] as const },
    ...examWhere(scope),
  };
  const [totalActive, published] = await Promise.all([
    prisma.exam.count({ where }),
    prisma.exam.count({ where: { ...where, resultsPublished: true } }),
  ]);
  return {
    totalActive,
    published,
    unpublished: totalActive - published,
    publicationRate: totalActive > 0 ? (published / totalActive) * 100 : null,
  };
}
```

- [ ] **Step 3: Verify TypeScript compiles**

Run: `npx tsc --noEmit`
Expected: no errors

- [ ] **Step 4: Run test suite**

Run: `npm test`
Expected: all tests passing

- [ ] **Step 5: Commit**

```bash
git add src/lib/analytics/getAnalytics.ts
git commit -m "feat(analytics): add getPublicationStats facade for all AnalyticsScope types"
```

---

## Wave 4 — UI Rollout

### Task 9: InsightsPanel component

**Files:**
- Create: `src/components/InsightsPanel.tsx`

Server component. Pure rendering, no tests.

- [ ] **Step 1: Create `src/components/InsightsPanel.tsx`**

```tsx
// src/components/InsightsPanel.tsx
import type { Insight, InsightKind, InsightSeverity } from "@/lib/insights/types";
import type { AnalyticsScope } from "@/lib/analytics/types";

const INSIGHT_LABELS: Record<InsightKind, string> = {
  pass_rate_drop:    "Pass Rate Drop",
  topic_weakness:    "Topic Weakness",
  publication_delay: "Publication Delay",
  risk_cluster:      "At-Risk Students",
  exam_quality:      "Exam Quality Issues",
};

const SEVERITY_DOT: Record<InsightSeverity, string> = {
  critical: "bg-red-500",
  warning:  "bg-amber-400",
  info:     "bg-blue-400",
};

const SEVERITY_BORDER: Record<InsightSeverity, string> = {
  critical: "border-red-200 bg-red-50 dark:border-red-900/40 dark:bg-red-950/20",
  warning:  "border-amber-200 bg-amber-50 dark:border-amber-900/40 dark:bg-amber-950/20",
  info:     "border-blue-200 bg-blue-50 dark:border-blue-900/40 dark:bg-blue-950/20",
};

const SEVERITY_TEXT: Record<InsightSeverity, string> = {
  critical: "text-red-700 dark:text-red-400",
  warning:  "text-amber-700 dark:text-amber-400",
  info:     "text-blue-700 dark:text-blue-400",
};

function insightSummary(insight: Insight, scope: AnalyticsScope): string {
  const d = insight.data as Record<string, unknown>;
  switch (insight.kind) {
    case "risk_cluster": {
      const count = d.count as number;
      const total = d.total as number;
      if (scope.type === "institution") return `${count} of ${total} students institution-wide are at risk.`;
      if (scope.type === "faculty")     return `${count} of ${total} students across your classes are at risk.`;
      return `${count} of ${total} students in this ${scope.type} are at risk.`;
    }
    case "pass_rate_drop": {
      const drop = d.drop as number;
      const cur  = d.currentYear as string;
      const prev = d.previousYear as string;
      return `Pass rate dropped ${Math.round(drop)} pts from ${prev} to ${cur}.`;
    }
    case "publication_delay": {
      const unpub = d.unpublishedCount as number;
      const total = d.totalActive as number;
      return `${unpub} of ${total} exams have unpublished results.`;
    }
    case "exam_quality": {
      const aff   = d.affectedExamCount as number;
      const total = d.totalExamCount as number;
      return `${aff} of ${total} exams have flagged questions.`;
    }
    case "topic_weakness": {
      const topics = d.weakTopics as Array<{ topic: string }>;
      if (topics.length === 1) return `"${topics[0].topic}" has low accuracy.`;
      return `${topics.length} topics have low accuracy.`;
    }
  }
}

type Props = {
  insights:   Insight[];
  scope:      AnalyticsScope;
  showEmpty?: boolean;
};

export function InsightsPanel({ insights, scope, showEmpty = false }: Props) {
  if (insights.length === 0) {
    if (!showEmpty) return null;
    return <p className="text-sm text-slate-400 italic">No active alerts.</p>;
  }

  return (
    <div className="space-y-2">
      {insights.map((insight) => (
        <div
          key={insight.id}
          className={`flex items-start gap-3 rounded-lg border px-4 py-3 ${SEVERITY_BORDER[insight.severity]}`}
        >
          <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${SEVERITY_DOT[insight.severity]}`} />
          <div>
            <p className={`text-xs font-semibold uppercase tracking-wide ${SEVERITY_TEXT[insight.severity]}`}>
              {INSIGHT_LABELS[insight.kind]}
            </p>
            <p className="text-sm text-slate-700 dark:text-zinc-300 mt-0.5">
              {insightSummary(insight, scope)}
            </p>
          </div>
        </div>
      ))}
    </div>
  );
}
```

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit`
Expected: no errors

- [ ] **Step 3: Commit**

```bash
git add src/components/InsightsPanel.tsx
git commit -m "feat(insights): add InsightsPanel server component"
```

---

### Task 10: Admin intelligence page wiring

**Files:**
- Modify: `src/app/(admin)/admin/intelligence/page.tsx`

Replace the entire file:

- [ ] **Step 1: Replace `src/app/(admin)/admin/intelligence/page.tsx`**

```tsx
// src/app/(admin)/admin/intelligence/page.tsx
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import {
  getStudentRisk,
  getTopicMastery,
  getExamQuality,
  getInstitutionTrends,
  getPublicationStats,
} from "@/lib/analytics/getAnalytics";
import { buildInsights } from "@/lib/insights/buildInsights";
import { InsightsPanel } from "@/components/InsightsPanel";
import { IntelligenceShell } from "./IntelligenceShell";
import type { AnalyticsBundle } from "@/lib/insights/types";

export default async function IntelligencePage() {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") redirect("/login");

  const scope = { type: "institution" as const };

  const [riskReport, mastery, qualityResults, trends, publication, allStudents] = await Promise.all([
    getStudentRisk(scope),
    getTopicMastery(scope),
    getExamQuality(scope),
    getInstitutionTrends(),
    getPublicationStats(scope),
    prisma.studentProfile.findMany({
      select: { id: true, firstName: true, lastName: true, studentNumber: true },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    }),
  ]);

  const bundle: AnalyticsBundle = {
    risk:        riskReport,
    mastery,
    quality:     qualityResults,
    trends,
    publication,
  };
  const insights = buildInsights({ scope, bundle });

  return (
    <div className="space-y-6">
      <h1 className="page-title">Intelligence</h1>
      <InsightsPanel insights={insights} scope={scope} showEmpty />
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

- [ ] **Step 2: Verify TypeScript compiles**

Run: `npx tsc --noEmit`
Expected: no errors

- [ ] **Step 3: Run test suite**

Run: `npm test`
Expected: all tests passing

- [ ] **Step 4: Commit**

```bash
git add src/app/(admin)/admin/intelligence/page.tsx
git commit -m "feat(intelligence): wire InsightsPanel into admin intelligence page"
```

---

### Task 11: Faculty dashboard wiring

**Files:**
- Modify: `src/app/(faculty)/faculty/page.tsx`

The existing dashboard has 7 parallel queries and its own raw topic weakness / needs-attention cards. Add 4 analytics queries; render `InsightsPanel` as the first child. Do NOT remove existing cards.

- [ ] **Step 1: Add imports**

After existing imports in `src/app/(faculty)/faculty/page.tsx`, add:

```tsx
import { getStudentRisk, getTopicMastery, getExamQuality, getPublicationStats } from "@/lib/analytics/getAnalytics";
import { buildInsights } from "@/lib/insights/buildInsights";
import { InsightsPanel } from "@/components/InsightsPanel";
import type { AnalyticsBundle } from "@/lib/insights/types";
```

- [ ] **Step 2: Define scope and extend Promise.all**

After `const facultyId = user.facultyId;`, add:

```tsx
const facultyScope = { type: "faculty" as const, facultyId };
```

Extend the existing `Promise.all` to include 4 more fetches at the end (keeping all 7 existing fetches unchanged):

```tsx
const [
  classCount, examCount, pendingCount, submittedAttempts,
  needsAttentionExams, rawAnswers, recentSubmissions,
  riskReport, mastery, qualityResults, publication,
] = await Promise.all([
  // ... existing 7 queries unchanged ...
  getStudentRisk(facultyScope),
  getTopicMastery(facultyScope),
  getExamQuality(facultyScope),
  getPublicationStats(facultyScope),
]);
```

After the Promise.all, add:

```tsx
const bundle: AnalyticsBundle = { risk: riskReport, mastery, quality: qualityResults, publication };
const insights = buildInsights({ scope: facultyScope, bundle });
```

- [ ] **Step 3: Add InsightsPanel to JSX**

Insert as first child of the outer `<div className="space-y-6">`:

```tsx
return (
  <div className="space-y-6">
    {insights.length > 0 && (
      <InsightsPanel insights={insights} scope={facultyScope} />
    )}
    {/* Header — unchanged */}
    <DashboardHeader ... />
```

- [ ] **Step 4: Verify TypeScript compiles**

Run: `npx tsc --noEmit`
Expected: no errors

- [ ] **Step 5: Run test suite**

Run: `npm test`
Expected: all tests passing

- [ ] **Step 6: Commit**

```bash
git add src/app/(faculty)/faculty/page.tsx
git commit -m "feat(intelligence): wire InsightsPanel into faculty dashboard"
```

---

### Task 12: Faculty exam results page wiring

**Files:**
- Modify: `src/app/(faculty)/faculty/exams/[examId]/results/page.tsx`

Current file fetches `examQualityResults` and `topicMastery`. Add `riskReport` and `publication`, assemble bundle, render `InsightsPanel` between the publication status banner and the summary stat cards.

- [ ] **Step 1: Update imports**

Replace the existing analytics import line:

```tsx
import { getExamQuality, getTopicMastery } from "@/lib/analytics/getAnalytics";
```

With:

```tsx
import { getExamQuality, getTopicMastery, getStudentRisk, getPublicationStats } from "@/lib/analytics/getAnalytics";
import { buildInsights } from "@/lib/insights/buildInsights";
import { InsightsPanel } from "@/components/InsightsPanel";
import type { AnalyticsBundle } from "@/lib/insights/types";
```

- [ ] **Step 2: Define scope and update Promise.all**

Before the existing `Promise.all`, add:

```tsx
const examScope = { type: "exam" as const, examId: params.examId };
```

Replace the existing Promise.all:

```tsx
const [examQualityResults, topicMastery, riskReport, publication] = await Promise.all([
  getExamQuality(examScope),
  getTopicMastery(examScope),
  getStudentRisk(examScope),
  getPublicationStats(examScope),
]);
const examQuality = examQualityResults[0] ?? null;

const bundle: AnalyticsBundle = {
  risk:        riskReport,
  mastery:     topicMastery,
  quality:     examQualityResults,
  publication,
};
const insights = buildInsights({ scope: examScope, bundle });
```

- [ ] **Step 3: Add InsightsPanel to JSX**

Between the publication status banner block and the summary stats grid, insert:

```tsx
      {insights.length > 0 && (
        <InsightsPanel insights={insights} scope={examScope} />
      )}

      {/* Summary stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
```

- [ ] **Step 4: Verify TypeScript compiles**

Run: `npx tsc --noEmit`
Expected: no errors

- [ ] **Step 5: Run full test suite**

Run: `npm test`
Expected: all tests passing

- [ ] **Step 6: Commit**

```bash
git add "src/app/(faculty)/faculty/exams/[examId]/results/page.tsx"
git commit -m "feat(intelligence): wire InsightsPanel into faculty exam results page"
```

---

## Security Checklist

Before marking implementation complete, verify:
- [ ] `InsightsPanel` never renders `correctChoice`, answer keys, or student PII — no rule exposes these in `data`
- [ ] `getPublicationStats` uses `examWhere(scope)` for all filters — no cross-scope data leakage
- [ ] Faculty results page: ownership check (`exam.class.facultyId !== user.facultyId → redirect`) runs before insight evaluation
- [ ] No rule file fetches from Prisma — all rules are pure functions reading only from `ctx.bundle`
- [ ] `riskCluster.data` never includes student names or IDs — only `count`, `total`, and optional scope ID
