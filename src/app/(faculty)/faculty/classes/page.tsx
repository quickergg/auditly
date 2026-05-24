import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Badge } from "@/components/ui/Badge";
import { NewClassModal } from "../NewClassModal";
import { RestoreButton } from "./RestoreButton";

export default async function ClassesPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const user = (await getCurrentUser())!;
  if (!user.facultyId) redirect("/login");
  const { tab } = await searchParams;
  const isArchived = tab === "archived";

  const classes = await prisma.class.findMany({
    where: {
      facultyId: user.facultyId,
      archivedAt: isArchived ? { not: null } : null,
    },
    include: {
      academicYear: true,
      _count: { select: { enrollments: true, exams: true } },
    },
    orderBy: isArchived ? { archivedAt: "desc" } : { createdAt: "desc" },
  });
  const years = await prisma.academicYear.findMany({ orderBy: { startsOn: "desc" } });

  return (
    <div className="space-y-6">

      {/* ── Page header ─────────────────────────────────────── */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="page-title">My Classes</h1>
          <p className="body-text mt-1">Manage your classes, students, and examinations.</p>
        </div>
        {!isArchived && (
          <NewClassModal years={years.map((y) => ({ id: y.id, label: y.label }))} />
        )}
      </div>

      {/* ── Tab strip ───────────────────────────────────────── */}
      <div className="flex gap-1 rounded-lg bg-slate-100 p-1 w-fit">
        <Link
          href="/faculty/classes"
          className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${
            !isArchived
              ? "bg-white text-slate-900 shadow-sm"
              : "text-slate-500 hover:text-slate-700"
          }`}
        >
          Active
        </Link>
        <Link
          href="/faculty/classes?tab=archived"
          className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${
            isArchived
              ? "bg-white text-slate-900 shadow-sm"
              : "text-slate-500 hover:text-slate-700"
          }`}
        >
          Archived
        </Link>
      </div>

      {/* ── Class grid ──────────────────────────────────────── */}
      {classes.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-white/60 px-8 py-20 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50">
            <svg className="h-7 w-7 text-indigo-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
            </svg>
          </div>
          <h3 className="text-sm font-semibold text-slate-700 mb-1">
            {isArchived ? "No archived classes" : "No classes yet"}
          </h3>
          <p className="text-sm text-slate-400 mb-4">
            {isArchived
              ? "Classes you archive will appear here."
              : "Create your first class to start managing students and exams."}
          </p>
          {!isArchived && (
            <NewClassModal years={years.map((y) => ({ id: y.id, label: y.label }))} />
          )}
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 gap-4">
          {isArchived
            ? classes.map((c) => (
                /* Archived card — not navigable */
                <div key={c.id} className="relative rounded-xl bg-white shadow-card p-6 opacity-75">
                  <div className="flex items-start justify-between gap-3 mb-4">
                    <div className="flex-1 min-w-0">
                      <h2 className="font-semibold text-slate-900 text-base truncate">{c.name}</h2>
                      <p className="text-xs text-slate-400 mt-0.5 font-mono">{c.code}</p>
                    </div>
                    <Badge variant="default">Archived</Badge>
                  </div>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-4 text-sm text-slate-500">
                      <span>{c._count.enrollments} student{c._count.enrollments !== 1 ? "s" : ""}</span>
                      <span>{c._count.exams} exam{c._count.exams !== 1 ? "s" : ""}</span>
                    </div>
                    <RestoreButton classId={c.id} />
                  </div>
                </div>
              ))
            : classes.map((c) => (
                /* Active card — navigable */
                <Link key={c.id} href={`/faculty/classes/${c.id}`} className="group block">
                  <div className="relative rounded-xl bg-white shadow-card p-6 transition-all duration-200 hover:shadow-card-hover hover:-translate-y-0.5">
                    <div className="flex items-start justify-between gap-3 mb-4">
                      <div className="flex-1 min-w-0">
                        <h2 className="font-semibold text-slate-900 text-base truncate group-hover:text-indigo-700 transition-colors">
                          {c.name}
                        </h2>
                        <p className="text-xs text-slate-400 mt-0.5 font-mono">{c.code}</p>
                      </div>
                      <Badge variant="purple">{c.academicYear.label}</Badge>
                    </div>
                    <div className="flex items-center gap-4 text-sm">
                      <div className="flex items-center gap-1.5 text-slate-500">
                        <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8}
                            d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
                        </svg>
                        <span>{c._count.enrollments} student{c._count.enrollments !== 1 ? "s" : ""}</span>
                      </div>
                      <div className="flex items-center gap-1.5 text-slate-500">
                        <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8}
                            d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                        </svg>
                        <span>{c._count.exams} exam{c._count.exams !== 1 ? "s" : ""}</span>
                      </div>
                    </div>
                    <div className="absolute right-5 top-1/2 -translate-y-1/2 text-slate-200 group-hover:text-indigo-400 transition-colors">
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                      </svg>
                    </div>
                  </div>
                </Link>
              ))}
        </div>
      )}

    </div>
  );
}
