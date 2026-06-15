import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";
import { AnswerGrid } from "./AnswerGrid";
import { FeedbackForm } from "./FeedbackForm";
import { buildInsightBadge } from "@/lib/assessment-list";
import type { InsightBadge } from "@/lib/assessment-list";

type Choice = "A" | "B" | "C" | "D" | "E";

interface TopicStat {
  topic: string;
  correct: number;
  total: number;
  percent: number;
}

function buildTopicStats(
  answers: { isCorrect: boolean; question: { topic: string | null } | null }[]
): TopicStat[] {
  const map = new Map<string, { correct: number; total: number }>();
  for (const a of answers) {
    const t = a.question?.topic?.trim() || null;
    if (!t) continue;
    const cur = map.get(t) ?? { correct: 0, total: 0 };
    cur.total += 1;
    if (a.isCorrect) cur.correct += 1;
    map.set(t, cur);
  }
  return Array.from(map.entries())
    .map(([topic, { correct, total }]) => ({
      topic,
      correct,
      total,
      percent: total > 0 ? Math.round((correct / total) * 100) : 0,
    }))
    .sort((a, b) => b.percent - a.percent);
}

function buildInsight(
  topicStats: TopicStat[],
  percent: number | null,
  passed: boolean | null
): string {
  const pct = percent ?? 0;
  const strengths = topicStats.filter((t) => t.percent >= 75).sort((a, b) => b.percent - a.percent);
  const improvements = topicStats.filter((t) => t.percent < 75).sort((a, b) => a.percent - b.percent);
  if (topicStats.length === 0) {
    if (passed) return "Congratulations — you passed this exam. Keep up the excellent work!";
    if (pct >= 65) return "You are close to the passing threshold. Review the exam topics and try again.";
    return "Review the exam topics carefully. Focused preparation will improve your next result.";
  }
  const topStrengths = strengths.slice(0, 2).map((t) => t.topic);
  const topWeaknesses = improvements.slice(0, 2).map((t) => t.topic);
  if (strengths.length > 0 && improvements.length === 0)
    return `You performed strongly across all topics${topStrengths.length > 0 ? `, especially in ${topStrengths.join(" and ")}` : ""}. Excellent work!`;
  if (strengths.length === 0 && improvements.length > 0)
    return `Focus additional review time on ${topWeaknesses.join(" and ")}. Consistent practice in these areas will raise your score.`;
  if (topStrengths.length > 0 && topWeaknesses.length > 0)
    return `You performed strongly in ${topStrengths.join(" and ")}. Focus additional review time on ${topWeaknesses.join(" and ")}.`;
  return passed
    ? "Good work on this exam. Continue reinforcing your strong areas."
    : "Review your weaker topics to improve your next result.";
}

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
        include: { question: { select: { topic: true } } },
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

  // Topic stats + insight (submitted only)
  const topicStats = isSubmitted ? buildTopicStats(attempt.answers) : [];
  const insightText = isSubmitted
    ? buildInsight(topicStats, attempt.percent ?? null, attempt.passed ?? null)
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

          {/* 3. Answer Sheet Breakdown */}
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
              <div className="overflow-x-auto">
                <Table density="compact">
                  <THead>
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

          {/* 4. Topic Performance */}
          {topicStats.length > 0 && (
            <Card>
              <CardHeader>
                <h2 className="text-sm font-semibold text-slate-700 dark:text-zinc-200">Topic Performance</h2>
              </CardHeader>
              <CardBody>
                <div className="space-y-2">
                  {topicStats.map(({ topic, correct, total, percent }) => (
                    <div key={topic} className="flex items-center gap-3">
                      <span className="text-sm text-slate-700 dark:text-zinc-200 w-40 shrink-0 truncate">{topic}</span>
                      <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${percent >= 75 ? "bg-emerald-500" : percent >= 50 ? "bg-amber-400" : "bg-red-400"}`}
                          style={{ width: `${percent}%` }}
                        />
                      </div>
                      <span className="text-xs tabular-nums text-slate-500 w-24 text-right shrink-0">
                        {correct}/{total} · {percent}%
                      </span>
                    </div>
                  ))}
                </div>
              </CardBody>
            </Card>
          )}

          {/* 5. Insight Panel */}
          {insightText && (
            <Card>
              <CardHeader>
                <h2 className="text-sm font-semibold text-slate-700 dark:text-zinc-200">Insight</h2>
              </CardHeader>
              <CardBody>
                <p className="text-sm text-slate-700 dark:text-zinc-200">{insightText}</p>
              </CardBody>
            </Card>
          )}

          {/* 6. Encoding Metadata */}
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

          {/* 7b. Re-encode (only if not published) */}
          {!isPublished && (
            <Card>
              <CardHeader>
                <h2 className="text-sm font-semibold text-slate-700 dark:text-zinc-200">Edit Encoding</h2>
                <p className="text-xs text-slate-500">
                  Results have not been published. You may correct answer encoding below.
                </p>
              </CardHeader>
              <CardBody>
                <AnswerGrid
                  attemptId={attempt.id}
                  submitted={true}
                  score={attempt.score}
                  percent={attempt.percent}
                  passed={attempt.passed}
                  initial={grid}
                  correctChoices={correctChoices}
                />
              </CardBody>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
