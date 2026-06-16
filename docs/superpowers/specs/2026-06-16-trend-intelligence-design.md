# Phase 3.3 — Trend Intelligence (Student & Exam Intelligence) Design

## Overview

Phase 3.3 transforms raw exam data into actionable insight for faculty and administrators. It introduces three analytics capabilities — Student Risk Detection, Topic Mastery Trends, and Exam Quality Analytics — backed by a reusable, role-agnostic analytics layer that Phase 3.4 (Predictive Analytics) will consume directly.

No Prisma schema changes are required. All analytics are derived from existing `ExamAttempt`, `AttemptAnswer`, and `Question` data.

---

## Architecture

```
getAnalytics.ts  (public API — Prisma fetch + builder call)
  ├── buildStudentRisk.ts    (pure function — no Prisma)
  ├── buildTopicMastery.ts   (pure function — no Prisma)
  └── buildExamQuality.ts    (pure function — no Prisma)

Server component pages
  → import getStudentRisk / getTopicMastery / getExamQuality from getAnalytics.ts
  → pass pre-fetched result objects to presentational panel components
  → panels never fetch data internally
```

**Two namespaces, two concerns:**

| Namespace | Purpose |
|---|---|
| `src/lib/admin/reports/` | Output-driven: PDF, Excel, CSV generation |
| `src/lib/analytics/` | Decision-driven: insights and intelligence |

The analytics namespace is role-agnostic. Faculty pages scope it by ownership; admin pages use institution-wide scope. Phase 3.4 augments `getAnalytics.ts` without touching builders or pages.

---

## Analytics Scope

```ts
// src/lib/analytics/types.ts

export type AnalyticsScope =
  | { type: "exam";        examId: string }
  | { type: "class";       classId: string }
  | { type: "faculty";     facultyId: string }
  | { type: "institution" };
```

**Scope → auth rule:**

| Scope | Who may use it | Prisma WHERE clause |
|---|---|---|
| `exam` | Faculty (own exam) or Admin | `examId = X` |
| `class` | Faculty (own class) or Admin | `classId = X` |
| `faculty` | Faculty (self) or Admin | `class.facultyId = X` |
| `institution` | Admin only | no restriction |

Ownership enforcement lives in the server component, not in the builder or façade.

---

## Builder Layer

Builders are pure TypeScript functions. They receive pre-fetched data objects and return typed analytics results. They have no Prisma imports, no `fetch` calls, and no side effects. This makes them trivially unit-testable.

### Raw input types

```ts
// src/lib/analytics/types.ts

export type StudentAnswerRaw = {
  isCorrect:     boolean;
  cognitiveLevel: string | null;   // from question.aiCognitiveLevel
  topic:          string | null;   // from question.topic
};

export type StudentRaw = {
  id:            string;
  name:          string;           // firstName + " " + lastName
  studentNumber: string;
  attempts: Array<{
    percent: number | null;
    passed:  boolean | null;
  }>;
  answers: StudentAnswerRaw[];     // all AttemptAnswers across all attempts
};

export type AnswerRaw = {
  isCorrect:    boolean;
  topic:        string | null;
  aiDifficulty: string | null;
  aiCognitive:  string | null;
};

export type QuestionRaw = {
  number:       number;
  correctCount: number;            // sum of AttemptAnswer.isCorrect for this question
  totalAnswers: number;            // count of AttemptAnswer rows for this question
};

export type ExamRaw = {
  id:        string;
  title:     string;
  questions: QuestionRaw[];
};
```

---

### Builder A — `buildStudentRisk`

**Signature:**
```ts
export function buildStudentRisk(students: StudentRaw[]): StudentRiskReport
```

**Risk level — priority-ordered, first match wins:**

| Priority | Level | Condition |
|---|---|---|
| 1 | `high_risk` | `failCount >= 2` |
| 2 | `at_risk` | `failCount === 1` OR `(avgPercent !== null && avgPercent < 75 && failCount === 0)` |
| 3 | `declining` | `trend === "declining"` (linear regression slope < −2 over ≥3 attempts) |
| 4 | `no_activity` | `totalAttempts === 0` |
| — | healthy | everything else — **excluded from output** |

Trend uses linear regression over chronological `percent` values, identical to `computeStudentAnalytics` in `src/lib/admin/reports/analytics/`. The logic is not re-implemented — `buildStudentRisk` imports and calls the same slope calculation.

**Reasons generation — explainability rules:**

Each `StudentRiskEntry.reasons` is a `string[]` of human-readable clauses. Generation rules:

1. If `failCount >= 2` → `"Failed ${failCount} exams"`
2. If `failCount === 1` → `"Failed 1 exam"`
3. If `avgPercent !== null && avgPercent < 75` → `"Average score ${Math.round(avgPercent)}%"`
4. If `trend === "declining"` → `"Declining trend across last ${n} exams"`
5. For each cognitive level with accuracy < 60%, worst first, up to 1: → `"Weak in ${level} questions (${pct}% accuracy)"`
6. For each topic with accuracy < 50%, worst first, up to 2: → `"Weak in ${topic} (${pct}% accuracy)"`

