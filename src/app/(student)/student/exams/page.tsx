import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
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
    <div className="space-y-6">
      <div>
        <h1 className="page-title">Exam History</h1>
        <p className="body-text mt-1">Your submitted exam results and performance records.</p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-700">All Results</h2>
            <span className="text-xs text-slate-400">{attempts.length} result{attempts.length !== 1 ? "s" : ""}</span>
          </div>
        </CardHeader>
        <CardBody>
          {attempts.length === 0 ? (
            <div className="text-center py-12">
              <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100">
                <svg className="h-6 w-6 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                    d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                </svg>
              </div>
              <p className="text-sm font-semibold text-slate-700 mb-1">No results yet</p>
              <p className="text-sm text-slate-400">
                Results will appear here once your faculty submits your scores.
              </p>
            </div>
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
                      <TD>
                        <span className="font-medium text-slate-900">{a.exam.title}</span>
                      </TD>
                      <TD>
                        <span className="font-mono text-xs text-slate-500">{a.exam.class.code}</span>
                      </TD>
                      <TD>
                        {a.exam.class.faculty.lastName}, {a.exam.class.faculty.firstName}
                      </TD>
                      <TD>
                        <span className="tabular-nums">{a.score}/{a.exam.totalItems}</span>
                      </TD>
                      <TD>
                        <span
                          className={`font-semibold tabular-nums ${
                            (a.percent ?? 0) >= a.exam.passingPercent ? "text-green-600" : "text-red-500"
                          }`}
                        >
                          {a.percent?.toFixed(1)}%
                        </span>
                      </TD>
                      <TD>
                        <Badge variant={a.passed ? "success" : "danger"}>
                          {a.passed ? "PASS" : "FAIL"}
                        </Badge>
                      </TD>
                      <TD>
                        <Link
                          href={`/student/exams/${a.id}`}
                          className="text-xs text-indigo-600 hover:text-indigo-800 font-medium hover:underline transition-colors"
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
