import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";
import { Button } from "@/components/ui/Button";
import { AddStudentForm } from "./AddStudentForm";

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
      <div>
        <Link href="/faculty/classes" className="text-sm text-slate-500 hover:underline">← Back to classes</Link>
        <h1 className="text-2xl font-semibold mt-1">{klass.name}</h1>
        <p className="text-sm text-slate-500">{klass.code} · {klass.academicYear.label}</p>
      </div>

      <Card>
        <CardHeader className="flex items-center justify-between">
          <h2 className="font-medium">Students ({klass.enrollments.length})</h2>
        </CardHeader>
        <CardBody className="space-y-4">
          <AddStudentForm classId={klass.id} />
          {klass.enrollments.length > 0 && (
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
            <p className="text-sm text-slate-500">No exams yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {klass.exams.map((ex) => {
                const qCount = ex._count.questions;
                const scoredCount = ex._count.attempts;
                const enrolledCount = klass.enrollments.length;
                const qComplete = qCount >= ex.totalItems;
                return (
                  <li key={ex.id} className="py-3 flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Link href={`/faculty/exams/${ex.id}`} className="font-medium hover:underline">
                          {ex.title}
                        </Link>
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold ${
                            ex.status === "PUBLISHED"
                              ? "bg-green-100 text-green-800"
                              : ex.status === "CLOSED"
                              ? "bg-slate-300 text-slate-700"
                              : "bg-slate-100 text-slate-500"
                          }`}
                        >
                          {ex.status}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-2 flex-wrap">
                        <span>{ex.totalItems} items · pass {ex.passingPercent}%</span>
                        <span
                          className={`${qComplete ? "text-green-700" : "text-amber-600"}`}
                        >
                          {qCount}/{ex.totalItems} questions
                        </span>
                        {enrolledCount > 0 && (
                          <span className="text-slate-400">
                            {scoredCount}/{enrolledCount} scored
                          </span>
                        )}
                      </div>
                    </div>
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
