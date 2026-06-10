import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody, CardFooter } from "@/components/ui/Card";
import { EmptyState } from "@/components/EmptyState";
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
      <div className="flex items-start justify-between gap-4 flex-wrap mb-6">
        <div>
          <h1 className="page-title">My Classes</h1>
          <p className="body-text mt-1">
            {classes.length} class{classes.length !== 1 ? "es" : ""} this semester
          </p>
        </div>
        {!isArchived && (
          <NewClassModal years={years.map((y) => ({ id: y.id, label: y.label }))} />
        )}
      </div>

      {/* ── Tab strip ───────────────────────────────────────── */}
      <div className="flex gap-1 rounded-lg bg-slate-100 dark:bg-zinc-800 p-1 w-fit">
        <Link
          href="/faculty/classes"
          className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${
            !isArchived
              ? "bg-white dark:bg-zinc-700 text-slate-900 dark:text-zinc-100 shadow-sm"
              : "text-slate-500 dark:text-zinc-400 hover:text-slate-700 dark:hover:text-zinc-200"
          }`}
        >
          Active
        </Link>
        <Link
          href="/faculty/classes?tab=archived"
          className={`px-4 py-1.5 rounded-md text-sm font-medium transition-colors ${
            isArchived
              ? "bg-white dark:bg-zinc-700 text-slate-900 dark:text-zinc-100 shadow-sm"
              : "text-slate-500 dark:text-zinc-400 hover:text-slate-700 dark:hover:text-zinc-200"
          }`}
        >
          Archived
        </Link>
      </div>

      {/* ── Class grid ──────────────────────────────────────── */}
      {classes.length === 0 ? (
        <EmptyState
          icon={
            <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
            </svg>
          }
          title={isArchived ? "No archived classes" : "No classes yet"}
          message={
            isArchived
              ? "Classes you archive will appear here."
              : "Create your first class to get started."
          }
          action={
            !isArchived ? (
              <NewClassModal years={years.map((y) => ({ id: y.id, label: y.label }))} />
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {isArchived
            ? classes.map((c) => (
                /* Archived card — not navigable */
                <Card key={c.id} className="opacity-75">
                  <CardBody>
                    <div className="flex items-start justify-between gap-3 mb-4">
                      <div className="flex-1 min-w-0">
                        <h2 className="font-semibold text-slate-900 dark:text-zinc-100 text-base truncate">{c.name}</h2>
                        <p className="text-xs text-slate-400 mt-0.5 font-mono">{c.code}</p>
                      </div>
                      <Badge variant="default">Archived</Badge>
                    </div>
                    <div className="flex items-center gap-4 text-sm text-slate-500">
                      <span>{c._count.enrollments} student{c._count.enrollments !== 1 ? "s" : ""}</span>
                      <span>{c._count.exams} exam{c._count.exams !== 1 ? "s" : ""}</span>
                    </div>
                  </CardBody>
                  <CardFooter>
                    <RestoreButton classId={c.id} />
                  </CardFooter>
                </Card>
              ))
            : classes.map((cls) => (
                /* Active card — navigable */
                <Link key={cls.id} href={`/faculty/classes/${cls.id}`}>
                  <Card hoverable className="h-full">
                    <CardBody>
                      <div className="flex items-start justify-between gap-2 mb-3">
                        <span className="mono-label text-slate-400">{cls.code}</span>
                        <Badge variant="info" dot>{cls.academicYear?.label ?? "—"}</Badge>
                      </div>
                      <p className="font-semibold text-slate-900 dark:text-zinc-100 mb-1">{cls.name ?? cls.code}</p>
                      <div className="flex items-center gap-3 text-xs text-slate-400 mt-3">
                        <span>{cls._count?.enrollments ?? 0} students</span>
                        <span>·</span>
                        <span>{cls._count?.exams ?? 0} exams</span>
                      </div>
                    </CardBody>
                    <CardFooter>
                      <span className="text-xs font-medium text-brand-600">View class →</span>
                    </CardFooter>
                  </Card>
                </Link>
              ))}
        </div>
      )}

    </div>
  );
}
