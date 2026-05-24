import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";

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

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title">Admin Dashboard</h1>
        {activeYear && (
          <p className="body-text">Active year: {activeYear.label}</p>
        )}
      </div>

      {/* Row 1: 5 stat cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <Card>
          <CardBody>
            <div className="text-xs text-slate-500">Faculty</div>
            <div className="text-2xl font-bold">{facultyCount}</div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div className="text-xs text-slate-500">Students</div>
            <div className="text-2xl font-bold">{studentCount}</div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div className="text-xs text-slate-500">Classes</div>
            <div className="text-2xl font-bold">{classCount}</div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div className="text-xs text-slate-500">Exams</div>
            <div className="text-2xl font-bold">{examCount}</div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div className="text-xs text-slate-500">Pending Scoring</div>
            <div
              className={`text-2xl font-bold ${
                pendingCount > 0 ? "text-amber-600" : ""
              }`}
            >
              {pendingCount}
            </div>
          </CardBody>
        </Card>
      </div>

      {/* Row 2: Exam Status Distribution + Faculty Activity */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <h2 className="font-medium">Exam Status</h2>
          </CardHeader>
          <CardBody className="space-y-3">
            {(
              [
                { label: "Draft",     count: draftCount,     color: "bg-slate-400" },
                { label: "Published", count: publishedCount, color: "bg-indigo-500" },
                { label: "Closed",    count: closedCount,    color: "bg-green-500"  },
              ] as const
            ).map(({ label, count, color }) => (
              <div key={label} className="flex items-center gap-2">
                <span className="w-16 text-right text-xs text-slate-500">{label}</span>
                <div className="flex-1 bg-slate-100 rounded-sm h-2.5 overflow-hidden">
                  <div
                    className={`h-full rounded-sm ${color}`}
                    style={{ width: `${(count / maxStatusCount) * 100}%` }}
                  />
                </div>
                <span className="w-6 text-xs tabular-nums text-slate-600">{count}</span>
              </div>
            ))}
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="font-medium">Faculty Activity</h2>
          </CardHeader>
          <CardBody>
            {facultyActivity.length === 0 ? (
              <p className="text-sm text-slate-400">No faculty yet.</p>
            ) : (
              <div className="space-y-2">
                {facultyActivity.map((f) => (
                  <div
                    key={f.id}
                    className="flex items-center justify-between text-sm"
                  >
                    <span className="text-slate-700">{f.name}</span>
                    <span className="text-slate-400 tabular-nums">
                      {f.exams} exam{f.exams !== 1 ? "s" : ""}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      {/* Row 3: Spotlight Issues + Recent Submissions */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Card>
          <CardHeader>
            <h2 className="font-medium">Spotlight Issues</h2>
          </CardHeader>
          <CardBody>
            {examsWithNoQuestions === 0 && classesWithNoExams === 0 ? (
              <p className="text-sm text-slate-400">No issues found.</p>
            ) : (
              <div className="space-y-2">
                {examsWithNoQuestions > 0 && (
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-slate-700">Exams with no questions</span>
                    <Badge variant="danger">{examsWithNoQuestions}</Badge>
                  </div>
                )}
                {classesWithNoExams > 0 && (
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-slate-700">Classes with no exams</span>
                    <Badge variant="warning">{classesWithNoExams}</Badge>
                  </div>
                )}
              </div>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="font-medium">Recent Submissions</h2>
          </CardHeader>
          <CardBody>
            {recentSubmissions.length === 0 ? (
              <p className="text-sm text-slate-400">No submissions yet.</p>
            ) : (
              <div className="space-y-2">
                {recentSubmissions.map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center justify-between text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-medium truncate">
                        {a.student.lastName}, {a.student.firstName}
                      </p>
                      <p className="text-xs text-slate-400 truncate">
                        {a.exam.class.code} · {a.exam.title}
                      </p>
                    </div>
                    <div className="text-right shrink-0 ml-3">
                      <p className="text-xs font-medium tabular-nums">
                        {a.percent != null ? `${Math.round(a.percent)}%` : "—"}
                      </p>
                      <p className="text-xs text-slate-400">
                        {a.enteredAt ? relativeTime(a.enteredAt) : "—"}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
