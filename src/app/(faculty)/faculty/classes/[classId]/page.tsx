import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/EmptyState";
import { AddStudentModal } from "./AddStudentModal";
import { ArchiveButton } from "./ArchiveButton";
import { RestoreExamInlineButton } from "./RestoreExamInlineButton";
import { getStudentRisk } from "@/lib/analytics/getAnalytics";
import type { StudentRiskEntry } from "@/lib/analytics/types";

type ExamStatus = "DRAFT" | "PUBLISHED" | "CLOSED";
const statusVariant: Record<ExamStatus, "draft" | "published" | "closed"> = {
  DRAFT: "draft",
  PUBLISHED: "published",
  CLOSED: "closed",
};
const STATUS_LABEL: Record<ExamStatus, string> = {
  DRAFT:     "Draft",
  PUBLISHED: "Active",
  CLOSED:    "Closed",
};

const RISK_VARIANT = {
  high_risk:   "danger",
  at_risk:     "warning",
  declining:   "warning",
  no_activity: "default",
} as const;

const RISK_LABEL = {
  high_risk:   "High Risk",
  at_risk:     "At Risk",
  declining:   "Declining",
  no_activity: "No Activity",
} as const;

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
  searchParams?: { tab?: string };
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

  const activeTab = searchParams?.tab === "archived" ? "archived" : "active";
  const exams = activeTab === "archived" ? archivedExams : activeExams;

  return (
    <div className="space-y-6">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-2 text-sm" aria-label="Breadcrumb">
        <Link href="/faculty/classes" className="text-slate-400 hover:text-slate-600 transition-colors">Classes</Link>
        <span className="text-slate-300">/</span>
        <span className="text-slate-700 font-medium">{klass.code}</span>
      </nav>

      {/* Page header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="page-title">{klass.name}</h1>
          <p className="body-text mt-1">
            {enrollments.length} student{enrollments.length !== 1 ? "s" : ""} · {activeExams.length} exam{activeExams.length !== 1 ? "s" : ""}
            {klass.academicYear ? ` · ${klass.academicYear.label}` : ""}
          </p>
        </div>
        <div className="flex gap-2">
          <ArchiveButton classId={klass.id} />
          <Link href={`/faculty/classes/${klass.id}/new-exam`}>
            <Button>New Exam</Button>
          </Link>
        </div>
      </div>

      {/* Exams section */}
      <Card className="mb-4">
        <CardHeader>
          <h2 className="card-title">Exams</h2>
          <Badge variant="info">{activeExams.length}</Badge>
        </CardHeader>
        <CardBody className="p-0">
          {/* Tab strip */}
          <div className="flex gap-1 border-b border-slate-200 dark:border-zinc-700 px-4">
            <a
              href="?tab=active"
              className={`px-3 py-1.5 text-sm font-medium border-b-2 transition-colors ${
                activeTab === "active"
                  ? "border-brand-600 text-brand-600 dark:border-brand-400 dark:text-brand-400"
                  : "border-transparent text-slate-500 dark:text-zinc-400 hover:text-slate-700"
              }`}
            >
              Active ({activeExams.length})
            </a>
            <a
              href="?tab=archived"
              className={`px-3 py-1.5 text-sm font-medium border-b-2 transition-colors ${
                activeTab === "archived"
                  ? "border-brand-600 text-brand-600 dark:border-brand-400 dark:text-brand-400"
                  : "border-transparent text-slate-500 dark:text-zinc-400 hover:text-slate-700"
              }`}
            >
              Archived ({archivedExams.length})
            </a>
          </div>

          {exams.length === 0 ? (
            <div className="p-5">
              {activeTab === "active" ? (
                <EmptyState
                  icon={
                    <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2" />
                    </svg>
                  }
                  title="No exams yet"
                  message="Create the first exam for this class."
                  action={
                    <Link href={`/faculty/classes/${klass.id}/new-exam`}>
                      <Button size="sm">New Exam</Button>
                    </Link>
                  }
                />
              ) : (
                <p className="text-sm text-slate-500 dark:text-zinc-400">No archived exams.</p>
              )}
            </div>
          ) : (
            <Table density="comfortable">
              <THead>
                <TR>
                  <TH>Title</TH>
                  <TH>Status</TH>
                  <TH>Questions</TH>
                  <TH>Submissions</TH>
                  <TH></TH>
                </TR>
              </THead>
              <TBody>
                {exams.map((ex) => {
                  const qCount = ex._count.questions;
                  const scoredCount = ex._count.attempts;
                  return (
                    <TR key={ex.id}>
                      <TD>
                        <Link
                          href={`/faculty/exams/${ex.id}`}
                          className="font-medium text-slate-900 dark:text-zinc-100 hover:text-brand-700 dark:hover:text-brand-400 transition-colors"
                        >
                          {ex.title}
                        </Link>
                      </TD>
                      <TD>
                        <Badge
                          variant={statusVariant[ex.status as ExamStatus] ?? "draft"}
                          dot
                        >
                          {STATUS_LABEL[ex.status as ExamStatus] ?? ex.status}
                        </Badge>
                      </TD>
                      <TD>
                        <span className="tabular-nums">{qCount}/{ex.totalItems}</span>
                      </TD>
                      <TD>
                        <span className="tabular-nums text-slate-500 dark:text-zinc-400">{scoredCount} of {enrollments.length}</span>
                      </TD>
                      <TD>
                        {activeTab === "archived" ? (
                          <RestoreExamInlineButton examId={ex.id} />
                        ) : (
                          <Link
                            href={`/faculty/exams/${ex.id}`}
                            className="text-xs text-brand-600 hover:text-brand-700 font-medium transition-colors"
                          >
                            View →
                          </Link>
                        )}
                      </TD>
                    </TR>
                  );
                })}
              </TBody>
            </Table>
          )}
        </CardBody>
      </Card>

      {/* Students section */}
      <Card>
        <CardHeader>
          <h2 className="card-title">Enrolled Students</h2>
          <div className="flex items-center gap-2">
            <Badge variant="info">{enrollments.length}</Badge>
            <AddStudentModal classId={klass.id} />
          </div>
        </CardHeader>
        <CardBody className="p-0">
          {enrollments.length === 0 ? (
            <div className="p-5">
              <EmptyState
                icon={
                  <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                }
                title="No students enrolled"
                message="Add students to this class."
                action={<AddStudentModal classId={klass.id} />}
              />
            </div>
          ) : (
            <Table density="compact">
              <THead>
                <TR>
                  <TH>Student #</TH>
                  <TH>Name</TH>
                  <TH>Year</TH>
                  <TH>Email</TH>
                  <TH>Risk</TH>
                </TR>
              </THead>
              <TBody>
                {enrollments.map((e) => (
                  <TR key={e.studentId} className="group">
                    <TD>
                      <span className="mono-label text-slate-400">{e.student.studentNumber}</span>
                    </TD>
                    <TD>
                      <span className="font-medium text-slate-800 dark:text-zinc-100">{e.student.lastName}, {e.student.firstName}</span>
                    </TD>
                    <TD>
                      <span className="text-slate-500 dark:text-zinc-400">{e.student.yearLevel}</span>
                    </TD>
                    <TD>
                      <span className="text-slate-500 dark:text-zinc-400">{e.student.user.email}</span>
                    </TD>
                    <TD>
                      {(() => {
                        const entry = riskMap.get(e.studentId);
                        if (!entry) {
                          return (
                            <Badge variant="success">Good Standing</Badge>
                          );
                        }
                        return (
                          <Badge variant={RISK_VARIANT[entry.riskLevel]}>
                            {RISK_LABEL[entry.riskLevel]}
                          </Badge>
                        );
                      })()}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
