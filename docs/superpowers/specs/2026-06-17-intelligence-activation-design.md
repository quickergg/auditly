# Phase 3.4 — Intelligence Activation Layer Design

**Date:** 2026-06-17
**Status:** Approved

---

## Overview

Phase 3.4 introduces a rule-based insight engine that reads the existing analytics bundles (risk, mastery, quality, publication, trends) and surfaces actionable alerts to admins and faculty. Rules produce structured data facts; the UI renders wording. This separation keeps rule logic stable as Phase 3.5 adds AI consumption.

---

## Section 1 — Data Layer

### Types (`src/lib/insights/types.ts`)

```ts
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

// Derived from AnalyticsScope["type"] to prevent silent drift when new scope types are added.
// If AnalyticsScope gains "department" or "section", TypeScript will require updating supportedScopes.
export type RuleScope = AnalyticsScope["type"];

export interface InsightRule {
  id:              string;
  priority:        number;         // higher = shown first in UI
  supportedScopes: RuleScope[];    // skip-before-evaluate optimization
  evaluate(ctx: InsightContext): Insight | null;
}

export type InsightContext = {
  scope:  AnalyticsScope;
  bundle: AnalyticsBundle;
};

export type AnalyticsBundle = {
  risk:         StudentRiskReport;
  mastery:      TopicMasteryResult;
  quality:      ExamQualityResult[];
  publication?: PublicationStats;   // absent when scope has no publication data
  trends?:      InstitutionTrendsResult; // institution scope only
};

export type PublicationStats = {
  totalActive:     number;
  published:       number;
  unpublished:     number;
  publicationRate: number | null;  // null when totalActive === 0
};
```

`Insight.data` carries structured facts — `count`, `rate`, `examIds`, etc. — never UI copy. The rendering layer produces wording from these facts.

**Security constraints:**
- `correctChoice` and answer keys must never appear in any `data` payload
- `passwordHash` must never be fetched or referenced in any insight path
- Student PII (names, IDs) must never appear in `data` at institution or faculty scope

---

## Section 2 — Rule Registry

### Constants (`src/lib/insights/constants.ts`)

```ts
export const PASS_RATE_DROP_WARNING  = 10;  // percentage points
export const PASS_RATE_DROP_CRITICAL = 20;

export const LOW_TOPIC_ACCURACY_WARNING  = 50;  // percent
export const LOW_TOPIC_ACCURACY_CRITICAL = 40;

export const LOW_PUBLICATION_RATE_WARNING  = 80;  // percent
export const LOW_PUBLICATION_RATE_CRITICAL = 60;

export const RISK_CLUSTER_SIZE = 5;          // absolute count threshold

export const EXAM_DIFFICULTY_THRESHOLD = 0.20;  // difficulty index
export const EXAM_EASY_THRESHOLD       = 0.90;
```

All thresholds are explicit named constants. No magic numbers in rule logic.

### Severity bands

| Metric | Warning | Critical |
|---|---|---|
| Pass rate drop (pts) | ≥ 10 | ≥ 20 |
| Topic accuracy (%) | < 50 | < 40 |
| Publication rate (%) | < 80 | < 60 |
| Risk cluster (count) | ≥ 5 | (no critical band — count alone is not severity) |
| Exam quality | any flagged | majority flagged |

### `buildInsights` (`src/lib/insights/buildInsights.ts`)

