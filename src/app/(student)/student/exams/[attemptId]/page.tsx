import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";

export default async function ExamDetailPage({ params }: { params: { attemptId: string } }) {
  const user = await getCurrentUser();
  if (!user || user.role !== "STUDENT") redirect("/login");

  const attempt = await prisma.examAttempt.findUnique({
    where: { id: params.attemptId },
    include: {
      exam: { include: { class: { include: { faculty: true } } } },
      answers: { include: { question: true }, orderBy: { question: { number: "asc" } } },
      feedback: true,
    },
  });
  if (!attempt) notFound();
  if (attempt.studentId !== user.studentId) redirect("/student");
  if (attempt.status !== "SUBMITTED") redirect("/student/exams");

  // Topic breakdown (rule-based — no answer keys exposed)
  const topicMap = new Map<string, { correct: number; total: number }>();
  for (const ans of attempt.answers) {
    const topic = ans.question.topic ?? "Uncategorised";
    const b = topicMap.get(topic) ?? { correct: 0, total: 0 };
    b.total += 1;
    if (ans.isCorrect) b.correct += 1;
    topicMap.set(topic, b);
  }
  const topicBreakdown = Array.from(topicMap.entries())
    .map(([topic, { correct, total }]) => ({
      topic,
      correct,
      total,
      rate: total > 0 ? (correct / total) * 100 : 0,
    }))
    .sort((a, b) => b.rate - a.rate);

  // Performance Insights — rule-based, no AI
  const hasTopics = topicBreakdown.some((t) => t.topic !== "Uncategorised");
  const strengths = topicBreakdown.filter((t) => t.rate >= 75);
  const focusAreas = topicBreakdown.filter((t) => t.rate < 75);

  const pct = attempt.percent ?? 0;
  const isPassed = attempt.passed ?? false;

  return (
    <div className="space-y-6">
      {/* Breadcrumb */}
      <Link href="/student/exams" className="text-sm text-slate-400 hover:text-slate-600 transition-colors">
        ← Exam History
      </Link>

      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h1 className="page-title">{attempt.exam.title}</h1>
          <p className="body-text mt-1">
            {attempt.exam.class.code} · {attempt.exam.class.faculty.lastName},{" "}
            {attempt.exam.class.faculty.firstName}
            {attempt.enteredAt
              ? ` · ${new Date(attempt.enteredAt).toLocaleDateString("en-PH", {
                  year: "numeric",
                  month: "long",
                  day: "numeric",
                })}`
              : ""}
          </p>
        </div>
        <Link
          href={`/student/exams/${params.attemptId}/print`}
          className="inline-flex items-center gap-1.5 text-sm font-medium border border-slate-200 bg-white px-4 py-2 rounded-lg hover:bg-slate-50 text-slate-600 shadow-sm transition-colors"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8}
              d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
          </svg>
          Print / Export
        </Link>
      </div>

      {/* Score summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="rounded-xl bg-white shadow-card p-5">
          <p className="text-xs font-medium text-slate-400 uppercase tracking-wide mb-2">Score</p>
          <p className="text-3xl font-bold tabular-nums text-slate-900">
            {attempt.score}
            <span className="text-base font-normal text-slate-400">/{attempt.exam.totalItems}</span>
          </p>
        </div>
        <div className="rounded-xl bg-white shadow-card p-5">
          <p className="text-xs font-medium text-slate-400 uppercase tracking-wide mb-2">Percentage</p>
          <p className={`text-3xl font-bold tabular-nums ${pct >= attempt.exam.passingPercent ? "text-green-600" : "text-red-500"}`}>
            {pct.toFixed(1)}%
          </p>
        </div>
        <div className="rounded-xl bg-white shadow-card p-5">
          <p className="text-xs font-medium text-slate-400 uppercase tracking-wide mb-2">Passing Mark</p>
          <p className="text-3xl font-bold tabular-nums text-slate-900">{attempt.exam.passingPercent}%</p>
        </div>
        <div className="rounded-xl bg-white shadow-card p-5">
          <p className="text-xs font-medium text-slate-400 uppercase tracking-wide mb-2">Result</p>
          <div className="mt-1">
            <Badge variant={isPassed ? "success" : "danger"}>
              {isPassed ? "PASS" : "FAIL"}
            </Badge>
          </div>
        </div>
      </div>

      {/* Performance Insights (only shown when topics are available) */}
      {hasTopics && topicBreakdown.length > 0 && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-700">Performance Insights</h2>
              <p className="text-xs text-slate-400">Based on topic analysis</p>
            </div>
          </CardHeader>
          <CardBody className="space-y-5">
            {/* Topic bars */}
            <div className="space-y-3">
              {topicBreakdown.map(({ topic, correct, total, rate }) => (
                <div key={topic}>
                  <div className="flex justify-between text-sm mb-1">
                    <span className="font-medium text-slate-700">{topic}</span>
                    <span className="text-slate-400 tabular-nums">
                      {correct}/{total} · {rate.toFixed(0)}%
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        rate >= 75 ? "bg-green-400" : rate >= 50 ? "bg-amber-400" : "bg-red-400"
                      }`}
                      style={{ width: `${rate}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            {/* Strengths & Focus Areas */}
            {(strengths.length > 0 || focusAreas.length > 0) && (
              <div className="grid sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                {strengths.length > 0 && (
                  <div className="rounded-lg bg-green-50 border border-green-100 p-4">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="w-2 h-2 rounded-full bg-green-400 shrink-0" />
                      <p className="text-xs font-semibold text-green-800 uppercase tracking-wide">
                        Strengths
                      </p>
                    </div>
                    <ul className="space-y-1">
                      {strengths.map(({ topic, rate }) => (
                        <li key={topic} className="text-sm text-green-700 flex items-center justify-between">
                          <span>{topic}</span>
                          <span className="font-semibold tabular-nums text-xs">{rate.toFixed(0)}%</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {focusAreas.length > 0 && (
                  <div className="rounded-lg bg-amber-50 border border-amber-100 p-4">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />
                      <p className="text-xs font-semibold text-amber-800 uppercase tracking-wide">
                        Areas to Review
                      </p>
                    </div>
                    <ul className="space-y-1">
                      {focusAreas.map(({ topic, rate }) => (
                        <li key={topic} className="text-sm text-amber-700 flex items-center justify-between">
                          <span>{topic}</span>
                          <span className="font-semibold tabular-nums text-xs">{rate.toFixed(0)}%</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </CardBody>
        </Card>
      )}

      {/* Faculty Feedback (shown only when available) */}
      {attempt.feedback && (
        <Card>
          <CardHeader>
            <h2 className="text-sm font-semibold text-slate-700">Faculty Guidance</h2>
          </CardHeader>
          <CardBody className="space-y-4">
            {attempt.feedback.remarks && (
              <div>
                <p className="text-xs font-medium text-slate-400 uppercase tracking-wide mb-1">Remarks</p>
                <p className="text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">
                  {attempt.feedback.remarks}
                </p>
              </div>
            )}
            {attempt.feedback.recommendations && (
              <div>
                <p className="text-xs font-medium text-slate-400 uppercase tracking-wide mb-1">Recommendations</p>
                <p className="text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">
                  {attempt.feedback.recommendations}
                </p>
              </div>
            )}
            {attempt.feedback.remediation && (
              <div>
                <p className="text-xs font-medium text-slate-400 uppercase tracking-wide mb-1">Remediation Notes</p>
                <p className="text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">
                  {attempt.feedback.remediation}
                </p>
              </div>
            )}
            <p className="text-xs text-slate-400 pt-1 border-t border-slate-100">
              Added{" "}
              {new Date(attempt.feedback.createdAt).toLocaleDateString("en-PH", {
                year: "numeric",
                month: "long",
                day: "numeric",
              })}
            </p>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