Total reasons capped at 4 to prevent UI overflow. Rules 5 and 6 are skipped if no answer data has non-null cognitive/topic values.

**Output types:**

```ts
export type StudentRiskEntry = {
  studentId:     string;
  studentName:   string;
  studentNumber: string;
  riskLevel:     "high_risk" | "at_risk" | "declining" | "no_activity";
  reasons:       string[];
  stats: {
    totalAttempts: number;
    failCount:     number;
    avgPercent:    number | null;
    trend:         "improving" | "declining" | "stable" | "insufficient_data";
  };
};

export type StudentRiskReport = {
  highRisk:   StudentRiskEntry[];
  atRisk:     StudentRiskEntry[];
  declining:  StudentRiskEntry[];
  noActivity: StudentRiskEntry[];
};
```

---

### Builder B — `buildTopicMastery`

**Signature:**
```ts
export function buildTopicMastery(answers: AnswerRaw[]): TopicMasteryResult
```

**Processing:** For each dimension (topic, aiDifficulty, aiCognitive), group answers by non-null values, compute `accuracy = correctCount / totalAnswers` per group, sort worst-first.

**Graceful degradation — hard rules:**
- `topicMastery: null` if zero answers have a non-null `topic`
- `difficultyMastery: null` if zero answers have a non-null `aiDifficulty`
- `cognitiveMastery: null` if zero answers have a non-null `aiCognitive`

Partial coverage (some answers tagged, some not) includes only tagged answers — untagged answers are never mixed into any group.

**Output types:**

```ts
export type MasteryEntry = {
  label:       string;
  accuracy:    number;       // 0.0–1.0
  answerCount: number;       // total answers for this label value
};

export type TopicMasteryResult = {
  topicMastery:      MasteryEntry[] | null;   // worst-first; null if no topic metadata
  difficultyMastery: MasteryEntry[] | null;   // worst-first; null if no difficulty metadata
  cognitiveMastery:  MasteryEntry[] | null;   // worst-first; null if no cognitive metadata
};
```

---

### Builder C — `buildExamQuality`

**Signature:**
```ts
export function buildExamQuality(exams: ExamRaw[]): ExamQualityResult[]
```

**Flag thresholds (per question):**

| Flag | Condition | Example explanation string |
|---|---|---|
| `too_difficult` | `difficultyIndex <= 0.20` | `"Too Difficult (index 0.14)"` |
| `too_easy` | `difficultyIndex >= 0.90` | `"Too Easy (index 0.96)"` |
| `healthy` | `0.21–0.89` | `"Healthy (index 0.52)"` |
| `unchecked` | `totalAnswers === 0` | `"No attempts yet"` |

`difficultyIndex = correctCount / totalAnswers`. Questions with `totalAnswers === 0` are flagged `unchecked` and excluded from `flaggedCount`.

**Output types:**

```ts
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
  flaggedCount:   number;       // too_easy + too_difficult only
  healthyCount:   number;
  uncheckedCount: number;
  questions:      QuestionQuality[];
};
```

For institution scope, the façade returns `ExamQualityResult[]` — one entry per exam. The admin page filters to display only entries where `flaggedCount > 0`, but derives the summary counters from the full unfiltered array.

---

## Analytics Façade

```ts
// src/lib/analytics/getAnalytics.ts

export async function getStudentRisk(scope: AnalyticsScope): Promise<StudentRiskReport>
export async function getTopicMastery(scope: AnalyticsScope): Promise<TopicMasteryResult>
export async function getExamQuality(scope: AnalyticsScope): Promise<ExamQualityResult[]>
```

Each function:
1. Accepts a scope
2. Constructs a Prisma WHERE clause from the scope
3. Fetches the minimum required raw data
4. Calls the corresponding pure builder
5. Returns the typed result

This is the **only place Prisma appears** in the analytics system. Pages and panels import exclusively from `getAnalytics.ts`. Builders are never imported by pages.

**Future injection points** (Phase 3.4 and beyond):
- Response caching (e.g., `unstable_cache` per scope key)
- Rate limiting or quota enforcement
- AI score augmentation (wrap builder result before returning)
- Feature-flag-gated experimental models

---

## UI Surfaces

### Admin — `/admin/intelligence`

**Server component:** Fetches all three analytics in parallel, passes to `IntelligenceShell`:

```ts
const [riskReport, mastery, qualityResults] = await Promise.all([
  getStudentRisk({ type: "institution" }),
  getTopicMastery({ type: "institution" }),
  getExamQuality({ type: "institution" }),
]);
```

**`IntelligenceShell.tsx` (client):** Three-tab layout.

**Tab 1 — Student Risk**

