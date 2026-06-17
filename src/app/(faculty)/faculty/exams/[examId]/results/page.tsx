import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";
import { ClickableRow } from "./ClickableRow";
import { StatCard } from "@/components/ui/StatCard";
import { AnimatedBar } from "@/components/AnimatedBar";
import { PublishResultsButton } from "@/components/PublishResultsButton";
import { buildInsightBadge } from "@/lib/assessment-list";
import type { InsightBadge } from "@/lib/assessment-list";
import { getExamQuality, getTopicMastery, getStudentRisk, getPublicationStats } from "@/lib/analytics/getAnalytics";
import { buildInsights } from "@/lib/insights/buildInsights";
import type { AnalyticsBundle } from "@/lib/insights/types";
import { InsightsPanel } from "@/components/InsightsPanel";
import { ExamQualityPanel } from "./ExamQualityPanel";
import { TopicMasteryPanel } from "./TopicMasteryPanel";

const BUCKETS = [
  { label: "0–49%",   min: 0,  max: 49  },
  { label: "50–74%",  min: 50, max: 74  },
  { label: "75–84%",  min: 75, max: 84  },
  { label: "85–100%", min: 85, max: 100 },
];

const DIFFICULTY_ORDER = ["Easy", "Medium", "Hard"] as const;
const COGNITIVE_ORDER = ["Remember", "Understand", "Apply", "Analyze", "Evaluate", "Create"] as const;

const INSIGHT_BADGE_VARIANT: Record<InsightBadge, "success" | "info" | "warning" | "danger"> = {
  Strong: "success",
  Satisfactory: "info",
  "At Risk": "warning",
  "Needs Review": "danger",
};

type DimStat = { level: string; correct: number; total: number; rate: number };
type DimResult = { stats: DimStat[]; taggedQuestions: number; totalQuestions: number };

type AnswerWithQuestion = {
  isCorrect: boolean;
  questionId: string;
  question: { aiDifficulty: string | null; aiCognitiveLevel: string | null } | null;
};

function buildDimStats(
  answers: AnswerWithQuestion[],
  getLevel: (q: AnswerWithQuestion["question"]) => string | null | undefined,
  order: readonly string[]
): DimResult {
  const uniqueQIds = new Set(answers.map((a) => a.questionId));
  const totalQuestions = uniqueQIds.size;

  const taggedIds = new Set(
    answers.filter((a) => getLevel(a.question)).map((a) => a.questionId)
  );
  const taggedQuestions = taggedIds.size;

  const map = new Map<string, { correct: number; total: number }>();
  for (const a of answers) {
    const level = getLevel(a.question);
    if (!level) continue;
    const cur = map.get(level) ?? { correct: 0, total: 0 };
    cur.total += 1;
    if (a.isCorrect) cur.correct += 1;
    map.set(level, cur);
  }

  const stats: DimStat[] = order
    .filter((l) => map.has(l))
    .map((level) => {
      const { correct, total } = map.get(level)!;
      return { level, correct, total, rate: total > 0 ? (correct / total) * 100 : 0 };
    });

  return { stats, taggedQuestions, totalQuestions };
}

