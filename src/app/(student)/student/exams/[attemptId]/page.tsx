import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";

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

  // Topic breakdown
  const topicMap = new Map<string, { correct: number; total: number }>();
  for (const ans of attempt.answers) {
    const topic = ans.question.topic ?? "Uncategorised";
    const b = topicMap.get(topic) ?? { correct: 0, total: 0 };
    b.total += 1;
    if (ans.isCorrect) b.correct += 1;
    topicMap.set(topic, b);
  }
  const topicBreakdown = Array.from(topicMap.entries())
    .map(([topic, { correct, total }]) => ({ topic, correct, total }))
    .sort((a, b) => b.correct / b.total - a.correct / a.total);

  const pct = attempt.percent ?? 0;
  const isPassed = attempt.passed ?? false;

  return (
    <div className="space-y-4">
      <Link href="/student/exams" className="text-sm text-slate-500 hover:underline">
        ← Exam History
      </Link>

      <div className="flex items-start justify-between flex-wrap gap-2">
        <div>
          <h1 className="text-xl font-semibold">{attempt.exam.title}</h1>
          <p className="text-sm text-slate-500">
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
          className="text-xs text-blue-600 border border-blue-200 px-3 py-1.5 rounded hover:bg-blue-50"
        >
          Print / Export
        </Link>
      </div>

      {/* Score summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card>
          <CardBody>
            <div className="text-xs text-slate-500">Score</div>
            <div className="text-2xl font-bold">
              {attempt.score}
              <span className="text-sm font-normal text-slate-400">/{attempt.exam.totalItems}</span>
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div className="text-xs text-slate-500">Percentage</div>
            <div className="text-2xl font-bold">{pct.toFixed(1)}%</div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div className="text-xs text-slate-500">Passing mark</div>
            <div className="text-2xl font-bold">{attempt.exam.passingPercent}%</div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div className="text-xs text-slate-500">Result</div>
            <div className={`text-xl font-bold ${isPassed ? "text-green-600" : "text-red-600"}`}>
              {isPassed ? "PASS" : "FAIL"}
            </div>
          </CardBody>
        </Card>
      </div>

      {/* Topic breakdown */}
      {topicBreakdown.length > 0 && (
        <Card>
          <CardHeader>
            <h2 className="font-medium">Topic Breakdown</h2>
          </CardHeader>
          <CardBody>
            <div className="space-y-2">
              {topicBreakdown.map(({ topic, correct, total }) => {
                const rate = total > 0 ? (correct / total) * 100 : 0;
                return (
                  <div key={topic}>
                    <div className="flex justify-between text-sm mb-0.5">
                      <span>{topic}</span>
                      <span className="text-slate-500">
                        {correct}/{total} ({rate.toFixed(0)}%)
                      </span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          rate >= 75
                            ? "bg-green-400"
                            : rate >= 50
                            ? "bg-yellow-400"
                            : "bg-red-400"
                        }`}
                        style={{ width: `${rate}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
            {topicBreakdown.length > 1 && (
              <div className="mt-3 flex gap-4 text-xs">
                <span className="text-green-600 font-medium">
                  Strongest: {topicBreakdown[0].topic}
                </span>
                <span className="text-red-500 font-medium">
                  Weakest: {topicBreakdown[topicBreakdown.length - 1].topic}
                </span>
              </div>
            )}
          </CardBody>
        </Card>
      )}

      {/* Answer grid — shows correct/wrong but NOT the answer key */}
      <Card>
        <CardHeader>
          <h2 className="font-medium">Question Breakdown</h2>
        </CardHeader>
        <CardBody>
          <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
            {attempt.answers.map((a) => (
              <div
                key={a.id}
                title={`Q${a.question.number}: answered ${a.chosen ?? "—"}`}
                className={`aspect-square flex flex-col items-center justify-center rounded text-xs font-medium border ${
                  a.isCorrect
                    ? "bg-green-50 border-green-200 text-green-700"
                    : a.chosen
                    ? "bg-red-50 border-red-200 text-red-700"
                    : "bg-slate-50 border-slate-200 text-slate-400"
                }`}
              >
                <div className="text-[10px] text-slate-400 leading-none">{a.question.number}</div>
                <div className="leading-none mt-0.5">{a.chosen ?? "—"}</div>
              </div>
            ))}
          </div>
          <div className="mt-3 flex gap-4 text-xs text-slate-500">
            <span>
              <span className="inline-block w-3 h-3 rounded bg-green-200 mr-1" />
              Correct
            </span>
            <span>
              <span className="inline-block w-3 h-3 rounded bg-red-200 mr-1" />
              Wrong
            </span>
            <span>
              <span className="inline-block w-3 h-3 rounded bg-slate-200 mr-1" />
              Blank
            </span>
          </div>
        </CardBody>
      </Card>

      {/* Faculty feedback (shown only when available) */}
      {attempt.feedback && (
        <Card>
          <CardHeader>
            <h2 className="font-medium">Faculty Feedback</h2>
          </CardHeader>
          <CardBody className="space-y-3">
            {attempt.feedback.remarks && (
              <div>
                <div className="text-xs font-medium text-slate-500 uppercase tracking-wide mb-1">
                  Remarks
                </div>
                <p className="text-sm text-slate-700 whitespace-pre-wrap">
                  {attempt.feedback.remarks}
                </p>
              </div>
            )}
            {attempt.feedback.recommendations && (
              <div>
                <div className="text-xs font-medium text-slate-500 uppercase tracking-wide mb-1">
                  Recommendations
                </div>
                <p className="text-sm text-slate-700 whitespace-pre-wrap">
                  {attempt.feedback.recommendations}
                </p>
              </div>
            )}
            {attempt.feedback.remediation && (
              <div>
                <div className="text-xs font-medium text-slate-500 uppercase tracking-wide mb-1">
                  Remediation Notes
                </div>
                <p className="text-sm text-slate-700 whitespace-pre-wrap">
                  {attempt.feedback.remediation}
                </p>
              </div>
            )}
            <p className="text-xs text-slate-400">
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