```ts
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

Rules are filtered by `supportedScopes` before `evaluate()` is called — incompatible rules never run.

### Five rules (`src/lib/insights/rules/`)

#### `passRateDrop.ts` — priority 100

- **supportedScopes:** `["institution"]`
- **Explicit data guard:** First line of `evaluate`: `if (!ctx.bundle.trends) return null`. `supportedScopes` restricts where the rule runs; this guard makes the `trends` dependency explicit so the rule is safe if called outside normal flow (e.g., tests with partial bundles).
- **Logic:** Find the two most recent data points where `activeExamCount > 0`. Compare `passRate`. Compute drop.
- **Severity:** `warning` if drop ≥ `PASS_RATE_DROP_WARNING`, `critical` if ≥ `PASS_RATE_DROP_CRITICAL`
- **Returns null** if `bundle.trends` absent, fewer than 2 active years, or either year has `passRate === null`
- **data shape:**
  ```ts
  {
    drop:          number;  // percentage points, positive = decline
    currentRate:   number;
    previousRate:  number;
    currentYear:   string;  // yearLabel
    previousYear:  string;
  }
  ```

#### `riskCluster.ts` — priority 90

- **supportedScopes:** `["institution", "faculty", "class", "exam"]`
- **Logic:** Sum `highRisk` and `atRisk` entries from `bundle.risk`. If count ≥ `RISK_CLUSTER_SIZE`, fire.
- **Severity:** `warning` (count alone does not escalate to critical)
- **Returns null** if combined count < `RISK_CLUSTER_SIZE`
- **data shape:**
  ```ts
  {
    count:     number;   // highRisk + atRisk
    total:     number;   // all students in scope
    classId?:  string;   // present at class/exam scope
    className?: string;
  }
  ```

#### `publicationDelay.ts` — priority 80

- **supportedScopes:** `["institution", "faculty", "class", "exam"]`
- **Requires:** `bundle.publication` non-null, `totalActive > 0`
- **Logic:** Check `publicationRate` against thresholds.
- **Severity:** `warning` if rate < `LOW_PUBLICATION_RATE_WARNING`, `critical` if < `LOW_PUBLICATION_RATE_CRITICAL`
- **Returns null** if `bundle.publication` absent or `totalActive === 0`
- **data shape:**
  ```ts
  {
    rate:             number;   // 0–100
    unpublishedCount: number;
    totalActive:      number;
  }
  ```

#### `examQuality.ts` — priority 70

- **supportedScopes:** `["institution", "faculty", "class", "exam"]`
- **Definition:** A "flagged exam" is any `ExamQualityResult` where `flaggedCount > 0`. Severity-weighted question flags are not used — the rule operates at exam granularity only.
- **Logic:**
  ```ts
  const flagged = bundle.quality.filter(q => q.flaggedCount > 0);
  const ratio = flagged.length / bundle.quality.length;
  ```
  Fire if `flagged.length > 0`.
- **Severity:** `warning` if `ratio ≤ 0.5`, `critical` if `ratio > 0.5`
- **Returns null** if `bundle.quality` is empty or no exam has `flaggedCount > 0`
- **data shape:**
  ```ts
  {
    affectedExamCount: number;
    totalExamCount:    number;
    examIds:           string[];  // IDs of flagged exams, for drill-down
  }
  ```

#### `topicWeakness.ts` — priority 60

- **supportedScopes:** `["institution", "faculty", "class", "exam"]`
- **`smallSample` suppression:** Topics where `smallSample === true` are explicitly skipped — not filtered as "not weak", but suppressed as statistically unreliable. This is a data-quality gate, not a threshold check.
- **Logic:**
  ```ts
  const eligible = topics.filter(t => !t.smallSample);
  const weak = eligible.filter(t => t.accuracy < LOW_TOPIC_ACCURACY_WARNING);
  ```
  Fire if `weak.length > 0`.
- **Severity per topic:** `warning` if `accuracy ∈ [LOW_TOPIC_ACCURACY_CRITICAL, LOW_TOPIC_ACCURACY_WARNING)`, `critical` if `< LOW_TOPIC_ACCURACY_CRITICAL`. The insight takes the highest severity across all weak topics.
- **Returns null** if `bundle.mastery.topicMastery` is null, or no eligible topic is below the warning threshold
- **data shape:**
  ```ts
  {
    weakTopics: Array<{
      topic:       string;
      accuracy:    number;
      answerCount: number;
    }>;
  }
  ```

---

## Section 3 — Admin UI

### New facade function (`src/lib/analytics/getAnalytics.ts`)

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

Uses the existing `examWhere(scope)` helper for consistent filter application across all scopes.

### Admin intelligence page (`/admin/intelligence/page.tsx`)

Add to existing `Promise.all`:

```ts
const [risk, mastery, quality, trends, publication] = await Promise.all([
  getStudentRisk({ type: "institution" }),
  getTopicMastery({ type: "institution" }),
  getExamQuality({ type: "institution" }),
  getInstitutionTrends(),
  getPublicationStats({ type: "institution" }),
]);
const bundle: AnalyticsBundle = { risk, mastery, quality, trends, publication };
const insights = buildInsights({ scope: { type: "institution" }, bundle });
```

### `InsightsPanel` component (`src/components/InsightsPanel.tsx`)

Server component. Receives `insights: Insight[]` and `scope: AnalyticsScope`.

```ts
const INSIGHT_LABELS: Record<InsightKind, string> = {
  pass_rate_drop:    "Pass Rate Drop",
  topic_weakness:    "Topic Weakness",
  publication_delay: "Publication Delay",
  risk_cluster:      "At-Risk Students",
  exam_quality:      "Exam Quality Issues",
};
```

Severity rendering:

| Severity | Icon | Color |
|---|---|---|
| `critical` | ● | red |
| `warning`  | ● | amber |
| `info`     | ● | blue |

Empty state: quiet "No active alerts." — hidden when `insights.length === 0` on faculty pages; shown explicitly on admin page.

Page layout (admin intelligence):

```
InsightsPanel      ← new, above all existing panels
StudentRisk
TopicMastery
ExamQuality
```

---

## Section 4 — Faculty UI

### `exam` scope added to `RuleScope`

`RuleScope` is derived as `AnalyticsScope["type"]`, so adding `exam` to `AnalyticsScope` (which is already there) automatically includes it in `RuleScope`. No separate change to the type definition is needed — `exam` scope is already present in `AnalyticsScope` and handled by `examWhere()`.

Updated `supportedScopes`:

| Rule | supportedScopes |
|---|---|
| `passRateDrop` | `["institution"]` |
| `riskCluster` | `["institution", "faculty", "class", "exam"]` |
| `publicationDelay` | `["institution", "faculty", "class", "exam"]` |
| `examQuality` | `["institution", "faculty", "class", "exam"]` |
| `topicWeakness` | `["institution", "faculty", "class", "exam"]` |

### Two embed points

| Page | Scope |
|---|---|
| `/faculty/page.tsx` | `{ type: "faculty", facultyId }` |
| `/faculty/exams/[examId]/results` | `{ type: "exam", examId }` |

### Faculty dashboard (`/faculty/page.tsx`)

```ts
const [risk, mastery, quality, publication] = await Promise.all([
  getStudentRisk({ type: "faculty", facultyId: user.facultyId }),
  getTopicMastery({ type: "faculty", facultyId: user.facultyId }),
  getExamQuality({ type: "faculty", facultyId: user.facultyId }),
  getPublicationStats({ type: "faculty", facultyId: user.facultyId }),
]);
const bundle: AnalyticsBundle = { risk, mastery, quality, publication };
const insights = buildInsights({ scope: { type: "faculty", facultyId: user.facultyId }, bundle });
```

`InsightsPanel` renders at the top of the page. Empty state hidden when no insights — faculty dashboard stays clean.

### Exam results page (`/faculty/exams/[examId]/results`)

```ts
const [risk, mastery, quality, publication] = await Promise.all([
  getStudentRisk({ type: "exam", examId }),
  getTopicMastery({ type: "exam", examId }),
  getExamQuality({ type: "exam", examId }),
  getPublicationStats({ type: "exam", examId }),
]);
const bundle: AnalyticsBundle = { risk, mastery, quality, publication };
const insights = buildInsights({ scope: { type: "exam", examId }, bundle });
```

Page layout (exam results):

```
[existing score table]
InsightsPanel
ExamQualityPanel
TopicMasteryPanel
```

Score table first preserves the cognitive flow: what happened → what it means → why.

### Wording with denominator context

`InsightsPanel` uses `scope` alongside `data` to render scope-appropriate wording. All count-based insights include a denominator for trust and scale:

```ts
// riskCluster
scope.type === "faculty"
  ? `${data.count} of ${data.total} students across your classes are at risk.`
  : `${data.count} of ${data.total} students in ${data.className} are at risk.`