export default async function ResultsPage({ params }: { params: { examId: string } }) {
  const user = (await getCurrentUser())!;
  const exam = await prisma.exam.findUnique({
    where: { id: params.examId },
    include: {
      class: {
        include: { enrollments: { include: { student: true } } },
      },
      attempts: {
        include: {
          student: true,
          answers: { include: { question: true } },
        },
        orderBy: [{ percent: "desc" }],
      },
      publishedBy: { select: { firstName: true, lastName: true } },
    },
  });
  if (!exam) notFound();
  if (exam.class.facultyId !== user.facultyId) redirect("/faculty");

  const [examQualityResults, topicMastery, riskReport, publication] = await Promise.all([
    getExamQuality({ type: "exam", examId: params.examId }),
    getTopicMastery({ type: "exam", examId: params.examId }),
    getStudentRisk({ type: "exam", examId: params.examId }),
    getPublicationStats({ type: "exam", examId: params.examId }),
  ]);
  const examQuality = examQualityResults[0] ?? null;

  const examScope = { type: "exam" as const, examId: params.examId };
  const bundle: AnalyticsBundle = {
    risk:        riskReport,
    mastery:     topicMastery,
    quality:     examQualityResults,
    publication,
  };
  const insights = buildInsights({ scope: examScope, bundle });

  const allEncoded = exam.attempts.filter((a) => a.status === "SUBMITTED");
  // resultsPublished is a global flag — either ALL are released or ALL are pending
  const released = exam.resultsPublished ? allEncoded : [];
  const encodedPending = exam.resultsPublished ? [] : allEncoded;

  const passed = allEncoded.filter((a) => a.passed).length;
  const total = allEncoded.length;
  const firstSubmittedAttempt = allEncoded[0] ?? null;
  const enrollmentCount = exam.class.enrollments.length;
  const classAvg = total > 0 ? allEncoded.reduce((s, a) => s + (a.percent ?? 0), 0) / total : 0;

  const submittedStudentIds = new Set(allEncoded.map((a) => a.studentId));
  const pendingStudents = exam.class.enrollments
    .filter((e) => !submittedStudentIds.has(e.student.id))
    .map((e) => e.student);
  const pending = pendingStudents.length;

  const distribution = BUCKETS.map((b) => ({
    label: b.label,
    count: allEncoded.filter((a) => {
      const p = a.percent ?? 0;
      return p >= b.min && p <= b.max;
    }).length,
    passing: b.min >= exam.passingPercent || (exam.passingPercent <= b.max && exam.passingPercent >= b.min),
    isPassBucket: b.min >= exam.passingPercent,
  }));
  const maxCount = Math.max(...distribution.map((d) => d.count), 1);

  const topicMap = new Map<string, { correct: number; total: number }>();
  for (const attempt of allEncoded) {
    for (const ans of attempt.answers) {
      const topic = ans.question.topic ?? "Uncategorised";
      const b = topicMap.get(topic) ?? { correct: 0, total: 0 };
      b.total += 1;
      if (ans.isCorrect) b.correct += 1;
      topicMap.set(topic, b);
    }
  }
  const topicBreakdown = Array.from(topicMap.entries())
    .map(([topic, { correct, total: t }]) => ({
      topic, correct, total: t,
      rate: t > 0 ? (correct / t) * 100 : 0,
    }))
    .sort((a, b) => a.rate - b.rate);
  const hasTopics = topicBreakdown.some((t) => t.topic !== "Uncategorised");

  // Flatten all answers from submitted attempts for AI analytics
  const allAnswers = allEncoded.flatMap((a) =>
    a.answers.map((ans) => ({
      isCorrect: ans.isCorrect,
      questionId: ans.questionId,
      question: ans.question
        ? { aiDifficulty: ans.question.aiDifficulty ?? null, aiCognitiveLevel: ans.question.aiCognitiveLevel ?? null }
        : null,
    }))
  );

  const difficultyResult = buildDimStats(
    allAnswers,
    (q) => q?.aiDifficulty,
    DIFFICULTY_ORDER
  );
  const cognitiveResult = buildDimStats(
    allAnswers,
    (q) => q?.aiCognitiveLevel,
    COGNITIVE_ORDER
  );

  const showDifficulty = total > 0 && difficultyResult.taggedQuestions >= 2;
  const showCognitive = total > 0 && cognitiveResult.taggedQuestions >= 2;

  const DIFFICULTY_COLOR: Record<string, string> = {
    Easy: "bg-emerald-500",
    Medium: "bg-amber-400",
    Hard: "bg-red-400",
  };
  const DIFFICULTY_TEXT: Record<string, string> = {
    Easy: "text-emerald-600",
    Medium: "text-amber-600",
    Hard: "text-red-500",
  };
  const COGNITIVE_COLOR: Record<string, string> = {
    Remember: "bg-slate-400",
    Understand: "bg-blue-400",
    Apply: "bg-indigo-500",
    Analyze: "bg-purple-500",
    Evaluate: "bg-orange-400",
    Create: "bg-red-400",
  };
  const COGNITIVE_TEXT: Record<string, string> = {
    Remember: "text-slate-600",
    Understand: "text-blue-700",
    Apply: "text-indigo-700",
    Analyze: "text-purple-700",
    Evaluate: "text-orange-700",
    Create: "text-red-600",
  };

  return (
    <div className="space-y-6">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-sm">
        <Link href="/faculty/classes" className="text-slate-400 hover:text-slate-600 transition-colors">Classes</Link>
        <span className="text-slate-300">/</span>
        <Link href={`/faculty/exams/${exam.id}`} className="text-slate-400 hover:text-slate-600 transition-colors">
          {exam.title}
        </Link>
        <span className="text-slate-300">/</span>
        <span className="text-slate-600 font-medium">Results</span>
      </div>

      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h1 className="page-title">Results</h1>
          <p className="body-text mt-1">{exam.title} · passing at {exam.passingPercent}%</p>
        </div>
        <Link
          href={`/api/exams/${exam.id}/results/export`}
          className="inline-flex items-center gap-1.5 text-sm font-medium border border-slate-200 bg-white px-4 py-2 rounded-lg hover:bg-slate-50 text-slate-600 shadow-sm transition-colors"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
          </svg>
          Export CSV
        </Link>
      </div>

      {/* Publication status banner */}
      {!exam.resultsPublished ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-amber-800">Results Status: Unpublished</p>
            <p className="text-xs text-amber-600 mt-0.5">Students cannot view results yet.</p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {firstSubmittedAttempt && (
              <a
                href={`/faculty/exams/${exam.id}/preview/${firstSubmittedAttempt.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-sm font-medium text-slate-600 hover:text-slate-800 border border-slate-200 bg-white px-3 py-1.5 rounded-lg transition-colors"
              >
                Preview Student Assessment ↗
              </a>
            )}
            <PublishResultsButton examId={exam.id} studentCount={total} />
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
          <p className="text-sm font-semibold text-emerald-800">
            Results published on{" "}
            {new Date(exam.resultsPublishedAt!).toLocaleDateString("en-PH", {
              year: "numeric",
              month: "long",
              day: "numeric",
            })}{" "}
            at{" "}
            {new Date(exam.resultsPublishedAt!).toLocaleTimeString("en-PH", {
              hour: "numeric",
              minute: "2-digit",
            })}
            {exam.publishedBy
              ? ` · Published by: ${exam.publishedBy.firstName} ${exam.publishedBy.lastName}`
              : ""}
          </p>
        </div>
      )}

      {/* Summary stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
        <StatCard
          hero
          icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>}
          metric={total > 0 ? `${Math.round((passed / total) * 100)}%` : "—"}
          label="Pass Rate"
          context={`${passed} of ${total} submitted`}
        />
        <StatCard
          icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2" /></svg>}
          metric={total.toString()}
          label="Submitted"
          context={`of ${enrollmentCount} enrolled`}
          iconColor="navy"
        />
        <StatCard
          icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" /></svg>}
          metric={total > 0 ? `${classAvg.toFixed(1)}%` : "—"}
          label="Class Average"
          context={`passing at ${exam.passingPercent ?? 75}%`}
          iconColor={classAvg >= (exam.passingPercent ?? 75) ? "success" : "brand"}
        />
        <StatCard
          icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" strokeWidth="1.8" /><line x1="12" y1="8" x2="12" y2="12" strokeWidth="1.8" /><line x1="12" y1="16" x2="12.01" y2="16" strokeWidth="1.8" /></svg>}
          metric={pending.toString()}
          label="Pending"
          context="not yet submitted"
          iconColor={pending > 0 ? "warning" : "neutral"}
        />
      </div>

      {/* Distribution chart */}
      {total > 0 && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-700 dark:text-zinc-200">Score Distribution</h2>
              <div className="flex items-center gap-3 text-xs text-slate-400">
                <span className="flex items-center gap-1"><span className="inline-block w-2 h-2 rounded-sm bg-brand-600" />Passing</span>
                <span className="flex items-center gap-1"><span className="inline-block w-2 h-2 rounded-sm bg-slate-300" />Failing</span>
              </div>
            </div>
          </CardHeader>
          <CardBody>
            <div className="flex items-end gap-3 h-28">
              {distribution.map((d) => {
                const heightPct = (d.count / maxCount) * 100;
                const isPass = d.isPassBucket;
                return (
                  <div key={d.label} className="flex-1 flex flex-col items-center gap-1.5">
                    <span className="text-xs font-semibold text-slate-600 dark:text-zinc-300">{d.count > 0 ? d.count : ""}</span>
                    <div className="w-full flex items-end" style={{ height: "80px" }}>
                      <div
                        className={`w-full rounded-t-lg transition-all ${isPass ? "bg-brand-600" : "bg-slate-300"}`}
                        style={{ height: `${Math.max(d.count > 0 ? (heightPct / 100) * 80 : 0, d.count > 0 ? 4 : 0)}px` }}
                      />
                    </div>
                    <span className="text-[10px] text-slate-400 text-center">{d.label}</span>
                  </div>
                );
              })}
            </div>
            <p className="text-xs text-slate-400 mt-3">
              Brand bars = passing bracket (≥ {exam.passingPercent}%)
            </p>
          </CardBody>
        </Card>
      )}

      {/* Topic breakdown */}
      {total > 0 && topicBreakdown.length > 0 && hasTopics && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-700 dark:text-zinc-200">Topic Breakdown</h2>
              <p className="text-xs text-slate-400">Sorted by weakest first</p>
            </div>
          </CardHeader>
          <CardBody>
            <div className="space-y-3">
              {topicBreakdown.map(({ topic, correct, total: t, rate }, index) => (
                <div key={topic}>
                  <div className="flex justify-between text-sm mb-1">
                    <span className="font-medium text-slate-700 dark:text-zinc-200">{topic}</span>
                    <span className="text-slate-400 tabular-nums">
                      {correct}/{t} <span className="text-slate-300">·</span> {rate.toFixed(0)}%
                    </span>
                  </div>
                  <AnimatedBar
                    percent={rate}
                    colorClass={rate >= 75 ? "bg-emerald-500" : rate >= 50 ? "bg-amber-400" : "bg-red-400"}
                    height="h-1.5"
                    delay={200 + index * 60}
                  />
                </div>
              ))}
            </div>
            {topicBreakdown.length >= 2 && (
              <div className="mt-4 flex flex-wrap gap-4 text-xs">
                <span className="flex items-center gap-1.5 text-red-600">
                  <span className="w-2 h-2 rounded-full bg-red-400 inline-block" />
                  Weakest: {topicBreakdown[0].topic} ({topicBreakdown[0].rate.toFixed(0)}%)
                </span>
                <span className="flex items-center gap-1.5 text-green-700">
                  <span className="w-2 h-2 rounded-full bg-green-400 inline-block" />
                  Strongest: {topicBreakdown[topicBreakdown.length - 1].topic} ({topicBreakdown[topicBreakdown.length - 1].rate.toFixed(0)}%)
                </span>
              </div>
            )}
          </CardBody>
        </Card>
      )}

      {/* Difficulty Breakdown */}
      {showDifficulty && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-700 dark:text-zinc-200">Difficulty Breakdown</h2>
                <p className="text-xs text-slate-400 italic">AI-derived analytics</p>
              </div>
              <p className="text-xs text-slate-400 tabular-nums">
                {difficultyResult.taggedQuestions} of {difficultyResult.totalQuestions} questions tagged
              </p>
            </div>
            {difficultyResult.taggedQuestions < difficultyResult.totalQuestions && (
              <p className="text-xs text-amber-600 mt-1">
                ⚠ {difficultyResult.totalQuestions - difficultyResult.taggedQuestions} questions missing difficulty tags — run "Generate AI Tags" in the Questions Editor to improve coverage.
              </p>
            )}
          </CardHeader>
          <CardBody>
            <div className="space-y-3">
              {difficultyResult.stats.map(({ level, correct, total: t, rate }, index) => (
                <div key={level}>
                  <div className="flex justify-between text-sm mb-1">
                    <span className="font-medium text-slate-700 dark:text-zinc-200">{level}</span>
                    <span className="text-slate-400 tabular-nums">
                      {correct}/{t} <span className="text-slate-300">·</span>{" "}
                      <span className={DIFFICULTY_TEXT[level]}>{rate.toFixed(0)}%</span>
                    </span>
                  </div>
                  <AnimatedBar
                    percent={rate}
                    colorClass={DIFFICULTY_COLOR[level] ?? "bg-slate-400"}
                    height="h-1.5"
                    delay={200 + index * 60}
                  />
                  {t < 3 && (
                    <p className="text-[10px] text-slate-400 mt-0.5">⚠ small sample ({t} question{t !== 1 ? "s" : ""})</p>
                  )}
                </div>
              ))}
            </div>
            <p className="text-xs text-slate-400 mt-3 italic">
              Stats reflect performance on tagged questions only — not exam-wide averages.
            </p>
          </CardBody>
        </Card>
      )}

      {/* Cognitive Level Breakdown */}
      {showCognitive && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-700 dark:text-zinc-200">Cognitive Level Breakdown</h2>
                <p className="text-xs text-slate-400 italic">AI-derived analytics · Bloom{"'"}s Taxonomy</p>
              </div>
              <p className="text-xs text-slate-400 tabular-nums">
                {cognitiveResult.taggedQuestions} of {cognitiveResult.totalQuestions} questions tagged
              </p>
            </div>
            {cognitiveResult.taggedQuestions < cognitiveResult.totalQuestions && (
              <p className="text-xs text-amber-600 mt-1">
                ⚠ {cognitiveResult.totalQuestions - cognitiveResult.taggedQuestions} questions missing cognitive level tags — run "Generate AI Tags" in the Questions Editor to improve coverage.
              </p>
            )}
          </CardHeader>
          <CardBody>
            <div className="space-y-3">
              {cognitiveResult.stats.map(({ level, correct, total: t, rate }, index) => (
                <div key={level}>
                  <div className="flex justify-between text-sm mb-1">
                    <span className="font-medium text-slate-700 dark:text-zinc-200">{level}</span>
                    <span className="text-slate-400 tabular-nums">
                      {correct}/{t} <span className="text-slate-300">·</span>{" "}
                      <span className={COGNITIVE_TEXT[level]}>{rate.toFixed(0)}%</span>
                    </span>
                  </div>
                  <AnimatedBar
                    percent={rate}
                    colorClass={COGNITIVE_COLOR[level] ?? "bg-slate-400"}
                    height="h-1.5"
                    delay={200 + index * 60}
                  />
                  {t < 3 && (
                    <p className="text-[10px] text-slate-400 mt-0.5">⚠ small sample ({t} question{t !== 1 ? "s" : ""})</p>
                  )}
                </div>
              ))}
            </div>
            <p className="text-xs text-slate-400 mt-3 italic">
              Stats reflect performance on tagged questions only — not exam-wide averages.
            </p>
          </CardBody>
        </Card>
      )}

      {/* Submissions — RELEASED leaderboard only */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-700 dark:text-zinc-200">Submissions</h2>
            <span className="text-xs text-slate-400">{released.length} result{released.length !== 1 ? "s" : ""}</span>
          </div>
        </CardHeader>
        <CardBody>
          {released.length === 0 ? (
            <div className="text-center py-8">
              <p className="text-sm text-slate-400">
                {total > 0 ? "Results have not been published yet." : "No submissions yet."}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <THead>
                  <TR>
                    <TH>Rank</TH>
                    <TH>Student #</TH>
                    <TH>Name</TH>
                    <TH>Score</TH>
                    <TH>%</TH>
                    <TH>Result</TH>
                  </TR>
                </THead>
                <TBody>
                  {released.map((a, i) => (
                    <ClickableRow key={a.id} href={`/faculty/attempts/${a.id}`}>
                      <TD>
                        <span className="text-xs font-mono text-slate-400">{i + 1}</span>
                      </TD>
                      <TD>
                        <span className="font-mono text-xs text-slate-500 dark:text-zinc-400">{a.student.studentNumber}</span>
                      </TD>
                      <TD>
                        <span className="font-medium text-slate-900 dark:text-zinc-100">
                          {a.student.lastName}, {a.student.firstName}
                        </span>
                      </TD>
                      <TD>
                        <span className="tabular-nums">{a.score}/{exam.totalItems}</span>
                      </TD>
                      <TD>
                        <span className={`font-semibold tabular-nums ${(a.percent ?? 0) >= exam.passingPercent ? "text-green-600" : "text-red-500"}`}>
                          {a.percent?.toFixed(1)}%
                        </span>
                      </TD>
                      <TD>
                        <Badge variant={a.passed ? "success" : "danger"}>
                          {a.passed ? "PASS" : "FAIL"}
                        </Badge>
                      </TD>
                    </ClickableRow>
                  ))}
                </TBody>
              </Table>
            </div>
          )}
        </CardBody>
      </Card>

      {/* Encoded — Pending Release */}
      {encodedPending.length > 0 && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-700 dark:text-zinc-200">Encoded — Pending Release</h2>
              <Badge variant="warning">{encodedPending.length}</Badge>
            </div>
          </CardHeader>
          <CardBody>
            <div className="overflow-x-auto">
              <Table>
                <THead>
                  <TR>
                    <TH>Student #</TH>
                    <TH>Name</TH>
                    <TH>Score</TH>
                    <TH>%</TH>
                    <TH>Insight</TH>
                  </TR>
                </THead>
                <TBody>
                  {encodedPending.map((a) => (
                    <ClickableRow key={a.id} href={`/faculty/attempts/${a.id}`}>
                      <TD>
                        <span className="font-mono text-xs text-slate-500 dark:text-zinc-400">{a.student.studentNumber}</span>
                      </TD>
                      <TD>
                        <span className="font-medium text-slate-900 dark:text-zinc-100">
                          {a.student.lastName}, {a.student.firstName}
                        </span>
                      </TD>
                      <TD>
                        <span className="tabular-nums">{a.score}/{exam.totalItems}</span>
                      </TD>
                      <TD>
                        <span className={`font-semibold tabular-nums ${(a.percent ?? 0) >= exam.passingPercent ? "text-green-600" : "text-red-500"}`}>
                          {a.percent?.toFixed(1)}%
                        </span>
                      </TD>
                      <TD>
                        {a.percent != null ? (
                          <Badge variant={INSIGHT_BADGE_VARIANT[buildInsightBadge(a.percent, exam.passingPercent)]}>
                            {buildInsightBadge(a.percent, exam.passingPercent)}
                          </Badge>
                        ) : null}
                      </TD>
                    </ClickableRow>
                  ))}
                </TBody>
              </Table>
            </div>
          </CardBody>
        </Card>
      )}

      {/* Not yet submitted — no attempt at all */}
      {pendingStudents.length > 0 && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-amber-700">Not Yet Submitted</h2>
              <Badge variant="warning">{pendingStudents.length}</Badge>
            </div>
          </CardHeader>
          <CardBody>
            <div className="divide-y divide-slate-50 dark:divide-zinc-700/50">
              {pendingStudents.map((s) => (
                <div key={s.id} className="py-2 flex items-center gap-3 text-sm">
                  <span className="font-mono text-xs text-slate-400 w-24 shrink-0">{s.studentNumber}</span>
                  <span className="text-slate-700 dark:text-zinc-200">{s.lastName}, {s.firstName}</span>
                </div>
              ))}
            </div>
          </CardBody>
        </Card>
      )}

      <InsightsPanel insights={insights} scope={examScope} />

      {examQuality && <ExamQualityPanel result={examQuality} />}
      <TopicMasteryPanel result={topicMastery} />
    </div>
  );
}
