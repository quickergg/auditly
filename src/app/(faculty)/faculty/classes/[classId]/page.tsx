import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { AddStudentModal } from "./AddStudentModal";
import { ArchiveButton } from "./ArchiveButton";

type ExamStatus = "DRAFT" | "PUBLISHED" | "CLOSED";
const statusVariant: Record<ExamStatus, "draft" | "published" | "closed"> = {
  DRAFT: "draft",
  PUBLISHED: "published",
  CLOSED: "closed",
};

export default async function ClassDetail({ params }: { params: { classId: string } }) {
  const user = (await getCurrentUser())!;
  const klass = await prisma.class.findUnique({
    where: { id: params.classId },
    include: {
      academicYear: true,
      enrollments: { include: { student: { include: { user: true } } } },
      exams: {
        orderBy: { createdAt: "desc" },
        include: {
          _count: {
            select: {
              questions: true,
              attempts: { where: { status: "SUBMITTED" } },
            },
          },
        },
      },
    },
  });
  if (!klass) notFound();
  if (klass.facultyId !== user.facultyId) redirect("/faculty");

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2 text-sm">
        <Link href="/faculty/classes" className="text-slate-400 hover:text-slate-600 transition-colors">Classes</Link>
        <span className="text-slate-300">/</span>
        <span className="text-slate-600 font-medium">{klass.name}</span>
      </div>

      <div className="flex items-center justify-between">
        <div>
          <h1 className="page-title">{klass.name}</h1>
          <p className="body-text mt-1">{klass.code} · {klass.academicYear.label}</p>
        </div>
        <ArchiveButton classId={klass.id} />
      </div>

      <Card>
        <CardHeader className="flex items-center justify-between">
          <h2 className="font-medium">Students ({klass.enrollments.length})</h2>
          <AddStudentModal classId={klass.id} />
        </CardHeader>
        <CardBody>
          {klass.enrollments.length === 0 ? (
            <p className="text-sm text-slate-400 py-2">No students enrolled yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <THead>
                  <TR>
                    <TH>Student #</TH><TH>Name</TH><TH>Year</TH><TH>Email</TH>
                  </TR>
                </THead>
                <TBody>
                  {klass.enrollments.map((e) => (
                    <TR key={e.studentId}>
                      <TD>{e.student.studentNumber}</TD>
                      <TD>{e.student.lastName}, {e.student.firstName}</TD>
                      <TD>{e.student.yearLevel}</TD>
                      <TD>{e.student.user.email}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader className="flex items-center justify-between">
          <h2 className="font-medium">Exams ({klass.exams.length})</h2>
          <Link href={`/faculty/classes/${klass.id}/new-exam`}>
            <Button size="sm">New exam</Button>
          </Link>
        </CardHeader>
        <CardBody>
          {klass.exams.length === 0 ? (
            <p className="text-sm text-slate-400">No exams yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {klass.exams.map((ex) => {
                const qCount = ex._count.questions;
                const scoredCount = ex._count.attempts;
                const enrolledCount = klass.enrollments.length;
                const qComplete = qCount >= ex.totalItems;
                return (
                  <li key={ex.id} className="list-none">
                    <Link
                      href={`/faculty/exams/${ex.id}`}
                      className="flex items-center justify-between gap-3 flex-wrap py-3 px-1 -mx-1 rounded-lg hover:bg-slate-50 transition-colors group"
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-medium group-hover:text-indigo-700 transition-colors">
                            {ex.title}
                          </span>
                          <Badge variant={statusVariant[ex.status as ExamStatus] ?? "draft"}>
                            {ex.status}
                          </Badge>
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-2 flex-wrap">
                          <span>{ex.totalItems} items · pass {ex.passingPercent}%</span>
                          <span className={qComplete ? "text-green-700" : "text-amber-600"}>
                            {qCount}/{ex.totalItems} questions
                          </span>
                          {enrolledCount > 0 && (
                            <span className="text-slate-400">{scoredCount}/{enrolledCount} scored</span>
                          )}
                        </div>
                      </div>
                      <svg className="w-4 h-4 text-slate-300 group-hover:text-indigo-400 transition-colors shrink-0"
                        fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                      </svg>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
