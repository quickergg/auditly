import { redirect } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";
import { DashboardHeader } from "@/components/DashboardHeader";
import { StatCard } from "@/components/ui/StatCard";
import { EmptyState } from "@/components/EmptyState";
import { YearSwitcher } from "./YearSwitcher";
import { getStudentRisk, getTopicMastery, getExamQuality, getInstitutionTrends, getPublicationStats } from "@/lib/analytics/getAnalytics";
import { buildInsights } from "@/lib/insights/buildInsights";
import { buildPredictions } from "@/lib/predictions/buildPredictions";
import type { AnalyticsBundle } from "@/lib/insights/types";
import type { InstitutionTrendsResult } from "@/lib/analytics/types";
import { InsightsPanel } from "@/components/InsightsPanel";
import { PredictionsPanel } from "@/components/PredictionsPanel";

// ── Helpers ───────────────────────────────────────────────────

function relativeTime(date: Date): string {
  const diff = Date.now() - date.getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

// ── TrendSnapshot ────────────────────────────────────────────

function TrendSnapshot({ trends }: { trends: InstitutionTrendsResult }) {
  const activePoints = trends.dataPoints
    .filter((p) => p.activeExamCount > 0)
    .sort((a, b) => new Date(a.startsOn).getTime() - new Date(b.startsOn).getTime())
    .slice(-3);

  if (activePoints.length < 2) {
    return (
      <Card>
        <CardHeader><h2 className="card-title">Academic Trend</h2></CardHeader>
        <CardBody>
          <p className="text-sm text-slate-500 dark:text-zinc-400">
            Not enough historical data to show trend direction yet.
          </p>
          <p className="text-xs text-slate-400 dark:text-zinc-500 mt-1">
            Requires at least 2 academic years with activity.
          </p>
        </CardBody>
      </Card>
    );
  }

  const first = activePoints[0];
  const last  = activePoints[activePoints.length - 1];
  // passRate is always a number (not null) when activeExamCount > 0 — guaranteed by buildInstitutionTrends
  const direction =
    last.passRate! > first.passRate! ? "↗ Improving"
    : last.passRate! < first.passRate! ? "↘ Declining"
    : "→ Stable";

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <h2 className="card-title">Academic Trend</h2>
          <span className="text-sm font-medium text-slate-600 dark:text-zinc-400">{direction}</span>
        </div>
      </CardHeader>
      <CardBody>
        <div className="space-y-2">
          {activePoints.map((p, i) => (
            <div key={p.yearLabel} className="flex items-center justify-between">
              <span className="text-sm text-slate-600 dark:text-zinc-400">{p.yearLabel}</span>
              <span className={`text-sm font-semibold tabular-nums ${
                i === activePoints.length - 1
                  ? "text-slate-900 dark:text-zinc-100"
                  : "text-slate-500 dark:text-zinc-400"
              }`}>
                {p.passRate !== null ? `${Math.round(p.passRate)}%` : "—"}
              </span>
            </div>
          ))}
        </div>
        <div className="mt-3 pt-3 border-t border-slate-100 dark:border-zinc-800">
          <Link
            href="/admin/trends"
            className="text-sm text-brand-600 hover:text-brand-700 dark:text-brand-400"
          >
            View Trends →
          </Link>
        </div>
      </CardBody>
    </Card>
  );
}

// ── Page ─────────────────────────────────────────────────────