// publicationDelay
`${data.unpublishedCount} of ${data.totalActive} exams have unpublished results (${Math.round(100 - data.rate)}% unpublished).`

// examQuality
`${data.affectedExamCount} of ${data.totalExamCount} exams have flagged questions.`
```

---

## File Map

| Path | Action | Purpose |
|---|---|---|
| `src/lib/insights/types.ts` | Create | All insight types |
| `src/lib/insights/constants.ts` | Create | Threshold constants |
| `src/lib/insights/buildInsights.ts` | Create | Pure evaluator + ALL_RULES |
| `src/lib/insights/rules/passRateDrop.ts` | Create | Rule + tests |
| `src/lib/insights/rules/riskCluster.ts` | Create | Rule + tests |
| `src/lib/insights/rules/publicationDelay.ts` | Create | Rule + tests |
| `src/lib/insights/rules/examQuality.ts` | Create | Rule + tests |
| `src/lib/insights/rules/topicWeakness.ts` | Create | Rule + tests |
| `src/lib/analytics/getAnalytics.ts` | Modify | Add `getPublicationStats()` |
| `src/components/InsightsPanel.tsx` | Create | Shared UI component |
| `src/app/(admin)/admin/intelligence/page.tsx` | Modify | Add insights, publication, trends to bundle |
| `src/app/(faculty)/faculty/page.tsx` | Modify | Add faculty-scoped insights |
| `src/app/(faculty)/faculty/exams/[examId]/results/page.tsx` | Modify | Add exam-scoped insights |

---

## Security Constraints

- All admin routes must enforce `requireRole("ADMIN")`
- Faculty queries must always be ownership-scoped (`exam.class.facultyId === auth.user.facultyId`)
- `correctChoice` and answer keys must never appear in any insight `data` payload
- `passwordHash` must never be fetched in any analytics or insight code path
- Student PII (names, IDs) must never appear in `data` at institution or faculty scope
- `GEMINI_API_KEY` must never be exposed to the client bundle (server-side only)
