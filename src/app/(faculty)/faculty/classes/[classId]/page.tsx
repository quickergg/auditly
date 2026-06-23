import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { clsx } from "clsx";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/EmptyState";
import { AddStudentModal } from "./AddStudentModal";
import { InviteStudentsModal } from "./InviteStudentsModal";
import { AddExamModal } from "./AddExamModal";
import { ArchiveButton } from "./ArchiveButton";
import { ClassDetailTabs } from "./ClassDetailTabs";
import { ExamListItem } from "./ExamListItem";
import { StudentRoster } from "./StudentRoster";
import { getStudentRisk } from "@/lib/analytics/getAnalytics";
import type { StudentRiskEntry } from "@/lib/analytics/types";

const examInclude = {
  _count: {
    select: {
      questions: true,
      attempts: { where: { status: "SUBMITTED" } },
    },
  },
} as const;

export default async function ClassDetail({
  params,
  searchParams,
}: {
  params: { classId: string };
  searchParams?: { tab?: string; exams?: string };
}) {
  const user = (await getCurrentUser())!;
  const classId = params.classId;

  const [klass, activeExams, archivedExams] = await Promise.all([
    prisma.class.findUnique({
      where: { id: classId },
      include: {
        academicYear: true,
        enrollments: { include: { student: { include: { user: true } } } },
      },
    }),
    prisma.exam.findMany({
      where: { classId, archivedAt: null },
      orderBy: { createdAt: "desc" },
      include: examInclude,
    }),
    prisma.exam.findMany({
      where: { classId, archivedAt: { not: null } },
      orderBy: { archivedAt: "desc" },
      include: examInclude,
    }),
  ]);

  if (!klass) notFound();
  if (klass.facultyId !== user.facultyId) redirect("/faculty");

  const riskReport = await getStudentRisk({ type: "class", classId });

  const riskMap = new Map<string, StudentRiskEntry>();
  for (const entry of [
    ...riskReport.highRisk,
    ...riskReport.atRisk,
    ...riskReport.declining,
    ...riskReport.noActivity,
  ]) {
    riskMap.set(entry.studentId, entry);
  }

  const enrollments = klass.enrollments;
  const mainTab = searchParams?.tab === "students" ? "students" : "exams";
  const examSubFilter =
    mainTab === "exams" && searchParams?.exams === "archived"
      ? "archived"
      : "active";
  const displayedExams =
    examSubFilter === "archived" ? archivedExams : activeExams;

  return (
    <div className="space-y-6">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-2 text-sm" aria-label="Breadcrumb">
        <Link
          href="/faculty/classes"
          className="text-slate-400 hover:text-slate-600 dark:text-zinc-500 dark:hover:text-zinc-300 transition-colors"
        >
          Classes
        </Link>
        <span className="text-slate-300 dark:text-zinc-600" aria-hidden="true">
          /
        </span>
        <span className="text-slate-700 dark:text-zinc-300 font-medium">
          {klass.code}
        </span>
      </nav>

      {/* Page header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="page-title">{klass.name}</h1>
          <p className="body-text mt-1">
            {enrollments.length} student
            {enrollments.length !== 1 ? "s" : ""} · {activeExams.length} exam
            {activeExams.length !== 1 ? "s" : ""}
            {klass.academicYear ? ` · ${klass.academicYear.label}` : ""}
          </p>
        </div>
        <ArchiveButton classId={klass.id} />
      </div>

      {/* Sticky tab bar */}
      <ClassDetailTabs classId={klass.id} activeTab={mainTab} />

      {/* ── Exams tab panel ── */}
      <div
        id="tabpanel-exams"
        role="tabpanel"
        aria-labelledby="tab-exams"
        hidden={mainTab !== "exams"}
      >
        <div>
          {/* Sub-filter + New Exam action row */}
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-zinc-700">
            <div className="flex items-center gap-1">
              <Link
                href={`/faculty/classes/${klass.id}?tab=exams`}
                className={clsx(
                  "px-3 py-1.5 rounded-lg text-sm font-medium transition-colors",
                  examSubFilter === "active"
                    ? "bg-brand-100 text-brand-700 dark:bg-brand-900/30 dark:text-brand-400"
                    : "text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-700/50"
                )}
              >
                Active{" "}
                <Badge variant="info" className="ml-1">
                  {activeExams.length}
                </Badge>
              </Link>
              <Link
                href={`/faculty/classes/${klass.id}?tab=exams&exams=archived`}
                className={clsx(
                  "px-3 py-1.5 rounded-lg text-sm font-medium transition-colors",
                  examSubFilter === "archived"
                    ? "bg-brand-100 text-brand-700 dark:bg-brand-900/30 dark:text-brand-400"
                    : "text-slate-500 dark:text-zinc-400 hover:text-slate-800 dark:hover:text-zinc-200 hover:bg-slate-50 dark:hover:bg-zinc-700/50"
                )}
              >
                Archived{" "}
                <Badge variant="default" className="ml-1">
                  {archivedExams.length}
                </Badge>
              </Link>
            </div>
            <AddExamModal classId={klass.id} />
          </div>

          {/* Exam list */}
          <div className="pt-4">
            {displayedExams.length === 0 ? (
              <div>
                {examSubFilter === "active" ? (
                  <EmptyState
                    icon={
                      <svg
                        className="w-7 h-7"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={1.5}
                          d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2"
                        />
                      </svg>
                    }
                    title="No exams yet"
                    message="Create the first exam for this class."
                    action={<AddExamModal classId={klass.id} />}
                  />
                ) : (
                  <EmptyState
                    icon={
                      <svg
                        className="w-7 h-7"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={1.5}
                          d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4"
                        />
                      </svg>
                    }
                    title="No archived exams"
                    message="Archived exams will appear here."
                  />
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {displayedExams.map((ex) => (
                  <ExamListItem
                    key={ex.id}
                    exam={{
                      id: ex.id,
                      title: ex.title,
                      status: ex.status,
                      totalItems: ex.totalItems,
                      createdAt: ex.createdAt.toISOString(),
                      _count: ex._count,
                    }}
                    enrollmentCount={enrollments.length}
                    isArchived={examSubFilter === "archived"}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── Students tab panel ── */}
      <div
        id="tabpanel-students"
        role="tabpanel"
        aria-labelledby="tab-students"
        hidden={mainTab !== "students"}
      >
        <div>
          {/* Header row */}
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-zinc-700">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                Enrolled Students
              </h2>
              <Badge variant="info">{enrollments.length}</Badge>
            </div>
            <div className="flex items-center gap-2">
              <InviteStudentsModal classId={klass.id} className={klass.name} />
              <AddStudentModal classId={klass.id} />
            </div>
          </div>

          {/* Student list */}
          <div className="pt-4">
            <StudentRoster
              classId={klass.id}
              students={enrollments.map((e) => ({
                studentId: e.studentId,
                studentNumber: e.student.studentNumber,
                firstName: e.student.firstName,
                lastName: e.student.lastName,
                yearLevel: e.student.yearLevel,
                email: e.student.user.email,
                riskLevel: riskMap.get(e.studentId)?.riskLevel ?? null,
              }))}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