export default async function AdminDashboard({
  searchParams,
}: {
  searchParams: { ay?: string };
}) {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") redirect("/login");

  // Fetch all academic years upfront to resolve the default filter
  const academicYears = await prisma.academicYear.findMany({
    select: { label: true, isActive: true },
    orderBy: { startsOn: "desc" },
  });
  const activeYear = academicYears.find((y) => y.isActive) ?? null;

  // "all" or a specific year label — defaults to the active year
  const ay = searchParams.ay ?? (activeYear?.label ?? "all");
  const isFiltered = ay !== "all";

  // Reusable Prisma where-clause fragments keyed by relation depth
  const clyw = isFiltered ? { academicYear: { label: ay } } : {};                        // class level
  const exyw = isFiltered ? { class: { academicYear: { label: ay } } } : {};             // exam level
  const atyw = isFiltered ? { exam: { class: { academicYear: { label: ay } } } } : {};   // attempt level

  const [
    facultyCount,
    studentCount,
    classCount,
    activeExamCount,
    submittedCount,
    publishedPassingTotal,
    publishedPassingPassed,
    recentSubmissions,
    riskReport,
    mastery,
    qualityResults,
    trends,
    publication,
  ] = await Promise.all([
    prisma.facultyProfile.count({
      where: isFiltered ? { classes: { some: clyw } } : {},
    }),
    prisma.studentProfile.count({
      where: isFiltered ? { enrollments: { some: { class: clyw } } } : {},
    }),
    prisma.class.count({ where: clyw }),
    prisma.exam.count({
      where: { status: { in: ["PUBLISHED", "CLOSED"] as const }, ...exyw },
    }),
    prisma.examAttempt.count({ where: { status: "SUBMITTED", ...atyw } }),
    prisma.examAttempt.count({
      where: { status: "SUBMITTED", percent: { not: null }, ...atyw },
    }),
    prisma.examAttempt.count({
      where: { status: "SUBMITTED", percent: { not: null }, passed: true, ...atyw },
    }),
    prisma.examAttempt.findMany({
      where: { status: "SUBMITTED", ...atyw },
      orderBy: { enteredAt: "desc" },
      take: 3,
      select: {
        id: true,
        percent: true,
        enteredAt: true,
        student: { select: { firstName: true, lastName: true } },
        exam: { select: { title: true, class: { select: { code: true } } } },
      },
    }),
    getStudentRisk({ type: "institution" }),
    getTopicMastery({ type: "institution" }),
    getExamQuality({ type: "institution" }),
    getInstitutionTrends(),
    getPublicationStats({ type: "institution" }),
  ]);

  // ── Derived values ───────────────────────────────────────────

  const publishedPassingRate =
    publishedPassingTotal === 0
      ? null
      : Math.round((publishedPassingPassed / publishedPassingTotal) * 100);

  const firstName = user.firstName ?? user.email.split("@")[0];
  const now = new Date();
  const dateLabel = now.toLocaleDateString("en-PH", { weekday: "long", month: "long", day: "numeric" });
  const subLine = isFiltered
    ? `${dateLabel} · Viewing ${ay}`
    : `${dateLabel}${activeYear ? ` · ${activeYear.label} Active` : ""}`;

  const bundle: AnalyticsBundle = {
    risk:        riskReport,
    mastery,
    quality:     qualityResults,
    trends,
    publication,
  };
  const insights    = buildInsights({ scope: { type: "institution" }, bundle });
  const predictions = buildPredictions(trends);

  // ── JSX ─────────────────────────────────────────────────────

  return (
    <div className="space-y-6">

      {/* Header + Year Switcher */}
      <div className="flex items-start justify-between gap-4">
        <DashboardHeader firstName={firstName} subLine={subLine} />
        <div className="pt-1 shrink-0">
          <YearSwitcher years={academicYears} selected={ay} />
        </div>
      </div>

      {/* KPI cards — 1 col mobile / 2 col tablet / 4 col desktop */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">

        <div className="animate-fade-up" style={{ animationDelay: "80ms" }}>
          <StatCard
            hero
            href="/admin/users"
            icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" /><circle cx="9" cy="7" r="4" strokeWidth="1.8" /><path strokeLinecap="round" strokeWidth="1.8" d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" /></svg>}
            metric={studentCount.toString()}
            label="Total Students"
            context={`${facultyCount} faculty · ${classCount} classes`}
            className="bg-gradient-to-br from-navy-600 to-navy-800 dark:from-zinc-700 dark:to-zinc-900"
          />
        </div>

        <div className="animate-fade-up" style={{ animationDelay: "120ms" }}>
          <StatCard
            href="/admin/users"
            icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" /></svg>}
            metric={facultyCount.toString()}
            label="Faculty"
            context="Active instructors"
            iconColor="brand"
          />
        </div>

        <div className="animate-fade-up" style={{ animationDelay: "160ms" }}>
          <StatCard
            icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" /></svg>}
            metric={classCount.toString()}
            label="Classes"
            context="Across all faculty"
            iconColor="navy"
          />
        </div>

        <div className="animate-fade-up" style={{ animationDelay: "200ms" }}>
          <StatCard
            icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>}
            metric={activeExamCount.toString()}
            label="Active Exams"
            context="Published + closed"
            iconColor="neutral"
          />
        </div>

        <div className="animate-fade-up" style={{ animationDelay: "240ms" }}>
          <StatCard
            icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>}
            metric={submittedCount.toString()}
            label="Submitted"
            context="Total attempt submissions"
            iconColor="success"
          />
        </div>

        <div className="animate-fade-up" style={{ animationDelay: "280ms" }}>
          <StatCard
            icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>}
            metric={publishedPassingRate != null ? `${publishedPassingRate}%` : "—"}
            label="Passing Rate"
            context="Of all submitted attempts"
            iconColor="success"
          />
        </div>

      </div>

      {/* Intelligence Feed */}
      <div className="animate-fade-up" style={{ animationDelay: "360ms" }}>
        <InsightsPanel
          insights={insights.slice(0, 5)}
          scope={{ type: "institution" }}
          showEmptyState={true}
        />
        <div className="mt-2 text-right">
          <Link
            href="/admin/intelligence"
            className="text-sm text-brand-600 hover:text-brand-700 dark:text-brand-400"
          >
            View Intelligence →
          </Link>
        </div>
      </div>

      {/* Trend Snapshot */}
      <div className="animate-fade-up" style={{ animationDelay: "400ms" }}>
        <TrendSnapshot trends={trends} />
      </div>

      {/* Prediction Snapshot */}
      <div className="animate-fade-up" style={{ animationDelay: "440ms" }}>
        <PredictionsPanel predictions={predictions} />
      </div>

      {/* Recent Submissions */}
      <div className="animate-fade-up" style={{ animationDelay: "480ms" }}>
        <Card>
          <CardHeader><h2 className="card-title">Recent Submissions</h2></CardHeader>
          <CardBody className="p-0">
            {recentSubmissions.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  icon={<svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2" /></svg>}
                  title="No submissions yet"
                  message="Submissions will appear here once students complete exams."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <THead><TR><TH>Student</TH><TH>Exam</TH><TH>Score</TH><TH>When</TH></TR></THead>
                  <TBody>
                    {recentSubmissions.map((a) => (
                      <TR key={a.id}>
                        <TD><span className="font-medium">{a.student.lastName}, {a.student.firstName}</span></TD>
                        <TD><span className="text-slate-500 dark:text-zinc-400">{a.exam.class.code} · {a.exam.title}</span></TD>
                        <TD><span className="font-semibold tabular-nums text-slate-800 dark:text-zinc-100">{a.percent != null ? `${Math.round(a.percent)}%` : "—"}</span></TD>
                        <TD><span className="caption-text">{a.enteredAt ? relativeTime(a.enteredAt) : "—"}</span></TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              </div>
            )}
          </CardBody>
        </Card>
      </div>

    </div>
  );
}
