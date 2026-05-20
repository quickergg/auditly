import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";

// Score distribution buckets: 0-49, 50-74, 75-84, 85-100
const BUCKETS = [
  { label: "0–49%", min: 0, max: 49 },
  { label: "50–74%", min: 50, max: 74 },
  { label: "75–84%", min: 75, max: 84 },
  { label: "85–100%", min: 85, max: 100 },
];

export default async function ResultsPage({ params }: { params: { examId: string } }) {
  const user = (await getCurrentUser())!;
  const exam = await prisma.exam.findUnique({
    where: { id: params.examId },
    include: {
      class: true,
      attempts: {
        include: {
          student: true,
          answers: { include: { question: true } },
        },
        orderBy: [{ percent: "desc" }],
      },
    },
  });
  if (!exam) notFound();
  if (exam.class.facultyId !== user.facultyId) redirect("/faculty");

  const submitted = exam.attempts.filter((a) => a.status === "SUBMITTED");
  const passed = submitted.filter((a) => a.passed).length;
  const total = submitted.length;
  const avg =
    total > 0 ? submitted.reduce((s, a) => s + (a.percent ?? 0), 0) / total : 0;

  // Score distribution
  const distribution = BUCKETS.map((b) => ({
    label: b.label,
    count: submitted.filter((a) => {
      const p = a.percent ?? 0;
      return p >= b.min && p <= b.max;
    }).length,
  }));
  const maxCount = Math.max(...distribution.map((d) => d.count), 1);

  // Class-wide topic breakdown
  const topicMap = new Map<string, { correct: number; total: number }>();
  for (const attempt of submitted) {
    for (const ans of attempt.answers) {
      const topic = ans.question.topic ?? "Uncategorised";
      const b = topicMap.get(topic) ?? { correct: 0, total: 0 };
      b.total += 1;
      if (ans.isCorrect) b.correct += 1;
      topicMap.set(topic, b);
    }
  }
  const topicBreakdown = Array.from(topicMap.entries())
    .map(([topic, { correct, total }]) => ({
      topic,
      correct,
      total,
      rate: total > 0 ? (correct / total) * 100 : 0,
    }))
    .sort((a, b) => a.rate - b.rate); // worst first → highlight weaknesses

  const hasTopics = topicBreakdown.some((t) => t.topic !== "Uncategorised");

  return (
    <div className="space-y-4">
      <Link
        href={`/faculty/exams/${exam.id}`}
        className="text-sm text-slate-500 hover:underline"
      >
        ← {exam.title}
      </Link>
      <div className="flex items-start justify-between flex-wrap gap-2">
        <h1 className="text-xl font-semibold">Results — {exam.title}</h1>
        <Link
          href={`/api/exams/${exam.id}/results/export`}
          className="text-xs border border-slate-300 px-3 py-1.5 rounded hover:bg-slate-50 text-slate-600"
        >
          Download CSV
        </Link>
      </div>

      {/* Summary stats */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Card>
          <CardBody>
            <div className="text-sm text-slate-500">Submitted</div>
            <div className="text-2xl font-semibold">{total}</div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div className="text-sm text-slate-500">Pass rate</div>
            <div className="text-2xl font-semibold">
              {total ? Math.round((passed / total) * 100) : 0}%
            </div>
            <div className="text-xs text-slate-500">{passed} of {total}</div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div className="text-sm text-slate-500">Class average</div>
            <div className="text-2xl font-semibold">{avg.toFixed(1)}%</div>
          </CardBody>
        </Card>
      </div>

      {/* Score distribution */}
      {total > 0 && (
        <Card>
          <CardHeader>
            <h2 className="font-medium">Score Distribution</h2>
          </CardHeader>
          <CardBody>
            <div className="flex items-end gap-3 h-24">
              {distribution.map((d) => {
                const heightPct = maxCount > 0 ? (d.count / maxCount) * 100 : 0;
                const isPassBracket = d.label.startsWith("75") || d.label.startsWith("85");
                return (
                  <div key={d.label} className="flex-1 flex flex-col items-center gap-1">
                    <span className="text-xs text-slate-500">{d.count}</span>
                    <div
                      className={`w-full rounded-t transition-all ${
                        isPassBracket ? "bg-green-400" : "bg-red-300"
                      }`}
                      style={{ height: `${Math.max(heightPct, d.count > 0 ? 4 : 0)}%` }}
                    />
                    <span className="text-[10px] text-slate-500 text-center leading-tight">
                      {d.label}
                    </span>
                  </div>
                );
              })}
            </div>
            <p className="text-xs text-slate-400 mt-2">
              Green = passing bracket (≥ {exam.passingPercent}%)
            </p>
          </CardBody>
        </Card>
      )}

      {/* Topic breakdown — only shown when topics are labelled */}
      {total > 0 && topicBreakdown.length > 0 && hasTopics && (
        <Card>
          <CardHeader>
            <h2 className="font-medium">Class Topic Breakdown</h2>
            <p className="text-xs text-slate-400">Sorted by weakness — lowest class correctness first</p>
          </CardHeader>
          <CardBody>
            <div className="space-y-2">
              {topicBreakdown.map(({ topic, correct, total: t, rate }) => (
                <div key={topic}>
                  <div className="flex justify-between text-sm mb-0.5">
                    <span>{topic}</span>
                    <span className="text-slate-500">
                      {correct}/{t} ({rate.toFixed(0)}%)
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        rate >= 75 ? "bg-green-400" : rate >= 50 ? "bg-yellow-400" : "bg-red-400"
                      }`}
                      style={{ width: `${rate}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
            {topicBreakdown.length >= 2 && (
              <div className="mt-3 flex gap-4 text-xs">
                <span className="text-red-500 font-medium">
                  Weakest topic: {topicBreakdown[0].topic} ({topicBreakdown[0].rate.toFixed(0)}%)
                </span>
                <span className="text-green-600 font-medium">
                  Strongest topic: {topicBreakdown[topicBreakdown.length - 1].topic} (
                  {topicBreakdown[topicBreakdown.length - 1].rate.toFixed(0)}%)
                </span>
              </div>
            )}
          </CardBody>
        </Card>
      )}

      {/* Rank table */}
      <Card>
        <CardHeader>
          <h2 className="font-medium">Submissions</h2>
        </CardHeader>
        <CardBody>
          {submitted.length === 0 ? (
            <p className="text-sm text-slate-500">No submissions yet.</p>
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
                  {submitted.map((a, i) => (
                    <TR key={a.id}>
                      <TD>{i + 1}</TD>
                      <TD>{a.student.studentNumber}</TD>
                      <TD>
                        <Link
                          href={`/faculty/attempts/${a.id}`}
                          className="hover:underline"
                        >
                          {a.student.lastName}, {a.student.firstName}
                        </Link>
                      </TD>
                      <TD>
                        {a.score}/{exam.totalItems}
                      </TD>
                      <TD>{a.percent?.toFixed(1)}%</TD>
                      <TD>
                        <span
                          className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                            a.passed
                              ? "bg-green-100 text-green-800"
                              : "bg-red-100 text-red-800"
                          }`}
                        >
                          {a.passed ? "PASS" : "FAIL"}
                        </span>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
