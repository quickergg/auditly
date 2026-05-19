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
      exams: { orderBy: { createdAt: "desc" } },
    },
  });
  if (!klass) notFound();
  if (klass.facultyId !== user.facultyId) redirect("/faculty");

  return (
    <div className="space-y-6">
      <div>
        <Link href="/faculty" className="text-sm text-slate-500 hover:underline">← Back to classes</Link>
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
              {klass.exams.map((ex) => (
                <li key={ex.id} className="py-2 flex items-center justify-between">
                  <div>
                    <Link href={`/faculty/exams/${ex.id}`} className="font-medium hover:underline">{ex.title}</Link>
                    <div className="text-xs text-slate-500">{ex.totalItems} items · pass at {ex.passingPercent}% · {ex.status}</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
