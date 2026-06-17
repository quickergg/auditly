import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";
import { AnimatedBar } from "@/components/AnimatedBar";
import { AnswerGrid } from "./AnswerGrid";
import { FeedbackForm } from "./FeedbackForm";
import {
  buildInsightBadge,
  buildTopicStats,
  buildDiffStats,
  buildCogStats,
  buildAssessment,
} from "@/lib/assessment-list";
import type { InsightBadge } from "@/lib/assessment-list";

type Choice = "A" | "B" | "C" | "D" | "E";

const INSIGHT_BADGE_VARIANT: Record<InsightBadge, "success" | "info" | "warning" | "danger"> = {
  Strong: "success",
  Satisfactory: "info",
  "At Risk": "warning",
  "Needs Review": "danger",
};

export default async function AttemptPage({ params }: { params: { attemptId: string } }) {
  const user = (await getCurrentUser())!;
  const attempt = await prisma.examAttempt.findUnique({
    where: { id: params.attemptId },
    include: {
      exam: {
        include: {
          class: true,
          questions: { orderBy: { number: "asc" } },
        },
      },
      student: true,
      answers: {
        include: { question: { select: { topic: true, aiDifficulty: true, aiCognitiveLevel: true } } },
      },
      feedback: true,
      enteredBy: { select: { firstName: true, lastName: true } },
    },
  });
  if (!attempt) notFound();
  if (attempt.exam.class.facultyId !== user.facultyId) redirect("/faculty");

  const isSubmitted = attempt.status === "SUBMITTED";
  const isPublished = attempt.exam.resultsPublished;

  // Encoding method: check if an OMR sheet saved this attempt
  const omrSheet = isSubmitted
    ? await prisma.omrSheet.findFirst({
        where: { savedAttemptId: attempt.id },
        select: { id: true },
      })
    : null;
  const encodingMethod = omrSheet ? "OMR Scan Upload" : "Manual";

  // Status badge
  const attemptStatusLabel = !isSubmitted
    ? "Encoding"
    : isPublished
    ? "Released"
    : "Pending Release";
  const attemptStatusVariant = !isSubmitted
    ? "warning"
    : isPublished
    ? "success"
    : "warning";

  // Per-question answer rows (submitted only)
  const answerByQuestion = new Map(attempt.answers.map((a) => [a.questionId, a]));
  const perQuestionRows = attempt.exam.questions.map((q) => {
    const ans = answerByQuestion.get(q.id);
    return {
      questionId: q.id,
      number: q.number,
      topic: (q as { topic?: string | null }).topic ?? null,
      studentAnswer: (ans?.chosen ?? null) as Choice | null,
      correctAnswer: q.correctChoice as Choice,
      isCorrect: ans?.isCorrect ?? false,
    };
  });

  // Topic/difficulty/cognitive stats + structured assessment (submitted only)
  const topicStats = isSubmitted ? buildTopicStats(attempt.answers) : [];
  const diffStats  = isSubmitted ? buildDiffStats(attempt.answers)  : [];
  const cogStats   = isSubmitted ? buildCogStats(attempt.answers)   : [];
  const correct    = attempt.answers.filter((a) => a.isCorrect).length;
  const totalQ     = attempt.answers.length;
  const assessment = isSubmitted
    ? buildAssessment(topicStats, diffStats, cogStats, attempt.percent ?? null, attempt.passed ?? null, correct, totalQ)
    : null;
  const insightBadge = isSubmitted && attempt.percent != null
    ? buildInsightBadge(attempt.percent, attempt.exam.passingPercent)
    : null;

  // For encoding mode (AnswerGrid)
  const grid = attempt.exam.questions.map((q) => ({
    questionId: q.id,
    number: q.number,
    chosen: (answerByQuestion.get(q.id)?.chosen ?? null) as Choice | null,
  }));
  const correctChoices = isSubmitted
    ? Object.fromEntries(attempt.exam.questions.map((q) => [q.id, q.correctChoice]))
    : undefined;

  return (
    <div className="space-y-6">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-2 text-sm" aria-label="Breadcrumb">
        <Link href="/faculty/classes" className="text-slate-400 hover:text-slate-600 transition-colors">Classes</Link>
        <span className="text-slate-300">/</span>
        <Link href={`/faculty/exams/${attempt.examId}`} className="text-slate-400 hover:text-slate-600 transition-colors">
          {attempt.exam.title}
        </Link>
        <span className="text-slate-300">/</span>
        <Link href={`/faculty/exams/${attempt.examId}/results`} className="text-slate-400 hover:text-slate-600 transition-colors">
          Results
        </Link>
        <span className="text-slate-300">/</span>
        <span className="text-slate-600 font-medium">{attempt.student.lastName}, {attempt.student.firstName}</span>
      </nav>

      {/* 1. Student Identity Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Badge variant={attemptStatusVariant} dot>{attemptStatusLabel}</Badge>
          </div>
          <h1 className="page-title">{attempt.student.lastName}, {attempt.student.firstName}</h1>
          <p className="body-text mt-1">
            {attempt.student.studentNumber} · {attempt.exam.title} · {attempt.exam.class.code}
          </p>
        </div>
        {isSubmitted && (
          <div className="flex items-center gap-3">
            <span className="metric-hero tabular-nums text-slate-900 dark:text-zinc-100">
              {attempt.percent?.toFixed(1)}%
            </span>
            <Badge variant={attempt.passed ? "gold" : "danger"} dot>
              {attempt.passed ? "PASSED" : "FAILED"}
            </Badge>
          </div>
        )}
      </div>

      {/* Lock banner */}
      {isSubmitted && isPublished && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 flex items-center gap-3">
          <svg className="w-4 h-4 text-emerald-600 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
          </svg>
          <p className="text-sm font-medium text-emerald-800">
            Results have been published. This record is now read-only.
          </p>
        </div>
      )}

      {/* === ENCODING MODE (IN_PROGRESS) === */}
      {!isSubmitted && (
        <AnswerGrid
          attemptId={attempt.id}
          submitted={false}
          score={attempt.score}
          percent={attempt.percent}
          passed={attempt.passed}
          initial={grid}
          correctChoices={undefined}
        />
      )}

      {/* === INSPECTION MODE (SUBMITTED) === */}
      {isSubmitted && (
        <>
          {/* 2. Score Summary */}
          <Card>
            <CardHeader>
              <h2 className="text-sm font-semibold text-slate-700 dark:text-zinc-200">Score Summary</h2>
            </CardHeader>
            <CardBody>
              <div className="flex items-baseline gap-3 flex-wrap">
                <span className="text-3xl font-bold tabular-nums text-slate-900 dark:text-zinc-100">
                  {attempt.score}
                  <span className="text-xl font-normal text-slate-400"> / {attempt.exam.questions.length}</span>
                </span>
                <span className={`text-xl font-semibold tabular-nums ${(attempt.percent ?? 0) >= attempt.exam.passingPercent ? "text-green-600" : "text-red-500"}`}>
                  {attempt.percent?.toFixed(1)}%
                </span>
                <Badge variant={attempt.passed ? "success" : "danger"}>
                  {attempt.passed ? "PASS" : "FAIL"}
                </Badge>
                {insightBadge && (
                  <Badge variant={INSIGHT_BADGE_VARIANT[insightBadge]}>
                    {insightBadge}
                  </Badge>
                )}
              </div>
              {attempt.enteredAt && (
                <p className="text-xs text-slate-400 mt-2">
                  Encoded on{" "}
                  {new Date(attempt.enteredAt).toLocaleDateString("en-PH", {
                    year: "numeric", month: "long", day: "numeric",
                  })}{" "}
                  at{" "}
                  {new Date(attempt.enteredAt).toLocaleTimeString("en-PH", {
                    hour: "numeric", minute: "2-digit",
                  })}
                </p>
              )}
            </CardBody>
          </Card>

          {/* 3. Insight */}
          {assessment && (
            <Card>
              <CardHeader>
                <h2 className="text-sm font-semibold text-slate-700 dark:text-zinc-200">Insight</h2>
              </CardHeader>
              <CardBody>
                <p className="text-sm text-slate-700 dark:text-zinc-200">{assessment.insight}</p>
              </CardBody>
            </Card>
          )}

          {/* 4 & 5. Strength Areas / Areas for Improvement */}
          {assessment && (assessment.strengths.length > 0 || assessment.improvements.length > 0) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Card>
                <CardHeader>
                  <div className="flex items-center gap-2">
                    <svg className="w-4 h-4 text-emerald-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <polyline points="20 6 9 17 4 12" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    <h2 className="card-title">Strength Areas</h2>
                  </div>
                </CardHeader>
                <CardBody>
                  {assessment.strengths.length === 0 ? (
                    <p className="text-sm text-slate-400 py-2">No strong areas identified yet.</p>
                  ) : (
                    <div className="space-y-4">
                      {assessment.strengths.map((s, i) => (
                        <div key={s.label}>
                          <div className="flex justify-between text-sm mb-1.5">
                            <span className="font-medium text-slate-700 dark:text-zinc-300 truncate pr-2">{s.label}</span>
                            <span className="text-emerald-600 font-semibold tabular-nums shrink-0">{s.percent}%</span>
                          </div>
                          <AnimatedBar percent={s.percent} colorClass="bg-emerald-500" height="h-2" delay={i * 80} />
                          <p className="caption-text mt-1">{s.detail}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </CardBody>
              </Card>

              <Card>
                <CardHeader>
                  <div className="flex items-center gap-2">
                    <svg className="w-4 h-4 text-amber-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                    </svg>
                    <h2 className="card-title">Areas for Improvement</h2>
                  </div>
                </CardHeader>
                <CardBody>
                  {assessment.improvements.length === 0 ? (
                    <p className="text-sm text-emerald-600 font-medium py-2">All assessed areas are at passing level.</p>
                  ) : (
                    <div className="space-y-4">
                      {assessment.improvements.map((s, i) => (
                        <div key={s.label}>
                          <div className="flex justify-between text-sm mb-1.5">
                            <span className="font-medium text-slate-700 dark:text-zinc-300 truncate pr-2">{s.label}</span>
                            <span className={`font-semibold tabular-nums shrink-0 ${s.percent < 50 ? "text-red-500" : "text-amber-600"}`}>
                              {s.percent}%
                            </span>
                          </div>
                          <AnimatedBar
                            percent={s.percent}
                            colorClass={s.percent < 50 ? "bg-red-400" : "bg-amber-400"}
                            height="h-2"
                            delay={i * 80}
                          />
                          <p className="caption-text mt-1">{s.detail}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </CardBody>
              </Card>
            </div>
          )}

          {/* 6. Recommendations */}
          {assessment && assessment.recommendations.length > 0 && (
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <svg className="w-4 h-4 text-brand-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                  </svg>
                  <h2 className="card-title">Recommendations</h2>
                </div>
              </CardHeader>
              <CardBody>
                <ul className="space-y-2">
                  {assessment.recommendations.map((r, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm text-slate-700 dark:text-zinc-300">
                      <span className="text-brand-500 mt-0.5 shrink-0 font-medium">→</span>
                      {r}
                    </li>
                  ))}
                </ul>
              </CardBody>
            </Card>
          )}

          {/* 7. Difficulty Performance */}
          {diffStats.length > 0 && (
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <svg className="w-4 h-4 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                  </svg>
                  <h2 className="card-title">Difficulty Performance</h2>
                </div>
              </CardHeader>
              <CardBody>
                <div className="space-y-4">
                  {diffStats.map((stat, i) => (
                    <div key={stat.level}>
                      <div className="flex justify-between text-sm mb-1.5">
                        <span className="font-medium text-slate-700 dark:text-zinc-300">{stat.level}</span>
                        <span className={`font-semibold tabular-nums ${stat.percent >= 75 ? "text-emerald-600" : stat.percent >= 50 ? "text-amber-600" : "text-red-500"}`}>
                          {stat.percent}%
                        </span>
                      </div>
                      <AnimatedBar
                        percent={stat.percent}
                        colorClass={stat.percent >= 75 ? "bg-emerald-500" : stat.percent >= 50 ? "bg-amber-400" : "bg-red-400"}
                        height="h-2"
                        delay={i * 80}
                      />
                      <p className="caption-text mt-1">{stat.correct}/{stat.total} correct</p>
                    </div>
                  ))}
                </div>
              </CardBody>
            </Card>
          )}

          {/* 8. Learning Skills Performance */}
          {cogStats.length > 0 && (
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <svg className="w-4 h-4 text-brand-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
                  </svg>
                  <h2 className="card-title">Learning Skills Performance</h2>
                </div>
              </CardHeader>
              <CardBody>
                <div className="space-y-4">
                  {cogStats.map((stat, i) => (
                    <div key={stat.level}>
                      <div className="flex justify-between text-sm mb-1.5">
                        <span className="font-medium text-slate-700 dark:text-zinc-300">{stat.label}</span>
                        <span className={`font-semibold tabular-nums ${stat.percent >= 75 ? "text-emerald-600" : stat.percent >= 50 ? "text-amber-600" : "text-red-500"}`}>
                          {stat.percent}%
                        </span>
                      </div>
                      <AnimatedBar
                        percent={stat.percent}
                        colorClass={stat.percent >= 75 ? "bg-emerald-500" : stat.percent >= 50 ? "bg-amber-400" : "bg-red-400"}
                        height="h-2"
                        delay={i * 80}
                      />
                      <p className="caption-text mt-1">{stat.correct}/{stat.total} correct</p>
                    </div>
                  ))}
                </div>
              </CardBody>
            </Card>
          )}

          {/* 9. Answer Sheet Breakdown */}
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-700 dark:text-zinc-200">Answer Sheet</h2>
                <span className="text-xs text-slate-400 tabular-nums">
                  {attempt.score} correct · {attempt.exam.questions.length - (attempt.score ?? 0)} incorrect
                </span>
              </div>
            </CardHeader>
            <CardBody>
              <div className="max-h-[500px] overflow-y-auto overflow-x-auto">
                <Table density="compact">
                  <THead className="sticky top-0 z-10">
                    <TR>
                      <TH>Q#</TH>
                      <TH>Student Answer</TH>
                      <TH>Correct Answer</TH>
                      <TH>Result</TH>
                      {topicStats.length > 0 && <TH>Topic</TH>}
                    </TR>
                  </THead>
                  <TBody>
                    {perQuestionRows.map((row) => (
                      <TR key={row.questionId}>
                        <TD>
                          <span className="font-mono text-xs text-slate-400">{row.number}</span>
                        </TD>
                        <TD>
                          <span className={`font-mono font-semibold ${row.studentAnswer === null ? "text-slate-300" : row.isCorrect ? "text-emerald-600" : "text-red-500"}`}>
                            {row.studentAnswer ?? "—"}
                          </span>
                        </TD>
                        <TD>
                          <span className="font-mono font-semibold text-slate-700 dark:text-zinc-200">
                            {row.correctAnswer}
                          </span>
                        </TD>
                        <TD>
                          {row.studentAnswer === null ? (
                            <span className="text-xs text-slate-400">Blank</span>
                          ) : row.isCorrect ? (
                            <span className="text-emerald-600 font-medium text-sm">✓</span>
                          ) : (
                            <span className="text-red-500 font-medium text-sm">✗</span>
                          )}
                        </TD>
                        {topicStats.length > 0 && (
                          <TD>
                            <span className="text-xs text-slate-400">{row.topic ?? ""}</span>
                          </TD>
                        )}
                      </TR>
                    ))}
                  </TBody>
                </Table>
              </div>
            </CardBody>
          </Card>

          {/* 10. Topic Performance */}
          {topicStats.length > 0 && (
            <Card>
              <CardHeader>
                <h2 className="text-sm font-semibold text-slate-700 dark:text-zinc-200">Topic Performance</h2>
              </CardHeader>
              <CardBody>
                <div className="space-y-2">
                  {topicStats.map((stat) => (
                    <div key={stat.level} className="flex items-center gap-3">
                      <span className="text-sm text-slate-700 dark:text-zinc-200 w-40 shrink-0 truncate">{stat.level}</span>
                      <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${stat.percent >= 75 ? "bg-emerald-500" : stat.percent >= 50 ? "bg-amber-400" : "bg-red-400"}`}
                          style={{ width: `${stat.percent}%` }}
                        />
                      </div>
                      <span className="text-xs tabular-nums text-slate-500 w-24 text-right shrink-0">
                        {stat.correct}/{stat.total} · {stat.percent}%
                      </span>
                    </div>
                  ))}
                </div>
              </CardBody>
            </Card>
          )}

          {/* 11. Encoding Metadata */}
          <Card>
            <CardHeader>
              <h2 className="text-sm font-semibold text-slate-700 dark:text-zinc-200">Encoding Metadata</h2>
            </CardHeader>
            <CardBody>
              <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-4 text-sm">
                <div>
                  <dt className="text-xs text-slate-400 mb-0.5">Encoded by</dt>
                  <dd className="font-medium text-slate-700 dark:text-zinc-200">
                    {attempt.enteredBy
                      ? `${attempt.enteredBy.firstName} ${attempt.enteredBy.lastName}`
                      : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-400 mb-0.5">Encoding method</dt>
                  <dd className="font-medium text-slate-700 dark:text-zinc-200">{encodingMethod}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-400 mb-0.5">Encoded at</dt>
                  <dd className="font-medium text-slate-700 dark:text-zinc-200">
                    {attempt.enteredAt
                      ? new Date(attempt.enteredAt).toLocaleString("en-PH", {
                          year: "numeric", month: "short", day: "numeric",
                          hour: "numeric", minute: "2-digit",
                        })
                      : "—"}
                  </dd>
                </div>
              </dl>
            </CardBody>
          </Card>

          {/* 7. Faculty Feedback */}
          <Card>
            <CardHeader>
              <h2 className="font-medium">Faculty Feedback</h2>
              <p className="text-xs text-slate-500">
                {attempt.feedback
                  ? "Update your feedback below — the student can see it immediately."
                  : "Add feedback for this student — they will be notified when you save."}
              </p>
            </CardHeader>
            <CardBody>
              <FeedbackForm attemptId={attempt.id} initial={attempt.feedback ?? null} />
            </CardBody>
          </Card>

        </>
      )}
    </div>
  );
}
