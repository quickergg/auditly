import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { CardFooter } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { TrendChart } from "@/components/TrendChart";
import { DashboardHeader } from "@/components/DashboardHeader";
import { StatCard } from "@/components/ui/StatCard";
import { AnimatedBar } from "@/components/AnimatedBar";
import { EmptyState } from "@/components/EmptyState";

export default async function StudentDashboard() {
  const user = await getCurrentUser();
  if (!user || user.role !== "STUDENT") redirect("/login");

  const studentId = user.studentId!;
  const attempts = await prisma.examAttempt.findMany({
    where: { studentId, status: "SUBMITTED" },
    include: { exam: { include: { class: true } } },
    orderBy: { enteredAt: "asc" },
  });

  const publishedAttempts = attempts.filter((a) => a.exam.resultsPublished);
  const pendingCount = attempts.length - publishedAttempts.length;

  const passCount = publishedAttempts.filter((a) => a.passed).length;
  const failCount = publishedAttempts.filter((a) => !a.passed).length;
  const overallAvg =
    publishedAttempts.length
      ? publishedAttempts.reduce((s, a) => s + (a.percent ?? 0), 0) / publishedAttempts.length
      : null;

  const latest = publishedAttempts.length ? publishedAttempts[publishedAttempts.length - 1] : null;
  const scoreTrend = publishedAttempts.slice(-10).map((a) => ({
    label: a.exam.title,
    percent: a.percent ?? 0,
    passed: a.passed ?? false,
  }));

  const firstName = user.firstName ?? user.email.split("@")[0];
  const now = new Date();
  const dateLabel = now.toLocaleDateString("en-PH", { weekday: "long", month: "long", day: "numeric" });
  const heroGradient = overallAvg !== null && overallAvg >= 75
    ? "bg-gradient-to-br from-emerald-500 to-emerald-700"
    : "bg-gradient-to-br from-brand-600 to-brand-800";
  const passRatePct = publishedAttempts.length > 0 ? (passCount / publishedAttempts.length) * 100 : 0;

  return (
    <div className="space-y-6">
      <DashboardHeader firstName={firstName} subLine={`${dateLabel} · Your academic performance`} />
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="col-span-2 sm:col-span-1 animate-fade-up" style={{ animationDelay: "80ms" }}>
          <StatCard hero
            href="/student/exams"
            icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>}
            metric={overallAvg !== null ? `${overallAvg.toFixed(1)}%` : "—"}
            label="Overall Average"
            context={publishedAttempts.length > 0 ? `Across ${publishedAttempts.length} published exam${publishedAttempts.length !== 1 ? "s" : ""} · Passing mark: 75%` : "No published results yet"}
            className={heroGradient}
          />
        </div>
        <div className="animate-fade-up" style={{ animationDelay: "120ms" }}>
          <StatCard
            href="/student/exams"
            icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2" /></svg>}
            metric={attempts.length.toString()} label="Exams Taken" context="Total graded (published + pending)" iconColor="navy"
          />
        </div>
        <div className="animate-fade-up" style={{ animationDelay: "160ms" }}>
          <StatCard
            href="/student/exams"
            icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>}
            metric={passCount.toString()} label="Passed"
            context={
                publishedAttempts.length > 0
                  ? `${Math.round(passRatePct)}% pass rate (published results)`
                  : "No published results yet"
              } iconColor="success"
          />
        </div>
        <div className="animate-fade-up" style={{ animationDelay: "200ms" }}>
          <StatCard
            href="/student/exams"
            icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18" strokeWidth="1.8" strokeLinecap="round" /><line x1="6" y1="6" x2="18" y2="18" strokeWidth="1.8" strokeLinecap="round" /></svg>}
            metric={failCount.toString()} label="Failed"
            context={failCount > 0 ? "Review these exams" : "Clean record"}
            iconColor={failCount > 0 ? "brand" : "neutral"}
          />
        </div>
      </div>
      {pendingCount > 0 && (
        <p className="text-xs text-slate-400 text-center">
          {pendingCount} result{pendingCount !== 1 ? "s" : ""} pending faculty release — check back later.
        </p>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="animate-fade-up" style={{ animationDelay: "160ms" }}>
          {latest ? (
            <Card>
              <CardHeader><h2 className="card-title">Latest Result</h2></CardHeader>
              <CardBody>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 dark:text-zinc-100 truncate">{latest.exam.title}</p>
                    <p className="mono-label text-slate-400 mt-0.5">{latest.exam.class.code}{latest.enteredAt ? ` · ${new Date(latest.enteredAt).toLocaleDateString("en-PH", { year: "numeric", month: "short", day: "numeric" })}` : ""}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="metric-hero text-slate-900 dark:text-zinc-100 tabular-nums">{latest.percent?.toFixed(1)}%</span>
                    <Badge variant={latest.passed ? "gold" : "danger"} dot>{latest.passed ? "PASSED" : "FAILED"}</Badge>
                  </div>
                </div>
              </CardBody>
              <CardFooter>
                <Link href={`/student/exams/${latest.id}`} className="text-sm font-medium text-brand-600 hover:text-brand-700 transition-colors">View full result →</Link>
              </CardFooter>
            </Card>
          ) : (
            <Card><CardBody>
              <EmptyState
                icon={<svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2" /></svg>}
                title="No results yet" message="Results appear after your faculty records your scores."
              />
            </CardBody></Card>
          )}
        </div>
        <div className="animate-fade-up" style={{ animationDelay: "200ms" }}>
          <Card>
            <CardHeader><h2 className="card-title">Performance Summary</h2></CardHeader>
            <CardBody>
              {attempts.length === 0 ? (
                <EmptyState
                  icon={<svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" /></svg>}
                  title="No data yet" message="Your pass/fail breakdown will appear here after your first exam."
                />
              ) : (
                <div className="space-y-4">
                  <div>
                    <div className="flex justify-between text-sm mb-2">
                      <span className="font-medium text-slate-700">Pass / Fail Ratio</span>
                      <span className="caption-text">{Math.round(passRatePct)}% pass rate</span>
                    </div>
                    <AnimatedBar percent={passRatePct} colorClass="bg-emerald-500" height="h-3" delay={300} />
                    <div className="flex justify-between mt-1.5 text-xs">
                      <span className="text-emerald-600 font-medium">{passCount} passed</span>
                      <span className="text-red-500 font-medium">{failCount} failed</span>
                    </div>
                  </div>
                </div>
              )}
            </CardBody>
          </Card>
        </div>
      </div>

      {scoreTrend.length > 1 && (
        <div className="animate-fade-up" style={{ animationDelay: "240ms" }}>
          <Card>
            <CardHeader>
              <div>
                <h2 className="card-title">Score Trend</h2>
                <p className="caption-text mt-0.5">Last {scoreTrend.length} published exams · dashed line = 75% passing mark</p>
              </div>
            </CardHeader>
            <CardBody><TrendChart data={scoreTrend} /></CardBody>
          </Card>
        </div>
      )}

      {attempts.length > 0 && (
        <div className="text-center animate-fade-up" style={{ animationDelay: "280ms" }}>
          <Link href="/student/exams" className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-600 hover:text-brand-700 transition-colors">
            View all exam history
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
          </Link>
        </div>
      )}
    </div>
  );
}