Summary line at the top: *"N students flagged for attention"* derived from the combined length of all four arrays.

Toggle control (off by default): **Show all students** — when on, renders the full student roster without risk filtering alongside the risk groups.

Four collapsible sections with count badges:
- 🔴 High Risk
- 🟡 At Risk
- 🟠 Declining
- ⚪ No Activity

Each row: student name + student number + risk badge + reason pills (one pill per reason string).

Empty state (all arrays empty, toggle off): *"All students are currently on track."*

**Tab 2 — Topic Mastery**

Three subsections: Topics, Difficulty, Cognitive. Each renders as an accuracy list (label + percentage, sorted worst-first). Subsections with `null` results are silently omitted — no placeholder, no heading.

Empty state (all three null): *"No tagged question data available for this view yet."*

**Tab 3 — Exam Quality**

Summary bar at the top (always visible, derived from the full unfiltered `ExamQualityResult[]`):
*"N exams analyzed · N require attention"*

Below: list of exams where `flaggedCount > 0`. Each exam row expands to show flagged questions with `flag` badge + `explanation` string.

Empty state (no flagged exams): *"All examined questions are within the healthy difficulty range."*

---

### Faculty — Embedded Panels

Two purely presentational panel components. Both accept pre-fetched result objects as props and contain **zero data-fetching logic**.

**`ExamQualityPanel`**
- Props: `ExamQualityResult`
- Renders flagged questions list with explanation strings
- Embeds on the faculty exam results page, below the score table
- Hidden entirely if `flaggedCount === 0` and `uncheckedCount === 0`

**`TopicMasteryPanel`**
- Props: `TopicMasteryResult`
- Renders up to three mastery subsections with the same graceful-degradation logic as the admin tab
- Embeds on the faculty exam results page, below `ExamQualityPanel`
- Uses same empty state message: *"No tagged question data available for this view yet."*

**Faculty student risk**
- A risk badge column added to the existing class assessment list page
- Risk level + reasons rendered as an expandable row or tooltip
- Server component fetches `getStudentRisk({ type: "faculty", facultyId })` for that class's students

The server components for faculty pages enforce ownership before calling `getAnalytics`:
```ts
if (exam.class.facultyId !== user.facultyId) redirect("/unauthorized");
```

---

## Navigation

**Admin sidebar ANALYTICS group — final order:**

```
Reports           → /admin/reports
Intelligence      → /admin/intelligence    ← new
Scheduled Reports → /admin/scheduled-reports
```

Intelligence sits between output-generation (Reports) and automation (Scheduled Reports), reflecting the consume-before-automate mental model.

**`nav-config.ts`:** Add `"intelligence"` to `IconKey` union. Add nav item to `adminNav` ANALYTICS group in the order above.

**`Sidebar.tsx`:** Add `IconBrain` SVG function (outline style, same stroke parameters as existing icons). Register `"intelligence": <IconBrain />` in `ICON_MAP`.

---

## File Map

```
src/lib/analytics/
  types.ts                         AnalyticsScope + all raw input + result types
  buildStudentRisk.ts              pure builder + unit tests
  buildTopicMastery.ts             pure builder + unit tests
  buildExamQuality.ts              pure builder + unit tests
  getAnalytics.ts                  façade: Prisma fetch + builder call

src/app/(admin)/admin/intelligence/
  page.tsx                         server component (institution scope, parallel fetch)
  IntelligenceShell.tsx            client shell (three tabs, "show all" toggle)

src/app/(faculty)/faculty/exams/[examId]/results/
  ExamQualityPanel.tsx             presentational panel (faculty exam quality)
  TopicMasteryPanel.tsx            presentational panel (faculty topic mastery)

(faculty student risk adds a badge column to the existing class assessment list page)

src/lib/nav-config.ts              add "intelligence" to IconKey; insert nav item
src/components/Sidebar.tsx         add IconBrain; register in ICON_MAP
```

---

## Security Constraints

- Faculty queries must always be ownership-scoped (`exam.class.facultyId === auth.user.facultyId`). Ownership is checked in the server component before calling `getAnalytics`.
- Admin queries have no faculty restriction.
- No student-facing exposure in Phase 3.3. The `/student` routes receive no analytics data from this system.
- `correctChoice` and answer keys are never included in any analytics result or raw input type.
- `passwordHash` is never fetched in any analytics query.

---

## What Is Explicitly Out of Scope

- ML models, predictive scores, or failure prediction (Phase 3.4)
- Chart visualizations (bar charts, line graphs) — all analytics rendered as sorted text lists with percentages
- Faculty Analytics (cross-faculty pass rate comparison) — Phase 3.3-b (Cluster 2)
- Academic Year trend lines — Phase 3.3-b (Cluster 2)
- Email or notification delivery of intelligence reports
- Caching layer — left as a Phase 3.4 injection via `getAnalytics.ts`
- Any new Prisma schema changes
