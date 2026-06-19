import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { DashboardHeader } from "@/components/DashboardHeader";
import { StatCard } from "@/components/ui/StatCard";
import { AnimatedBar } from "@/components/AnimatedBar";
import { EmptyState } from "@/components/EmptyState";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";
import Link from "next/link";
import { getStudentRisk, getTopicMastery, getExamQuality, getPublicationStats, getFacultyTrends } from "@/lib/analytics/getAnalytics";
import { buildInsights } from "@/lib/insights/buildInsights";
import type { AnalyticsBundle } from "@/lib/insights/types";
import { InsightsPanel } from "@/components/InsightsPanel";
import { TrendSnapshot } from "@/components/TrendSnapshot";

function relativeTime(date: Date): string {
  const diff = Date.now() - date.getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function topicVariant(pct: number): "danger" | "warning" | "success" {
  if (pct < 60) return "danger";
  if (pct < 75) return "warning";
  return "success";
}

export default async function FacultyDashboard() {
  const user = await getCurrentUser();
  if (!user || !user.facultyId) redirect("/login");

  const facultyId = user.facultyId;

  const [
    classCount,
    examCount,
    pendingCount,
    submittedAttempts,
    needsAttentionExams,
    rawAnswers,
    recentSubmissions,
    riskReport,
    mastery,
    qualityResults,
    publication,
    resultsAwaitingPublication,
    recentExamPerformance,
    facultyTrends,
  ] = await Promise.all([
    prisma.class.count({ where: { facultyId } }),
    prisma.exam.count({ where: { class: { facultyId } } }),
    prisma.examAttempt.count({
      where: { status: "IN_PROGRESS", exam: { class: { facultyId } } },
    }),
    // Avg score + pass rate source data
    prisma.examAttempt.findMany({
      where: { status: "SUBMITTED", exam: { class: { facultyId } } },
      select: { percent: true, passed: true },
    }),
    // Needs attention: drafts OR exams with 0 questions (across all statuses)
    prisma.exam.findMany({
      where: {
        class: { facultyId },
        OR: [{ status: "DRAFT" }, { questions: { none: {} } }],
      },
      select: {
        id: true,
        title: true,
        status: true,
        class: { select: { code: true } },
        _count: { select: { questions: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    // Topic weakness: AttemptAnswers for submitted attempts, scoped to this faculty.
    // NOTE: question.correctChoice is NOT selected — only isCorrect is used.
    prisma.attemptAnswer.findMany({
      where: {
        attempt: {
          status: "SUBMITTED",
          exam: { class: { facultyId } },
        },
        question: { topic: { not: null } },
      },
      select: {
        isCorrect: true,
        question: { select: { topic: true } },
      },
    }),
    // Recent submissions
    prisma.examAttempt.findMany({
      where: { status: "SUBMITTED", exam: { class: { facultyId } }, enteredAt: { not: null } },
      orderBy: { enteredAt: "desc" },
      take: 5,
      select: {
        id: true,
        percent: true,
        passed: true,
        enteredAt: true,
        student: { select: { firstName: true, lastName: true } },
        exam: {
          select: {
            title: true,
            class: { select: { code: true } },
          },
        },
      },
    }),
    // Analytics for InsightsPanel
    getStudentRisk({ type: "faculty", facultyId }),
    getTopicMastery({ type: "faculty", facultyId }),
    getExamQuality({ type: "faculty", facultyId }),
    getPublicationStats({ type: "faculty", facultyId }),
    prisma.exam.findMany({
      where: {
        class: { facultyId },
        resultsPublished: false,
        status: { in: ["PUBLISHED", "CLOSED"] as const },
        attempts: { some: { status: "SUBMITTED" } },
      },
      orderBy: { createdAt: "desc" },
      take: 5,
      select: {
        id: true,
        title: true,
        class: { select: { code: true } },
        _count: { select: { attempts: { where: { status: "SUBMITTED" } } } },
      },
    }),
    prisma.exam.findMany({
      where: {
        class: { facultyId },
        status: { in: ["PUBLISHED", "CLOSED"] as const },
        attempts: { some: { status: "SUBMITTED" } },
      },
      orderBy: { createdAt: "desc" },
      take: 5,
      select: {
        id: true,
        title: true,
        class: { select: { code: true } },
        attempts: {
          where: { status: "SUBMITTED" },
          select: { percent: true, passed: true },
        },
      },
    }),
    getFacultyTrends(facultyId),
  ]);

  // Avg score and pass rate
  const scoredAttempts = submittedAttempts.filter((a) => a.percent != null);
  const avgPercent =
    scoredAttempts.length > 0
      ? scoredAttempts.reduce((s, a) => s + a.percent!, 0) / scoredAttempts.length
      : null;
  const gradedAttempts = submittedAttempts.filter((a) => a.passed !== null);
  const passRate =
    gradedAttempts.length > 0
      ? (gradedAttempts.filter((a) => a.passed === true).length / gradedAttempts.length) * 100
      : null;

  // Cross-exam topic weakness aggregation (rule-based, no AI)
  // Only uses AttemptAnswer.isCorrect — correctChoice is never fetched
  const topicMap = new Map<string, { correct: number; total: number }>();
  for (const ans of rawAnswers) {
    const topic = ans.question.topic;
    if (!topic) continue;
    const entry = topicMap.get(topic) ?? { correct: 0, total: 0 };
    entry.total += 1;
    if (ans.isCorrect) entry.correct += 1;
    topicMap.set(topic, entry);
  }
  const topicWeakness = Array.from(topicMap.entries())
    .map(([topic, { correct, total }]) => ({
      topic,
      percent: total > 0 ? (correct / total) * 100 : 0,
    }))
    .sort((a, b) => a.percent - b.percent)
    .slice(0, 5);

  // Build InsightsPanel data
  const facultyScope = { type: "faculty" as const, facultyId: user.facultyId };
  const bundle: AnalyticsBundle = {
    risk:        riskReport,
    mastery,
    quality:     qualityResults,
    publication,
  };
  const insights = buildInsights({ scope: facultyScope, bundle });

  const firstName = user.firstName ?? user.email.split("@")[0];
  const now = new Date();
  const dateLabel = now.toLocaleDateString("en-PH", {
    weekday: "long", month: "long", day: "numeric",
  });

  return (
    <div className="space-y-6">

      {/* Header */}
      <DashboardHeader
        firstName={firstName}
        subLine={`${dateLabel} · ${classCount} active class${classCount !== 1 ? "es" : ""}`}
      />

      {/* Row 1: 5 stat cards — staggered entrance */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {/* HERO: Pass Rate */}
        <div className="col-span-2 sm:col-span-1 animate-fade-up" style={{ animationDelay: "80ms" }}>
          <StatCard
            hero
            href="/faculty/classes"
            icon={
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8}
                  d="M9 12l2 2 4-4M7.835 4.697a3.42 3.42 0 001.946-.806 3.42 3.42 0 014.438 0 3.42 3.42 0 001.946.806 3.42 3.42 0 013.138 3.138 3.42 3.42 0 00.806 1.946 3.42 3.42 0 010 4.438 3.42 3.42 0 00-.806 1.946 3.42 3.42 0 01-3.138 3.138 3.42 3.42 0 00-1.946.806 3.42 3.42 0 01-4.438 0 3.42 3.42 0 00-1.946-.806 3.42 3.42 0 01-3.138-3.138 3.42 3.42 0 00-.806-1.946 3.42 3.42 0 010-4.438 3.42 3.42 0 00.806-1.946 3.42 3.42 0 013.138-3.138z" />
              </svg>
            }
            metric={passRate != null ? `${Math.round(passRate)}%` : "—"}
            label="Pass Rate"
            context={
              passRate != null
                ? `${gradedAttempts.filter((a) => a.passed === true).length} of ${gradedAttempts.length} students`
                : "No graded attempts yet"
            }
          />
        </div>

        {/* Classes */}
        <div className="animate-fade-up" style={{ animationDelay: "120ms" }}>
          <StatCard
            href="/faculty/classes"
            icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" /></svg>}
            metric={classCount.toString()}
            label="Classes"
            context="Active this semester"
            iconColor="navy"
          />
        </div>

        {/* Exams */}
        <div className="animate-fade-up" style={{ animationDelay: "160ms" }}>
          <StatCard
            href="/faculty/classes"
            icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>}
            metric={examCount.toString()}
            label="Exams"
            context="Across all classes"
            iconColor="brand"
          />
        </div>

        {/* In Progress */}
        <div className="animate-fade-up" style={{ animationDelay: "200ms" }}>
          <StatCard
            icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" strokeWidth="1.8" /><polyline points="12 6 12 12 16 14" strokeWidth="1.8" strokeLinecap="round" /></svg>}
            metric={pendingCount.toString()}
            label="In Progress"
            context={pendingCount > 0 ? "Students currently taking" : "No active attempts"}
            iconColor={pendingCount > 0 ? "warning" : "neutral"}
          />
        </div>

        {/* Avg Score */}
        <div className="animate-fade-up" style={{ animationDelay: "240ms" }}>
          <StatCard
            icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>}
            metric={avgPercent != null ? `${Math.round(avgPercent)}%` : "—"}
            label="Avg Score"
            context={scoredAttempts.length > 0 ? `From ${scoredAttempts.length} submission${scoredAttempts.length !== 1 ? "s" : ""}` : "No submissions yet"}
            iconColor={avgPercent != null && avgPercent >= 75 ? "success" : avgPercent != null ? "brand" : "neutral"}
          />
        </div>
      </div>

      {/* Quick Actions */}
      <div className="animate-fade-up" style={{ animationDelay: "280ms" }}>
        <div className="flex flex-wrap gap-3">
          <Link
            href="/faculty/classes"
            className="inline-flex items-center gap-2 rounded-lg border border-brand-200 bg-brand-50 px-4 py-2 text-sm font-medium text-brand-700 hover:bg-brand-100 transition-colors dark:border-brand-800 dark:bg-brand-950 dark:text-brand-300 dark:hover:bg-brand-900"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 4v16m8-8H4" />
            </svg>
            Create Exam
          </Link>
          <Link
            href="/faculty/classes"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
            </svg>
            View Classes
          </Link>
          {publication.unpublished > 0 && (
            <Link
              href="/faculty/classes"
              className="inline-flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm font-medium text-amber-700 hover:bg-amber-100 transition-colors dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300 dark:hover:bg-amber-900"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
              </svg>
              Publish Results ({publication.unpublished} pending)
            </Link>
          )}
        </div>
      </div>

      {/* Row 2: Needs Attention + Topic Weakness */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

        {/* Needs Attention */}
        <div className="animate-fade-up" style={{ animationDelay: "160ms" }}>
          <Card className="border-l-4 border-l-amber-400">
            <CardHeader>
              <h2 className="card-title">Needs Attention</h2>
              {needsAttentionExams.length > 0 && (
                <Badge variant="warning">{needsAttentionExams.length}</Badge>
              )}
            </CardHeader>
            <CardBody>
              {needsAttentionExams.length === 0 ? (
                <EmptyState
                  icon={<svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>}
                  title="All exams ready"
                  message="All exams are published and have questions."
                />
              ) : (
                <div className="space-y-1">
                  {needsAttentionExams.map((ex) => (
                    <Link
                      key={ex.id}
                      href={`/faculty/exams/${ex.id}`}
                      className="flex items-center justify-between text-sm px-2 py-2 rounded-lg hover:bg-amber-50/40 transition-colors group"
                    >
                      <div className="min-w-0">
                        <p className="font-medium truncate text-slate-800 group-hover:text-brand-700">{ex.title}</p>
                        <p className="mono-label text-slate-400">{ex.class.code}</p>
                      </div>
                      <div className="shrink-0 ml-3 flex gap-1">
                        {ex._count.questions === 0 && <Badge variant="danger">0 questions</Badge>}
                        {ex.status === "DRAFT" && ex._count.questions > 0 && <Badge variant="draft" dot>Draft</Badge>}
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </CardBody>
          </Card>
        </div>

        {/* Topic Weakness */}
        <div className="animate-fade-up" style={{ animationDelay: "200ms" }}>
          <Card>
            <CardHeader>
              <h2 className="card-title">Topic Weakness</h2>
              <span className="caption-text">Weakest first</span>
            </CardHeader>
            <CardBody>
              {topicWeakness.length === 0 ? (
                <EmptyState
                  icon={<svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2" strokeWidth="1.5" /><path strokeLinecap="round" strokeWidth="1.5" d="M3 9h18M9 21V9" /></svg>}
                  title="No topic data yet"
                  message="Add topics to your questions to see weakness breakdown."
                />
              ) : (
                <div className="space-y-3">
                  {topicWeakness.map(({ topic, percent }, i) => (
                    <div key={topic}>
                      <div className="flex items-center justify-between text-sm mb-1">
                        <span className="text-slate-700 font-medium truncate mr-2">{topic}</span>
                        <Badge variant={topicVariant(percent)}>{Math.round(percent)}%</Badge>
                      </div>
                      <AnimatedBar
                        percent={percent}
                        colorClass={percent < 60 ? "bg-red-400" : percent < 75 ? "bg-amber-400" : "bg-emerald-500"}
                        delay={300 + i * 80}
                      />
                    </div>
                  ))}
                </div>
              )}
            </CardBody>
          </Card>
        </div>
      </div>

      {/* At-Risk Students */}
      {(riskReport.highRisk.length > 0 || riskReport.atRisk.length > 0 || riskReport.declining.length > 0) && (
        <div className="animate-fade-up" style={{ animationDelay: "240ms" }}>
          <Card>
            <CardHeader>
              <h2 className="card-title">At-Risk Students</h2>
              <Badge variant="danger">
                {riskReport.highRisk.length + riskReport.atRisk.length + riskReport.declining.length}
              </Badge>
            </CardHeader>
            <CardBody>
              <div className="space-y-1">
                {riskReport.highRisk.slice(0, 5).map((entry) => (
                  <div key={entry.studentId} className="flex items-center justify-between py-1.5 px-1">
                    <span className="text-sm text-slate-700 dark:text-zinc-200">{entry.studentName}</span>
                    <Badge variant="danger">High Risk</Badge>
                  </div>
                ))}
                {riskReport.atRisk.slice(0, Math.max(0, 5 - riskReport.highRisk.length)).map((entry) => (
                  <div key={entry.studentId} className="flex items-center justify-between py-1.5 px-1">
                    <span className="text-sm text-slate-700 dark:text-zinc-200">{entry.studentName}</span>
                    <Badge variant="warning">At Risk</Badge>
                  </div>
                ))}
                {riskReport.declining.slice(0, Math.max(0, 5 - riskReport.highRisk.length - riskReport.atRisk.length)).map((entry) => (
                  <div key={entry.studentId} className="flex items-center justify-between py-1.5 px-1">
                    <span className="text-sm text-slate-700 dark:text-zinc-200">{entry.studentName}</span>
                    <Badge variant="warning">Declining</Badge>
                  </div>
                ))}
              </div>
              <div className="mt-3 pt-3 border-t border-slate-100 dark:border-zinc-800 flex items-center justify-between">
                <span className="text-xs text-slate-500 dark:text-zinc-400">
                  {riskReport.highRisk.length} high risk · {riskReport.atRisk.length} at risk · {riskReport.declining.length} declining
                </span>
                <Link href="/faculty/analytics" className="text-sm text-brand-600 hover:text-brand-700 dark:text-brand-400">
                  View Analytics →
                </Link>
              </div>
            </CardBody>
          </Card>
        </div>
      )}

      {/* Results Awaiting Publication */}
      {resultsAwaitingPublication.length > 0 && (
        <div className="animate-fade-up" style={{ animationDelay: "280ms" }}>
          <Card className="border-l-4 border-l-brand-400">
            <CardHeader>
              <h2 className="card-title">Results Awaiting Publication</h2>
              <Badge variant="info">{resultsAwaitingPublication.length}</Badge>
            </CardHeader>
            <CardBody className="p-0">
              <div className="divide-y divide-slate-50 dark:divide-zinc-800">
                {resultsAwaitingPublication.map((exam) => (
                  <Link
                    key={exam.id}
                    href={`/faculty/exams/${exam.id}/results`}
                    className="flex items-center justify-between px-4 py-3 hover:bg-slate-50 dark:hover:bg-zinc-700/30 transition-colors group"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-800 dark:text-zinc-100 truncate group-hover:text-brand-700">
                        {exam.title}
                      </p>
                      <p className="mono-label text-slate-400">{exam.class.code}</p>
                    </div>
                    <span className="shrink-0 ml-4 text-xs text-slate-500 dark:text-zinc-400 tabular-nums">
                      {exam._count.attempts} submission{exam._count.attempts !== 1 ? "s" : ""}
                    </span>
                  </Link>
                ))}
              </div>
            </CardBody>
          </Card>
        </div>
      )}

      {/* Recent Exam Performance */}
      <div className="animate-fade-up" style={{ animationDelay: "320ms" }}>
        <Card>
          <CardHeader>
            <h2 className="card-title">Recent Exam Performance</h2>
            <span className="caption-text">Last {recentExamPerformance.length} exams</span>
          </CardHeader>
          <CardBody className="p-0">
            {recentExamPerformance.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  icon={<svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2" /></svg>}
                  title="No exam data yet"
                  message="Published exams with submissions will appear here."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <THead>
                    <TR>
                      <TH>Exam</TH>
                      <TH>Pass Rate</TH>
                      <TH>Avg Score</TH>
                      <TH>Submissions</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {recentExamPerformance.map((exam) => {
                      const graded = exam.attempts.filter((a) => a.passed !== null);
                      const examPassRate = graded.length > 0
                        ? Math.round((graded.filter((a) => a.passed === true).length / graded.length) * 100)
                        : null;
                      const scored = exam.attempts.filter((a) => a.percent != null);
                      const examAvgScore = scored.length > 0
                        ? Math.round(scored.reduce((s, a) => s + a.percent!, 0) / scored.length)
                        : null;
                      return (
                        <TR key={exam.id}>
                          <TD>
                            <Link href={`/faculty/exams/${exam.id}/results`} className="hover:text-brand-700 transition-colors">
                              <p className="font-medium text-slate-800 dark:text-zinc-100">{exam.title}</p>
                              <p className="mono-label text-slate-400">{exam.class.code}</p>
                            </Link>
                          </TD>
                          <TD>
                            <span className={`font-semibold tabular-nums ${examPassRate != null && examPassRate >= 75 ? "text-emerald-600" : examPassRate != null ? "text-red-500" : "text-slate-400"}`}>
                              {examPassRate != null ? `${examPassRate}%` : "—"}
                            </span>
                          </TD>
                          <TD>
                            <span className="font-semibold tabular-nums text-slate-700 dark:text-zinc-200">
                              {examAvgScore != null ? `${examAvgScore}%` : "—"}
                            </span>
                          </TD>
                          <TD>
                            <span className="tabular-nums text-slate-500 dark:text-zinc-400">
                              {exam.attempts.length}
                            </span>
                          </TD>
                        </TR>
                      );
                    })}
                  </TBody>
                </Table>
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      {/* Trend Snapshot */}
      <div className="animate-fade-up" style={{ animationDelay: "360ms" }}>
        <TrendSnapshot trends={facultyTrends} viewHref="/faculty/analytics" />
      </div>

      {/* Insights — after KPIs + operational cards, before activity feed */}
      <InsightsPanel insights={insights} scope={facultyScope} />

      {/* Row 3: Recent Submissions */}
      <div className="animate-fade-up" style={{ animationDelay: "240ms" }}>
        <Card>
          <CardHeader>
            <h2 className="card-title">Recent Submissions</h2>
            <span className="caption-text">{recentSubmissions.length} recent</span>
          </CardHeader>
          <CardBody className="p-0">
            {recentSubmissions.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  icon={<svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>}
                  title="No submissions yet"
                  message="Submissions will appear here once students complete exams."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <THead>
                    <TR>
                      <TH>Student</TH>
                      <TH>Exam</TH>
                      <TH>Score</TH>
                      <TH>Result</TH>
                      <TH>When</TH>
                    </TR>
                  </THead>
                  <TBody>
                    {recentSubmissions.map((a) => (
                      <TR key={a.id}>
                        <TD>
                          <Link href={`/faculty/attempts/${a.id}`} className="font-medium text-slate-900 hover:text-brand-700 transition-colors">
                            {a.student.lastName}, {a.student.firstName}
                          </Link>
                        </TD>
                        <TD>
                          <span className="text-slate-600">{a.exam.class.code}</span>
                          <span className="text-slate-400 mx-1">·</span>
                          <span className="text-slate-600">{a.exam.title}</span>
                        </TD>
                        <TD>
                          <span className={`font-semibold tabular-nums ${a.percent != null && a.percent >= 75 ? "text-emerald-600" : a.percent != null ? "text-red-500" : "text-slate-400"}`}>
                            {a.percent != null ? `${Math.round(a.percent)}%` : "—"}
                          </span>
                        </TD>
                        <TD>
                          <Badge variant={a.passed === true ? "success" : a.passed === false ? "danger" : "default"} dot>
                            {a.passed === true ? "Passed" : a.passed === false ? "Failed" : "—"}
                          </Badge>
                        </TD>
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
