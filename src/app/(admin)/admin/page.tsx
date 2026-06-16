import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";
import { DashboardHeader } from "@/components/DashboardHeader";
import { StatCard } from "@/components/ui/StatCard";
import { AnimatedBar } from "@/components/AnimatedBar";
import { EmptyState } from "@/components/EmptyState";
import { YearSwitcher } from "./YearSwitcher";

// ── Trend chart ───────────────────────────────────────────────

type TrendPoint = { label: string; passRate: number | null; failRate: number | null };

function PassRateTrendChart({ points }: { points: TrendPoint[] }) {
  const L = 38, R = 428, T = 18, B = 122;
  const W = R - L, H = B - T;

  if (points.length === 0) {
    return <p className="text-sm text-slate-400 dark:text-zinc-500 py-2">No yearly data yet — publish results to populate this chart.</p>;
  }

  function xPos(i: number) {
    return points.length === 1 ? L + W / 2 : L + (i / (points.length - 1)) * W;
  }
  function yPos(val: number) {
    return B - (val / 100) * H;
  }

  const plotted = points.map((p, i) => ({
    x: xPos(i),
    passY: p.passRate !== null ? yPos(p.passRate) : null,
    failY: p.failRate !== null ? yPos(p.failRate) : null,
    passRate: p.passRate,
    failRate: p.failRate,
    short: p.label.replace(/20(\d{2})[–\-]20(\d{2})/, "$1-$2"),
  }));

  const passPolyline = plotted.filter((p) => p.passY !== null).map((p) => `${p.x},${p.passY}`).join(" ");
  const failPolyline = plotted.filter((p) => p.failY !== null).map((p) => `${p.x},${p.failY}`).join(" ");

  return (
    <div>
      <svg viewBox="0 0 440 152" width="100%" height="152">
        {([0, 25, 50, 75, 100] as const).map((v) => (
          <g key={v}>
            <line x1={L} y1={yPos(v)} x2={R} y2={yPos(v)} className="stroke-slate-200 dark:stroke-zinc-700" strokeWidth="0.75" />
            <text x={L - 4} y={yPos(v) + 3.5} textAnchor="end" fontSize="9" className="fill-slate-400 dark:fill-zinc-500">{v}%</text>
          </g>
        ))}
        {plotted.filter((p) => p.failY !== null).length >= 2 && (
          <polyline points={failPolyline} fill="none" stroke="#f87171" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        )}
        {plotted.filter((p) => p.passY !== null).length >= 2 && (
          <polyline points={passPolyline} fill="none" stroke="#10b981" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        )}
        {plotted.map((p, i) => (
          <g key={i}>
            {p.passY !== null && (
              <>
                <circle cx={p.x} cy={p.passY} r="3.5" fill="#10b981" />
                <text x={p.x} y={p.passY - 7} textAnchor="middle" fontSize="8.5" fill="#059669" fontWeight="600">{p.passRate}%</text>
              </>
            )}
            {p.failY !== null && <circle cx={p.x} cy={p.failY} r="3.5" fill="#f87171" />}
          </g>
        ))}
        {plotted.map((p, i) => (
          <text key={i} x={p.x} y={B + 18} textAnchor="middle" fontSize="9" className="fill-slate-400 dark:fill-zinc-500">{p.short}</text>
        ))}
      </svg>
      <div className="flex items-center gap-4 mt-1">
        <div className="flex items-center gap-1.5">
          <span className="inline-block w-5 h-0.5 rounded-full bg-emerald-500" />
          <span className="text-xs text-slate-500 dark:text-zinc-400">Pass Rate</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="inline-block w-5 h-0.5 rounded-full bg-red-400" />
          <span className="text-xs text-slate-500 dark:text-zinc-400">Fail Rate</span>
        </div>
      </div>
    </div>
  );
}

// ── Helpers ───────────────────────────────────────────────────

