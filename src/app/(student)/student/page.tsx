import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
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

  const unreadCount = await prisma.notification.count({
    where: { userId: user.id, readAt: null },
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

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h1 className="text-xl font-semibold">
            Welcome, {user.firstName ?? user.email}
          </h1>
          <p className="text-sm text-slate-500">Student Dashboard</p>
        </div>
        {unreadCount > 0 && (
          <Link
            href="/student/notifications"
            className="flex items-center gap-1.5 text-sm text-blue-600 border border-blue-200 px-3 py-1.5 rounded-full hover:bg-blue-50"
          >
            <span className="inline-flex items-center justify-center w-5 h-5 bg-blue-600 text-white text-xs rounded-full">
              {unreadCount}
            </span>
            Notifications
          </Link>
        )}
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card>
          <CardBody>
            <div className="text-xs text-slate-500">Overall Average</div>
            <div className="text-2xl font-bold">
              {overallAvg !== null ? `${overallAvg.toFixed(1)}%` : "—"}
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div className="text-xs text-slate-500">Exams Taken</div>
            <div className="text-2xl font-bold">{attempts.length}</div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div className="text-xs text-slate-500">Passed</div>
            <div className="text-2xl font-bold text-green-600">{passCount}</div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div className="text-xs text-slate-500">Failed</div>
            <div className="text-2xl font-bold text-red-500">{failCount}</div>
          </CardBody>
        </Card>
      </div>

      {/* Latest exam */}
      {latest ? (
        <Card>
          <CardHeader>
            <h2 className="font-medium">Latest Result</h2>
          </CardHeader>
          <CardBody>
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div>
                <p className="font-medium">{latest.exam.title}</p>
                <p className="text-xs text-slate-500">
                  {latest.exam.class.code}
                  {latest.enteredAt
                    ? ` · ${new Date(latest.enteredAt).toLocaleDateString("en-PH", {
                        year: "numeric",
                        month: "short",
                        day: "numeric",
                      })}`
                    : ""}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-lg font-bold">{latest.percent?.toFixed(1)}%</span>
                <span
                  className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                    latest.passed
                      ? "bg-green-100 text-green-800"
                      : "bg-red-100 text-red-800"
                  }`}
                >
                  {latest.passed ? "PASS" : "FAIL"}
                </span>
                <Link
                  href={`/student/exams/${latest.id}`}
                  className="text-xs text-blue-600 hover:underline"
                >
                  View →
                </Link>
              </div>
            </div>
          </CardBody>
        </Card>
      ) : (
        <Card>
          <CardBody>
            <p className="text-sm text-slate-500 text-center py-6">
              No exam results yet. Results will appear here once your faculty submits your scores.
            </p>
          </CardBody>
        </Card>
      )}

      {/* Score trend chart */}
      {scoreTrend.length > 1 && (
        <Card>
          <CardHeader>
            <h2 className="font-medium">Score Trend</h2>
            <p className="text-xs text-slate-400">
              Last {scoreTrend.length} exams · dashed line = 75% passing mark
            </p>
          </CardHeader>
          <CardBody>
            <TrendChart data={scoreTrend} />
          </CardBody>
        </Card>
      )}

      <Link
        href="/student/exams"
        className="block text-center text-sm text-blue-600 hover:underline"
      >
        View all exam history →
      </Link>
    </div>
  );
}
