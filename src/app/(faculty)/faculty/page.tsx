import Link from "next/link";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Badge } from "@/components/ui/Badge";

export default async function FacultyDashboard() {
  const user = (await getCurrentUser())!;

  // Aggregate stats from all classes belonging to this faculty
  const classes = await prisma.class.findMany({
    where: { facultyId: user.facultyId },
    include: { _count: { select: { enrollments: true, exams: true } } },
  });

  const totalClasses  = classes.length;
  const totalStudents = classes.reduce((s, c) => s + c._count.enrollments, 0);
  const totalExams    = classes.reduce((s, c) => s + c._count.exams, 0);

  const activeExamCount = await prisma.exam.count({
    where: { class: { facultyId: user.facultyId }, status: "PUBLISHED" },
  });

  // Most recent 6 exams across all classes
  const recentExams = await prisma.exam.findMany({
    where: { class: { facultyId: user.facultyId } },
    include: {
      class: true,
      _count: { select: { attempts: { where: { status: "SUBMITTED" } } } },
    },
    orderBy: { createdAt: "desc" },
    take: 6,
  });

  const stats = [
    { label: "Classes",      value: totalClasses,    href: "/faculty/classes" },
    { label: "Students",     value: totalStudents,   href: "/faculty/classes" },
    { label: "Exams",        value: totalExams,      href: "/faculty/classes" },
    { label: "Active Exams", value: activeExamCount, href: "/faculty/classes" },
  ];

  const statusVariant = (s: string) =>
    s === "PUBLISHED" ? "published" : s === "CLOSED" ? "closed" : "draft";

  return (
    <div className="space-y-8">
      {/* Page header */}
      <div>
        <h1 className="page-title">Dashboard</h1>
        <p className="body-text mt-1">Overview of your classes and examinations.</p>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {stats.map((s) => (
          <Link key={s.label} href={s.href} className="group block">
            <div className="rounded-xl bg-white shadow-card p-5 hover:shadow-card-hover transition-shadow">
              <p className="text-xs font-medium text-slate-400 uppercase tracking-wide mb-2">
                {s.label}
              </p>
              <p className="text-3xl font-bold tabular-nums text-slate-900 group-hover:text-indigo-700 transition-colors">
                {s.value}
              </p>
            </div>
          </Link>
        ))}
      </div>

      {/* Recent exams */}
      {recentExams.length > 0 ? (
        <div className="rounded-xl bg-white shadow-card overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-700">Recent Exams</h2>
            <Link
              href="/faculty/classes"
              className="text-xs font-medium text-indigo-600 hover:text-indigo-800 transition-colors"
            >
              All classes →
            </Link>
          </div>
          <ul className="divide-y divide-slate-50">
            {recentExams.map((ex) => (
              <li key={ex.id}>
                <Link
                  href={`/faculty/exams/${ex.id}`}
                  className="flex items-center justify-between px-5 py-3.5 hover:bg-slate-50 transition-colors group"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 group-hover:text-indigo-700 transition-colors truncate">
                      {ex.title}
                    </p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {ex.class.name} · {ex.totalItems} items
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 ml-3">
                    <span className="text-xs text-slate-400 hidden sm:block">
                      {ex._count.attempts} scored
                    </span>
                    <Badge variant={statusVariant(ex.status) as "draft" | "published" | "closed"}>
                      {ex.status}
                    </Badge>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        /* Empty state */
        <div className="rounded-xl bg-white shadow-card px-8 py-16 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-50">
            <svg className="h-6 w-6 text-indigo-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
            </svg>
          </div>
          <p className="text-sm font-semibold text-slate-700 mb-1">No exams yet</p>
          <p className="text-sm text-slate-400 mb-4">Create a class and start building exams.</p>
          <Link
            href="/faculty/classes"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-600 hover:text-indigo-800 transition-colors"
          >
            Go to My Classes
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
          </Link>
        </div>
      )}
    </div>
  );
}