function relativeTime(date: Date): string {
  const diff = Date.now() - date.getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

// ── Page ─────────────────────────────────────────────────────

export default async function AdminDashboard({
  searchParams,
}: {
  searchParams: { ay?: string };
}) {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") redirect("/login");

  // Fetch all academic years upfront to resolve the default filter
  const academicYears = await prisma.academicYear.findMany({
    select: { label: true, isActive: true },
    orderBy: { startsOn: "desc" },
  });
  const activeYear = academicYears.find((y) => y.isActive) ?? null;

  // "all" or a specific year label — defaults to the active year
  const ay = searchParams.ay ?? (activeYear?.label ?? "all");
  const isFiltered = ay !== "all";

  // Reusable Prisma where-clause fragments keyed by relation depth
  const clyw = isFiltered ? { academicYear: { label: ay } } : {};                        // class level
  const exyw = isFiltered ? { class: { academicYear: { label: ay } } } : {};             // exam level
  const atyw = isFiltered ? { exam: { class: { academicYear: { label: ay } } } } : {};   // attempt level

  const [
    facultyCount,
    studentCount,
    classCount,
    examCount,
    pendingCount,
    publishedAttemptsCount,
    publishedPassingTotal,
    publishedPassingPassed,
    submittedAttempts,
    examGroups,
    allClasses,
    examsWithNoQuestions,
    classesWithNoExams,
    recentSubmissions,
    yearlyData,
    recentActivity,       // ← new
  ] = await Promise.all([
    // Counts scoped to the selected year
    prisma.facultyProfile.count({
      where: isFiltered ? { classes: { some: clyw } } : {},
    }),
    prisma.studentProfile.count({
      where: isFiltered ? { enrollments: { some: { class: clyw } } } : {},
    }),
    prisma.class.count({ where: clyw }),
    prisma.exam.count({ where: exyw }),
    prisma.examAttempt.count({ where: { status: "SUBMITTED", ...atyw } }),

    // Published Results: attempts whose results are student-visible
    prisma.examAttempt.count({
      where: { status: "SUBMITTED", exam: { resultsPublished: true, ...exyw } },
    }),

    // Global passing rate — total submitted attempts with a recorded percent
    prisma.examAttempt.count({
      where: { status: "SUBMITTED", percent: { not: null }, ...atyw },
    }),

    // Global passing rate — how many of those passed
    prisma.examAttempt.count({
      where: { status: "SUBMITTED", percent: { not: null }, passed: true, ...atyw },
    }),

    // Shared base for histograms — loaded once, derived twice
    prisma.examAttempt.findMany({
      where: { status: "SUBMITTED", percent: { not: null }, ...atyw },
      select: { percent: true, passed: true },
    }),

    // Exam status breakdown
    prisma.exam.groupBy({ by: ["status"], where: exyw, _count: { _all: true } }),

    // Faculty activity — classes and their exam counts
    prisma.class.findMany({
      where: clyw,
      select: {
        faculty: { select: { id: true, firstName: true, lastName: true } },
        _count: { select: { exams: true } },
      },
    }),

    // Spotlight issues
    prisma.exam.count({ where: { status: "PUBLISHED", questions: { none: {} }, ...exyw } }),
    prisma.class.count({ where: { exams: { none: {} }, ...clyw } }),

    // Recent submissions
    prisma.examAttempt.findMany({
      where: { status: "SUBMITTED", ...atyw },
      orderBy: { enteredAt: "desc" },
      take: 5,
      select: {
        id: true,
        percent: true,
        enteredAt: true,
        student: { select: { firstName: true, lastName: true } },
        exam: { select: { title: true, class: { select: { code: true } } } },
      },
    }),

    // Yearly trend — always fetched; only rendered when ay === "all"
    prisma.academicYear.findMany({
      select: {
        label: true,
        startsOn: true,
        classes: {
          select: {
            exams: {
              where: { resultsPublished: true },
              select: {
                attempts: {
                  where: { status: "SUBMITTED", percent: { not: null } },
                  select: { passed: true },
                },
              },
            },
          },
        },
      },
      orderBy: { startsOn: "asc" },
    }),

    // Recent admin/faculty activity — system-wide, not filtered by academic year
    prisma.auditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 10,
      select: {
        id:         true,
        actorEmail: true,
        actorRole:  true,
        action:     true,
        entityType: true,
        entityId:   true,
        metadata:   true,
        createdAt:  true,
      },
    }),
  ]);

  // ── Derived values ───────────────────────────────────────────

  const facultyActivityMap = new Map<string, { id: string; name: string; exams: number }>();
  for (const cls of allClasses) {
    const fac = cls.faculty;
    const entry = facultyActivityMap.get(fac.id) ?? { id: fac.id, name: `${fac.firstName} ${fac.lastName}`, exams: 0 };
    entry.exams += cls._count.exams;
    facultyActivityMap.set(fac.id, entry);
  }
  const facultyActivity = Array.from(facultyActivityMap.values()).sort((a, b) => b.exams - a.exams);

  const statusMap = Object.fromEntries(examGroups.map((g) => [g.status, g._count._all]));
  const draftCount     = statusMap["DRAFT"]     ?? 0;
  const publishedCount = statusMap["PUBLISHED"] ?? 0;
  const closedCount    = statusMap["CLOSED"]    ?? 0;
  const maxStatusCount = Math.max(draftCount, publishedCount, closedCount, 1);

  const publishedPassingRate =
    publishedPassingTotal === 0 ? null : Math.round((publishedPassingPassed / publishedPassingTotal) * 100);

  const pfPassCount = submittedAttempts.filter((a) => a.passed === true).length;
  const pfFailCount = submittedAttempts.filter((a) => a.passed === false).length;

  const scoreBands = [
    { label: "0–20%",   min: 0,  max: 20  },
    { label: "21–40%",  min: 21, max: 40  },
    { label: "41–60%",  min: 41, max: 60  },
    { label: "61–80%",  min: 61, max: 80  },
    { label: "81–100%", min: 81, max: 100 },
  ].map(({ label, min, max }) => ({
    label,
    count: submittedAttempts.filter((a) => (a.percent ?? 0) >= min && (a.percent ?? 0) <= max).length,
  }));
  const maxBandCount = Math.max(...scoreBands.map((b) => b.count), 1);

  const trendPoints = yearlyData
    .map((yr) => {
      const attempts = yr.classes.flatMap((c) => c.exams.flatMap((e) => e.attempts));
      const total = attempts.length;
      const passCount = attempts.filter((a) => a.passed === true).length;
      return {
        label: yr.label,
        passRate: total === 0 ? null : Math.round((passCount / total) * 100),
        failRate: total === 0 ? null : Math.round(((total - passCount) / total) * 100),
        total,
      };
    })
    .filter((pt) => pt.total > 0);

  const firstName = user.firstName ?? user.email.split("@")[0];
  const now = new Date();
  const dateLabel = now.toLocaleDateString("en-PH", { weekday: "long", month: "long", day: "numeric" });
  const subLine = isFiltered
    ? `${dateLabel} · Viewing ${ay}`
    : `${dateLabel}${activeYear ? ` · ${activeYear.label} Active` : ""}`;

  // ── Audit log helpers ────────────────────────────────────────

  const ACTION_LABEL: Record<string, string> = {
    RESULT_PUBLISHED:  "published results",
    QUESTIONS_SAVED:   "saved questions",
    EXPORT_DOWNLOADED: "downloaded",
  };

  function parseMeta(raw: string | null): Record<string, unknown> {
    if (!raw) return {};
    try { return JSON.parse(raw) as Record<string, unknown>; } catch { return {}; }
  }

  function activityTarget(log: {
    action: string; entityType: string; entityId: string; metadata: string | null;
  }): string {
    const meta = parseMeta(log.metadata);
    if ((log.action === "RESULT_PUBLISHED" || log.action === "QUESTIONS_SAVED") && meta.examTitle) {
      return `"${meta.examTitle as string}"`;
    }
    if (log.action === "EXPORT_DOWNLOADED") return `${log.entityId} CSV`;
    return `${log.entityType} ${log.entityId.slice(0, 8)}`;
  }

  // ── JSX ─────────────────────────────────────────────────────

  return (
    <div className="space-y-6">

      {/* Header + Year Switcher */}
      <div className="flex items-start justify-between gap-4">
        <DashboardHeader firstName={firstName} subLine={subLine} />
        <div className="pt-1 shrink-0">
          <YearSwitcher years={academicYears} selected={ay} />
        </div>
      </div>

      {/* KPI cards — 1 col mobile / 2 col tablet / 4 col desktop */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">

        <div className="animate-fade-up" style={{ animationDelay: "80ms" }}>
          <StatCard
            hero
            href="/admin/users"
            icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" /><circle cx="9" cy="7" r="4" strokeWidth="1.8" /><path strokeLinecap="round" strokeWidth="1.8" d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" /></svg>}
            metric={studentCount.toString()}
            label="Total Students"
            context={`${facultyCount} faculty · ${classCount} classes`}
            className="bg-gradient-to-br from-navy-600 to-navy-800 dark:from-zinc-700 dark:to-zinc-900"
          />
        </div>

        <div className="animate-fade-up" style={{ animationDelay: "120ms" }}>
          <StatCard
            href="/admin/users"
            icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" /></svg>}
            metric={facultyCount.toString()}
            label="Faculty"
            context="Active instructors"
            iconColor="brand"
          />
        </div>

        <div className="animate-fade-up" style={{ animationDelay: "160ms" }}>
          <StatCard
            icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" /></svg>}
            metric={classCount.toString()}
            label="Classes"
            context="Across all faculty"
            iconColor="navy"
          />
        </div>

        <div className="animate-fade-up" style={{ animationDelay: "200ms" }}>
          <StatCard
            icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>}
            metric={examCount.toString()}
            label="Exams"
            context={`${draftCount} draft · ${publishedCount} published · ${closedCount} closed`}
            iconColor="neutral"
          />
        </div>

        <div className="animate-fade-up" style={{ animationDelay: "240ms" }}>
          <StatCard
            icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>}
            metric={pendingCount.toString()}
            label="Submitted"
            context="Total attempt submissions"
            iconColor="success"
          />
        </div>

        <div className="animate-fade-up" style={{ animationDelay: "280ms" }}>
          <StatCard
            icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>}
            metric={publishedAttemptsCount.toString()}
            label="Published Results"
            context="Results visible to students"
            iconColor="brand"
          />
        </div>

        <div className="animate-fade-up" style={{ animationDelay: "320ms" }}>
          <StatCard
            icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>}
            metric={publishedPassingRate != null ? `${publishedPassingRate}%` : "—"}
            label="Passing Rate"
            context="Of all submitted attempts"
            iconColor="success"
          />
        </div>

      </div>

      {/* Charts — trend only shown for "All Years" */}
      <div className={`grid grid-cols-1 ${!isFiltered ? "sm:grid-cols-2" : ""} gap-4 animate-fade-up`} style={{ animationDelay: "300ms" }}>

        {!isFiltered && (
          <Card>
            <CardHeader><h2 className="card-title">Pass Rate Trend</h2></CardHeader>
            <CardBody><PassRateTrendChart points={trendPoints} /></CardBody>
          </Card>
        )}

        <Card>
          <CardHeader><h2 className="card-title">Score Distribution</h2></CardHeader>
          <CardBody>
            {submittedAttempts.length === 0 ? (
              <p className="text-sm text-slate-400 py-2">No results recorded yet.</p>
            ) : (
              <div className="space-y-3">
                {scoreBands.map(({ label, count }, i) => (
                  <div key={label} className="flex items-center gap-2">
                    <span className="w-14 text-xs text-slate-500 dark:text-zinc-400 shrink-0">{label}</span>
                    <AnimatedBar percent={(count / maxBandCount) * 100} colorClass="bg-brand-500" height="h-3" delay={400 + i * 60} className="flex-1" />
                    <span className="w-8 text-right text-xs tabular-nums text-slate-400 shrink-0">({count})</span>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>

      </div>

      {/* Recent Submissions */}
      <div className="animate-fade-up" style={{ animationDelay: "280ms" }}>
        <Card>
          <CardHeader><h2 className="card-title">Recent Submissions</h2></CardHeader>
          <CardBody className="p-0">
            {recentSubmissions.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  icon={<svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2" /></svg>}
                  title="No submissions yet"
                  message="Submissions will appear here once students complete exams."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <THead><TR><TH>Student</TH><TH>Exam</TH><TH>Score</TH><TH>When</TH></TR></THead>
                  <TBody>
                    {recentSubmissions.map((a) => (
                      <TR key={a.id}>
                        <TD><span className="font-medium">{a.student.lastName}, {a.student.firstName}</span></TD>
                        <TD><span className="text-slate-500 dark:text-zinc-400">{a.exam.class.code} · {a.exam.title}</span></TD>
                        <TD><span className="font-semibold tabular-nums text-slate-800 dark:text-zinc-100">{a.percent != null ? `${Math.round(a.percent)}%` : "—"}</span></TD>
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

      {/* Recent Activity */}
      <div className="animate-fade-up" style={{ animationDelay: "320ms" }}>
        <Card>
          <CardHeader><h2 className="card-title">Recent Activity</h2></CardHeader>
          <CardBody className="p-0">
            {recentActivity.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  icon={
                    <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" />
                    </svg>
                  }
                  title="No activity yet"
                  message="System actions appear here once faculty and admins interact with the platform."
                />
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-zinc-800">
                {recentActivity.map((log) => (
                  <li key={log.id} className="flex items-start gap-3 px-5 py-3">
                    <div className="w-7 h-7 rounded-full bg-slate-100 dark:bg-zinc-800 flex items-center justify-center shrink-0 mt-0.5 select-none">
                      <span className="text-[9px] font-bold text-slate-500 dark:text-zinc-400">
                        {log.actorRole === "ADMIN" ? "AD" : "FC"}
                      </span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-slate-700 dark:text-zinc-200">
                        <span className="font-medium">{log.actorEmail.split("@")[0]}</span>
                        {" "}{ACTION_LABEL[log.action] ?? log.action.toLowerCase().replace(/_/g, " ")}
                        {" "}<span className="text-slate-500 dark:text-zinc-400">{activityTarget(log)}</span>
                      </p>
                      <p className="caption-text mt-0.5">{relativeTime(log.createdAt)}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
      </div>

      {/* Faculty Activity + Exam Status + Spotlight Issues */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">

        <div className="animate-fade-up" style={{ animationDelay: "160ms" }}>
          <Card>
            <CardHeader><h2 className="card-title">Exam Status</h2></CardHeader>
            <CardBody className="space-y-3">
              {([
                { label: "Draft",     count: draftCount,     colorClass: "bg-slate-400" },
                { label: "Published", count: publishedCount, colorClass: "bg-brand-600" },
                { label: "Closed",    count: closedCount,    colorClass: "bg-emerald-500" },
              ] as const).map(({ label, count, colorClass }, i) => (
                <div key={label} className="flex items-center gap-2">
                  <span className="w-16 text-right text-xs text-slate-500 dark:text-zinc-400 shrink-0">{label}</span>
                  <AnimatedBar percent={maxStatusCount > 0 ? (count / maxStatusCount) * 100 : 0} colorClass={colorClass} height="h-3" delay={400 + i * 100} className="flex-1" />
                  <span className="w-6 text-xs tabular-nums text-slate-600 dark:text-zinc-300 shrink-0">{count}</span>
                </div>
              ))}
            </CardBody>
          </Card>
        </div>

        <div className="animate-fade-up" style={{ animationDelay: "200ms" }}>
          <Card>
            <CardHeader><h2 className="card-title">Faculty Activity</h2></CardHeader>
            <CardBody>
              {facultyActivity.length === 0 ? (
                <EmptyState
                  icon={<svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" /></svg>}
                  title="No faculty yet"
                  message="Add faculty accounts to see activity."
                />
              ) : (
                <div className="space-y-3">
                  {facultyActivity.slice(0, 5).map((f) => {
                    const maxExams = Math.max(...facultyActivity.map((x) => x.exams), 1);
                    return (
                      <div key={f.id} className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-full bg-navy-600 text-white text-xs font-semibold flex items-center justify-center shrink-0 select-none">
                          {f.name.split(" ").map((n: string) => n[0]).join("").slice(0, 2).toUpperCase()}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="text-sm text-slate-700 dark:text-zinc-200 truncate">{f.name}</div>
                          <AnimatedBar percent={(f.exams / maxExams) * 100} colorClass="bg-brand-500" height="h-1.5" delay={300} />
                        </div>
                        <span className="caption-text shrink-0">{f.exams}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardBody>
          </Card>
        </div>

        <div className="animate-fade-up" style={{ animationDelay: "240ms" }}>
          <Card className={examsWithNoQuestions > 0 || classesWithNoExams > 0 ? "border-l-4 border-l-red-400" : ""}>
            <CardHeader><h2 className="card-title">Spotlight Issues</h2></CardHeader>
            <CardBody>
              {examsWithNoQuestions === 0 && classesWithNoExams === 0 ? (
                <EmptyState
                  icon={<svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>}
                  title="No issues found"
                  message="System health is good."
                />
              ) : (
                <div className="space-y-2">
                  {examsWithNoQuestions > 0 && (
                    <div className="flex items-center justify-between text-sm py-1">
                      <span className="text-slate-700 dark:text-zinc-200">Exams with no questions</span>
                      <Badge variant="danger">{examsWithNoQuestions}</Badge>
                    </div>
                  )}
                  {classesWithNoExams > 0 && (
                    <div className="flex items-center justify-between text-sm py-1">
                      <span className="text-slate-700 dark:text-zinc-200">Classes with no exams</span>
                      <Badge variant="warning">{classesWithNoExams}</Badge>
                    </div>
                  )}
                </div>
              )}
            </CardBody>
          </Card>
        </div>

      </div>
    </div>
  );
}
