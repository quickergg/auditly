import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { TrendChart } from "@/components/TrendChart";

export default async function StudentDashboard() {
  const user = await getCurrentUser();
  if (!user || user.role !== "STUDENT") redirect("/login");

  const studentId = user.studentId!;
  const attempts = await prisma.examAttempt.findMany({
    where: { studentId, status: "SUBMITTED" },
    include: { exam: { include: { class: true } } },
    orderBy: { enteredAt: "asc" },
  });

  const passCount = attempts.filter((a) => a.passed).length;
  const failCount = attempts.filter((a) => !a.passed).length;
  const overallAvg =
    attempts.length
      ? attempts.reduce((s, a) => s + (a.percent ?? 0), 0) / attempts.length
      : null;

  const latest = attempts.length ? attempts[attempts.length - 1] : null;
  const scoreTrend = attempts.slice(-10).map((a) => ({
    label: a.exam.title,
    percent: a.percent ?? 0,
    passed: a.passed ?? false,
  }));

  const stats = [
    {
      label: "Overall Average",
      value: overallAvg !== null ? `${overallAvg.toFixed(1)}%` : "—",
      color: overallAvg !== null && overallAvg >= 75 ? "text-green-600" : "text-slate-900",
    },
    { label: "Exams Taken", value: attempts.length.toString(), color: "text-slate-900" },
    { label: "Passed", value: passCount.toString(), color: "text-green-600" },
    { label: "Failed", value: failCount.toString(), color: failCount > 0 ? "text-red-500" : "text-slate-400" },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="page-title">
          Welcome back, {user.firstName ?? user.email.split("@")[0]}
        </h1>
        <p className="body-text mt-1">Here's your academic performance overview.</p>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-xl bg-white shadow-card p-5">
            <p className="text-xs font-medium text-slate-400 uppercase tracking-wide mb-2">{s.label}</p>
            <p className={`text-3xl font-bold tabular-nums ${s.color}`}>{s.value}</p>
          </div>
        ))}
      </div>

      {/* Latest result */}
      {latest ? (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-700">Latest Result</h2>
              <Link href={`/student/exams/${latest.id}`} className="text-xs text-indigo-600 hover:underline font-medium">
                View full result →
              </Link>
            </div>
          </CardHeader>
          <CardBody>
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div>
                <p className="font-semibold text-slate-900">{latest.exam.title}</p>
                <p className="text-xs text-slate-400 mt-0.5">
                  {latest.exam.class.code}
                  {latest.enteredAt
                    ? ` · ${new Date(latest.enteredAt).toLocaleDateString("en-PH", {
                        year: "numeric", month: "short", day: "numeric",
                      })}`
                    : ""}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-2xl font-bold text-slate-900 tabular-nums">
                  {latest.percent?.toFixed(1)}%
                </span>
                <Badge variant={latest.passed ? "success" : "danger"}>
                  {latest.passed ? "PASSED" : "FAILED"}
                </Badge>
              </div>
            </div>
          </CardBody>
        </Card>
      ) : (
        <div className="rounded-xl bg-white shadow-card p-10 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100">
            <svg className="h-6 w-6 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
            </svg>
          </div>
          <p className="text-sm font-medium text-slate-600">No results yet</p>
          <p className="text-xs text-slate-400 mt-1">Results will appear once your faculty submits your scores.</p>
        </div>
      )}

      {/* Score trend */}
      {scoreTrend.length > 1 && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-700">Score Trend</h2>
                <p className="text-xs text-slate-400 mt-0.5">Last {scoreTrend.length} exams · dashed line = 75% passing mark</p>
              </div>
            </div>
          </CardHeader>
          <CardBody>
            <TrendChart data={scoreTrend} />
          </CardBody>
        </Card>
      )}

      {/* View all link */}
      {attempts.length > 0 && (
        <div className="text-center">
          <Link
            href="/student/exams"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-600 hover:text-indigo-800 transition-colors"
          >
            View all exam history
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
          </Link>
        </div>
      )}
    </div>
  );
}
