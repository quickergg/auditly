import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader, CardFooter } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";
import { DashboardHeader } from "@/components/DashboardHeader";
import { StatCard } from "@/components/ui/StatCard";
import { AnimatedBar } from "@/components/AnimatedBar";
import { EmptyState } from "@/components/EmptyState";

function relativeTime(date: Date): string {
  const diff = Date.now() - date.getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export default async function AdminDashboard() {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") redirect("/login");

  const [
    facultyCount,
    studentCount,
    classCount,
    examCount,
    pendingCount,
    activeYear,
    examGroups,
    allClasses,
    examsWithNoQuestions,
    classesWithNoExams,
    recentSubmissions,
  ] = await Promise.all([
    prisma.user.count({ where: { role: "FACULTY" } }),
    prisma.user.count({ where: { role: "STUDENT" } }),
    prisma.class.count(),
    prisma.exam.count(),
    prisma.examAttempt.count({ where: { status: "SUBMITTED" } }),
    prisma.academicYear.findFirst({ where: { isActive: true } }),
    prisma.exam.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.class.findMany({
      select: {
        faculty: { select: { id: true, firstName: true, lastName: true } },
        _count: { select: { exams: true } },
      },
    }),
    prisma.exam.count({ where: { status: "PUBLISHED", questions: { none: {} } } }),
    prisma.class.count({ where: { exams: { none: {} } } }),
    prisma.examAttempt.findMany({
      where: { status: "SUBMITTED" },
      orderBy: { enteredAt: "desc" },
      take: 5,
      select: {
        id: true,
        percent: true,
        enteredAt: true,
        student: { select: { firstName: true, lastName: true } },
        exam: {
          select: {
            title: true,
            class: { select: { code: true } },
          },
        },
      },
    }),
  ]);

  // Faculty activity: aggregate exam count per faculty member across all their classes
  const facultyActivityMap = new Map<string, { id: string; name: string; exams: number }>();
  for (const cls of allClasses) {
    const fac = cls.faculty;
    const entry = facultyActivityMap.get(fac.id) ?? { id: fac.id, name: `${fac.firstName} ${fac.lastName}`, exams: 0 };
    entry.exams += cls._count.exams;
    facultyActivityMap.set(fac.id, entry);
  }
  const facultyActivity = Array.from(facultyActivityMap.values()).sort(
    (a, b) => b.exams - a.exams
  );

  // Exam status distribution
  const statusMap = Object.fromEntries(
    examGroups.map((g) => [g.status, g._count._all])
  );
  const draftCount = statusMap["DRAFT"] ?? 0;
  const publishedCount = statusMap["PUBLISHED"] ?? 0;
  const closedCount = statusMap["CLOSED"] ?? 0;
  const maxStatusCount = Math.max(draftCount, publishedCount, closedCount, 1);

  const firstName = user.firstName ?? user.email.split("@")[0];
  const now = new Date();
  const dateLabel = now.toLocaleDateString("en-PH", { weekday: "long", month: "long", day: "numeric" });

  return (
    <div className="space-y-6">

      {/* Header */}
      <DashboardHeader
        firstName={firstName}
        subLine={`${dateLabel}${activeYear ? ` · ${activeYear.label} Active` : ""}`}
      />

      {/* Row 1: 5 stat cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {/* HERO: Total Students */}
        <div className="col-span-2 sm:col-span-1 animate-fade-up" style={{ animationDelay: "80ms" }}>
          <StatCard
            hero
            href="/admin/users"
            icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" /><circle cx="9" cy="7" r="4" strokeWidth="1.8" /><path strokeLinecap="round" strokeWidth="1.8" d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" /></svg>}
            metric={studentCount.toString()}
            label="Total Students"
            context={`${facultyCount} faculty managing ${classCount} classes`}
            className="bg-gradient-to-br from-navy-600 to-navy-800 dark:from-zinc-700 dark:to-zinc-900"
          />
        </div>

        {/* Faculty */}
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

        {/* Classes */}
        <div className="animate-fade-up" style={{ animationDelay: "160ms" }}>
          <StatCard
            icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" /></svg>}
            metric={classCount.toString()}
            label="Classes"
            context="Across all faculty"
            iconColor="navy"
          />
        </div>

        {/* Exams */}
        <div className="animate-fade-up" style={{ animationDelay: "200ms" }}>
          <StatCard
            icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>}
            metric={examCount.toString()}
            label="Exams"
            context={`${draftCount} draft · ${publishedCount} published · ${closedCount} closed`}
            iconColor="neutral"
          />
        </div>

        {/* Submitted */}
        <div className="animate-fade-up" style={{ animationDelay: "240ms" }}>
          <StatCard
            icon={<svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>}
            metric={pendingCount.toString()}
            label="Submitted"
            context="Total attempt submissions"
            iconColor="success"
          />
        </div>
      </div>

      {/* Row 2: Exam Status + Faculty Activity + Spotlight Issues */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">

        {/* Exam Status Distribution */}
        <div className="animate-fade-up" style={{ animationDelay: "160ms" }}>
          <Card>
            <CardHeader>
              <h2 className="card-title">Exam Status</h2>
            </CardHeader>
            <CardBody className="space-y-3">
              {([
                { label: "Draft",     count: draftCount,     colorClass: "bg-slate-400" },
                { label: "Published", count: publishedCount, colorClass: "bg-brand-600" },
                { label: "Closed",    count: closedCount,    colorClass: "bg-emerald-500" },
              ] as const).map(({ label, count, colorClass }, i) => (
                <div key={label} className="flex items-center gap-2">
                  <span className="w-16 text-right text-xs text-slate-500 dark:text-zinc-400 shrink-0">{label}</span>
                  <AnimatedBar
                    percent={maxStatusCount > 0 ? (count / maxStatusCount) * 100 : 0}
                    colorClass={colorClass}
                    height="h-3"
                    delay={400 + i * 100}
                    className="flex-1"
                  />
                  <span className="w-6 text-xs tabular-nums text-slate-600 dark:text-zinc-300 shrink-0">{count}</span>
                </div>
              ))}
            </CardBody>
          </Card>
        </div>

        {/* Faculty Activity */}
        <div className="animate-fade-up" style={{ animationDelay: "200ms" }}>
          <Card>
            <CardHeader>
              <h2 className="card-title">Faculty Activity</h2>
            </CardHeader>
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
                          <AnimatedBar
                            percent={(f.exams / maxExams) * 100}
                            colorClass="bg-brand-500"
                            height="h-1.5"
                            delay={300}
                          />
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

        {/* Spotlight Issues */}
        <div className="animate-fade-up" style={{ animationDelay: "240ms" }}>
          <Card className={examsWithNoQuestions > 0 || classesWithNoExams > 0 ? "border-l-4 border-l-red-400" : ""}>
            <CardHeader>
              <h2 className="card-title">Spotlight Issues</h2>
            </CardHeader>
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

      {/* Row 3: Recent Submissions */}
      <div className="animate-fade-up" style={{ animationDelay: "280ms" }}>
        <Card>
          <CardHeader>
            <h2 className="card-title">Recent Submissions</h2>
          </CardHeader>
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
                  <THead>
                    <TR><TH>Student</TH><TH>Exam</TH><TH>Score</TH><TH>When</TH></TR>
                  </THead>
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
    </div>
  );
}
