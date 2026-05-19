import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";

export default async function ResultsPage({ params }: { params: { examId: string } }) {
  const user = (await getCurrentUser())!;
  const exam = await prisma.exam.findUnique({
    where: { id: params.examId },
    include: {
      class: true,
      attempts: {
        include: { student: true },
        orderBy: [{ percent: "desc" }],
      },
    },
  });
  if (!exam) notFound();
  if (exam.class.facultyId !== user.facultyId) redirect("/faculty");

  const submitted = exam.attempts.filter((a) => a.status === "SUBMITTED");
  const passed = submitted.filter((a) => a.passed).length;
  const total = submitted.length;
  const avg = total > 0 ? submitted.reduce((s, a) => s + (a.percent ?? 0), 0) / total : 0;

  return (
    <div className="space-y-4">
      <Link href={`/faculty/exams/${exam.id}`} className="text-sm text-slate-500 hover:underline">← {exam.title}</Link>
      <h1 className="text-xl font-semibold">Results — {exam.title}</h1>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Card><CardBody>
          <div className="text-sm text-slate-500">Submitted</div>
          <div className="text-2xl font-semibold">{total}</div>
        </CardBody></Card>
        <Card><CardBody>
          <div className="text-sm text-slate-500">Pass rate</div>
          <div className="text-2xl font-semibold">{total ? Math.round((passed / total) * 100) : 0}%</div>
          <div className="text-xs text-slate-500">{passed} of {total}</div>
        </CardBody></Card>
        <Card><CardBody>
          <div className="text-sm text-slate-500">Average</div>
          <div className="text-2xl font-semibold">{avg.toFixed(1)}%</div>
        </CardBody></Card>
      </div>

      <Card>
        <CardHeader><h2 className="font-medium">Submissions</h2></CardHeader>
        <CardBody>
          {submitted.length === 0 ? (
            <p className="text-sm text-slate-500">No submissions yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <THead>
                  <TR>
                    <TH>Rank</TH><TH>Student #</TH><TH>Name</TH><TH>Score</TH><TH>%</TH><TH>Result</TH>
                  </TR>
                </THead>
                <TBody>
                  {submitted.map((a, i) => (
                    <TR key={a.id}>
                      <TD>{i + 1}</TD>
                      <TD>{a.student.studentNumber}</TD>
                      <TD>
                        <Link href={`/faculty/attempts/${a.id}`} className="hover:underline">
                          {a.student.lastName}, {a.student.firstName}
                        </Link>
                      </TD>
                      <TD>{a.score}/{exam.totalItems}</TD>
                      <TD>{a.percent?.toFixed(1)}%</TD>
                      <TD>
                        <span className={`text-xs px-2 py-0.5 rounded-full ${a.passed ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"}`}>
                          {a.passed ? "PASS" : "FAIL"}
                        </span>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
