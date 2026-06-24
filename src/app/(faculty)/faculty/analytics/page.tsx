import { redirect } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import {
  getCohortMetrics,
  getStudentRisk,
  getTopicMastery,
  getExamQuality,
  getPublicationStats,
} from "@/lib/analytics/getAnalytics";
import { buildInsights } from "@/lib/insights/buildInsights";
import type { AnalyticsBundle } from "@/lib/insights/types";
import type { CohortMetrics, TopicMasteryResult, MasteryEntry, ScoreBucket } from "@/lib/analytics/types";
import { InsightsPanel } from "@/components/InsightsPanel";
import { Card, CardBody } from "@/components/ui/Card";
import { AnalyticsRiskPanel } from "./AnalyticsRiskPanel";
import { AnalyticsQualityPanel } from "./AnalyticsQualityPanel";

// ── Overview ──────────────────────────────────────────────────────────────────

function MetricCard({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 p-4">
      <p className="caption-text mb-1">{label}</p>
      <p className={`text-2xl font-bold tabular-nums ${color ?? "text-slate-800 dark:text-zinc-100"}`}>
        {value}
      </p>
    </div>
  );
}

function ScoreDistributionBar({ buckets, total }: { buckets: ScoreBucket[]; total: number }) {
  const maxCount = Math.max(...buckets.map((b) => b.count), 1);
  return (
    <div className="space-y-1.5">
      {buckets.map((b) => {
        const barWidth = (b.count / maxCount) * 100;
        const pct      = total > 0 ? Math.round((b.count / total) * 100) : 0;
        return (
          <div key={b.range} className="flex items-center gap-2 text-xs">
            <span className="w-14 text-right font-mono text-slate-500 dark:text-zinc-400 shrink-0">
              {b.range}
            </span>
            <div className="flex-1 h-5 bg-slate-100 dark:bg-zinc-700 rounded-sm overflow-hidden">
              <div
                className={`h-full rounded-sm ${
                  b.minPct < 60 ? "bg-red-400 dark:bg-red-500" :
                  b.minPct < 75 ? "bg-amber-400 dark:bg-amber-500" :
                  "bg-emerald-400 dark:bg-emerald-500"
                }`}
                style={{ width: `${barWidth}%` }}
              />
            </div>
            <span className="w-8 font-mono text-slate-500 dark:text-zinc-400 shrink-0 text-right">
              {b.count > 0 ? `${pct}%` : "—"}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function OverviewSection({ metrics }: { metrics: CohortMetrics }) {
  const passColor =
    metrics.passRate === null ? undefined :
    metrics.passRate >= 75   ? "text-emerald-600 dark:text-emerald-400" :
    metrics.passRate >= 60   ? "text-amber-600 dark:text-amber-400" :
    "text-red-600 dark:text-red-400";

  const avgColor =
    metrics.avgScore === null ? undefined :
    metrics.avgScore >= 75   ? "text-emerald-600 dark:text-emerald-400" :
    metrics.avgScore >= 60   ? "text-amber-600 dark:text-amber-400" :
    "text-red-600 dark:text-red-400";

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <MetricCard
          label="Pass Rate"
          value={metrics.passRate === null ? "—" : `${Math.round(metrics.passRate)}%`}
          color={passColor}
        />
        <MetricCard
          label="Avg Score"
          value={metrics.avgScore === null ? "—" : `${Math.round(metrics.avgScore)}%`}
          color={avgColor}
        />
        <MetricCard label="Submissions" value={String(metrics.totalSubmissions)} />
        <MetricCard label="Exams Published" value={String(metrics.totalExams)} />
      </div>

      {metrics.totalSubmissions > 0 && (
        <div className="rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-4 pt-3 pb-4">
          <p className="caption-text mb-3">Score Distribution</p>
          <ScoreDistributionBar buckets={metrics.scoreBuckets} total={metrics.totalSubmissions} />
        </div>
      )}
    </div>
  );
}

// ── Learning Gaps (server-rendered, no interactivity) ─────────────────────────

function MasteryDimension({
  label,
  entries,
  empty,
}: {
  label:   string;
  entries: MasteryEntry[] | null;
  empty:   string;
}) {
  return (
    <Card>
      <div className="px-4 pt-3 pb-1">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">
          {label}
        </p>
      </div>
      {!entries ? (
        <CardBody>
          <p className="text-sm text-slate-400 dark:text-zinc-500 py-2">{empty}</p>
        </CardBody>
      ) : (
        <div className="divide-y divide-slate-50 dark:divide-zinc-800 pb-2">
          {entries.map((e) => (
            <div key={e.label} className="flex items-center gap-2 px-4 py-2 text-sm">
              <span className="flex-1 text-slate-700 dark:text-zinc-200 truncate">
                {e.smallSample && (
                  <span className="text-slate-400 mr-1" title="Small sample size">~</span>
                )}
                {e.label}
              </span>
              <span
                className={`font-mono text-xs tabular-nums font-semibold ${
                  e.accuracy < 0.6  ? "text-red-600 dark:text-red-400" :
                  e.accuracy < 0.75 ? "text-amber-600 dark:text-amber-400" :
                  "text-green-600 dark:text-green-400"
                }`}
              >
                {Math.round(e.accuracy * 100)}%
              </span>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function LearningGapsSection({ mastery }: { mastery: TopicMasteryResult }) {
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <MasteryDimension
        label="Topics"
        entries={mastery.topicMastery}
        empty="No topic tags found. Add topics to questions to see this breakdown."
      />
      <MasteryDimension
        label="Difficulty Levels"
        entries={mastery.difficultyMastery}
        empty="No difficulty tags found. Tag questions with Easy / Medium / Hard."
      />
      <MasteryDimension
        label="Cognitive Levels"
        entries={mastery.cognitiveMastery}
        empty="No cognitive level tags found. Tag questions with Bloom's levels."
      />
    </div>
  );
}

// ── Trends callout ────────────────────────────────────────────────────────────

function TrendsCallout() {
  return (
    <div className="rounded-xl border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-4 py-4 flex items-center justify-between gap-4 flex-wrap">
      <div>
        <p className="text-sm font-semibold text-slate-800 dark:text-zinc-100">Year-over-Year Trends</p>
        <p className="caption-text mt-0.5">
          See how pass rates, scores, and topic mastery have shifted across academic years.
        </p>
      </div>
      <Link
        href="/faculty/trends"
        className="shrink-0 inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium bg-brand-600 text-white hover:bg-brand-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
      >
        View Trends
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
        </svg>
      </Link>
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default async function FacultyAnalyticsPage() {
  const user = await getCurrentUser();
  if (!user || !user.facultyId) redirect("/login");

  const facultyId = user.facultyId;
  const scope     = { type: "faculty" as const, facultyId };

  const [cohortMetrics, riskReport, mastery, qualityResults, publication, allStudents] =
    await Promise.all([
      getCohortMetrics(scope),
      getStudentRisk(scope),
      getTopicMastery(scope),
      getExamQuality(scope),
      getPublicationStats(scope),
      prisma.studentProfile.findMany({
        where:   { enrollments: { some: { class: { facultyId } } } },
        select:  { id: true, firstName: true, lastName: true, studentNumber: true },
        orderBy: { lastName: "asc" },
      }),
    ]);

  const bundle: AnalyticsBundle = {
    risk:        riskReport,
    mastery,
    quality:     qualityResults,
    publication,
  };
  const insights = buildInsights({ scope, bundle });

  return (
    <div className="space-y-8">
      <h1 className="page-title">Analytics</h1>

      <section className="space-y-2">
        <h2 className="card-title">Overview</h2>
        <OverviewSection metrics={cohortMetrics} />
      </section>

      <InsightsPanel insights={insights} scope={scope} showEmptyState />

      <section className="space-y-3">
        <div>
          <h2 className="card-title">Student Risk Signals</h2>
          <p className="caption-text mt-0.5">
            Rule-based signals — not predictions. Flags students with failing attempts, declining
            scores, or no recent activity.
          </p>
        </div>
        <AnalyticsRiskPanel riskReport={riskReport} allStudents={allStudents} />
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="card-title">Learning Gaps</h2>
          <p className="caption-text mt-0.5">
            Accuracy by topic, difficulty, and cognitive level — lowest first.
          </p>
        </div>
        <LearningGapsSection mastery={mastery} />
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="card-title">Item Quality</h2>
          <p className="caption-text mt-0.5">
            Questions outside the healthy difficulty range (20%–90% correct) are flagged for review.
          </p>
        </div>
        <AnalyticsQualityPanel qualityResults={qualityResults} />
      </section>

      <TrendsCallout />
    </div>
  );
}
