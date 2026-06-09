import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";

export default async function ExamDetailPage({ params }: { params: { attemptId: string } }) {
  const user = await getCurrentUser();
  if (!user || user.role !== "STUDENT") redirect("/login");

  const attempt = await prisma.examAttempt.findUnique({
    where: { id: params.attemptId },
    include: {
      exam: { include: { class: { include: { faculty: true } } } },
      answers: { include: { question: true }, orderBy: { question: { number: "asc" } } },
      feedback: true,
    },
  });
  if (!attempt) notFound();
  if (attempt.studentId !== user.studentId) redirect("/student");
  if (attempt.status !== "SUBMITTED") redirect("/student/exams");

  const correct   = attempt.answers.filter(a => a.isCorrect).length;
  const incorrect = attempt.answers.filter(a => !a.isCorrect && a.chosen).length;
  const blank     = attempt.answers.filter(a => !a.chosen).length;

  return (
    <div className="space-y-6 max-w-3xl">
      {/* Back link + score hero */}
      <div className="mb-6">
        <Link href="/student/exams" className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-slate-600 transition-colors mb-4">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M15 19l-7-7 7-7" /></svg>
          Back to My Exams
        </Link>
        <h1 className="page-title">{attempt.exam.title}</h1>
        <p className="body-text mt-1">
          {attempt.exam.class?.code ?? ""}
          {attempt.enteredAt
            ? ` · ${new Date(attempt.enteredAt).toLocaleDateString("en-PH", { year: "numeric", month: "long", day: "numeric" })}`
            : ""}
        </p>
        <div className="flex items-center gap-4 mt-4">
          <span className="text-5xl font-bold tabular-nums text-slate-900">{attempt.percent?.toFixed(1)}%</span>
          <Badge variant={attempt.passed ? "gold" : "danger"} dot>
            {attempt.passed ? "PASSED" : "FAILED"}
          </Badge>
        </div>
      </div>

      {/* Score summary stats */}
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-emerald-50 rounded-xl p-4 text-center">
          <p className="text-2xl font-bold text-emerald-600 tabular-nums">{correct}</p>
          <p className="text-xs text-emerald-700 font-medium mt-0.5">Correct</p>
        </div>
        <div className="bg-red-50 rounded-xl p-4 text-center">
          <p className="text-2xl font-bold text-red-500 tabular-nums">{incorrect}</p>
          <p className="text-xs text-red-600 font-medium mt-0.5">Incorrect</p>
        </div>
        <div className="bg-slate-50 rounded-xl p-4 text-center">
          <p className="text-2xl font-bold text-slate-400 tabular-nums">{blank}</p>
          <p className="text-xs text-slate-500 font-medium mt-0.5">Blank</p>
        </div>
      </div>

      {/* Answer breakdown */}
      <Card>
        <CardHeader>
          <h2 className="card-title">Answer Breakdown</h2>
        </CardHeader>
        <CardBody className="p-0">
          <Table density="comfortable">
            <THead>
              <TR>
                <TH>#</TH>
                <TH>Your Answer</TH>
                <TH>Correct Answer</TH>
                <TH>Result</TH>
              </TR>
            </THead>
            <TBody>
              {attempt.answers.map((ans, i) => (
                <TR
                  key={ans.id}
                  className={ans.isCorrect ? "bg-emerald-50/40" : ans.chosen ? "bg-red-50/40" : ""}
                >
                  <TD><span className="mono-label text-slate-400">{i + 1}</span></TD>
                  <TD><span className="font-mono font-semibold">{ans.chosen ?? "—"}</span></TD>
                  <TD><span className="font-mono font-semibold text-emerald-700">{ans.question?.correctChoice ?? "—"}</span></TD>
                  <TD>
                    {ans.isCorrect
                      ? <span className="text-emerald-600 font-bold">✓</span>
                      : ans.chosen
                        ? <span className="text-red-500 font-bold">✗</span>
                        : <span className="text-slate-400">—</span>
                    }
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </CardBody>
      </Card>
    </div>
  );
}
