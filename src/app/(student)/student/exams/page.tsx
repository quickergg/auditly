import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";

export default async function ExamHistoryPage() {
  const user = await getCurrentUser();
  if (!user || user.role !== "STUDENT") redirect("/login");

  const attempts = await prisma.examAttempt.findMany({
    where: { studentId: user.studentId!, status: "SUBMITTED" },
    include: {
      exam: { include: { class: { include: { faculty: true } } } },
    },
    orderBy: { enteredAt: "desc" },
  });

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Exam History</h1>
      <Card>
        <CardHeader>
          <h2 className="font-medium">All Results</h2>
        </CardHeader>
        <CardBody>
          {attempts.length === 0 ? (
            <p className="text-sm text-slate-500 py-4 text-center">
              No exam results yet. Results will appear here once your faculty submits your scores.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <THead>
                  <TR>
                    <TH>Date</TH>
                    <TH>Exam</TH>
                    <TH>Class</TH>
                    <TH>Faculty</TH>
                    <TH>Score</TH>
                    <TH>%</TH>
                    <TH>Result</TH>
                    <TH></TH>
                  </TR>
                </THead>
                <TBody>
                  {attempts.map((a) => (
                    <TR key={a.id}>
                      <TD>
                        {a.enteredAt
                          ? new Date(a.enteredAt).toLocaleDateString("en-PH", {
                              year: "numeric",
                              month: "short",
                              day: "numeric",
                            })
                          : "—"}
                      </TD>
                      <TD>{a.exam.title}</TD>
                      <TD>{a.exam.class.code}</TD>
                      <TD>
                        {a.exam.class.faculty.lastName}, {a.exam.class.faculty.firstName}
                      </TD>
                      <TD>
                        {a.score}/{a.exam.totalItems}
                      </TD>
                      <TD>{a.percent?.toFixed(1)}%</TD>
                      <TD>
                        <span
                          className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                            a.passed
                              ? "bg-green-100 text-green-800"
                              : "bg-red-100 text-red-800"
                          }`}
                        >
                          {a.passed ? "PASS" : "FAIL"}
                        </span>
                      </TD>
                      <TD>
                        <Link
                          href={`/student/exams/${a.id}`}
                          className="text-xs text-blue-600 hover:underline"
                        >
                          View →
                        </Link>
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
