import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { PrintButton } from "./PrintButton";

export default async function PrintPage({ params }: { params: { attemptId: string } }) {
  const user = await getCurrentUser();
  if (!user || user.role !== "STUDENT") redirect("/login");

  const attempt = await prisma.examAttempt.findUnique({
    where: { id: params.attemptId },
    include: {
      exam: { include: { class: { include: { faculty: true } } } },
      answers: { include: { question: true }, orderBy: { question: { number: "asc" } } },
      student: true,
      feedback: true,
    },
  });
  if (!attempt) notFound();
  if (attempt.studentId !== user.studentId) redirect("/student");
  if (attempt.status !== "SUBMITTED") redirect("/student/exams");

  const topicMap = new Map<string, { correct: number; total: number }>();
  for (const ans of attempt.answers) {
    const topic = ans.question.topic ?? "Uncategorised";
    const b = topicMap.get(topic) ?? { correct: 0, total: 0 };
    b.total += 1;
    if (ans.isCorrect) b.correct += 1;
    topicMap.set(topic, b);
  }
  const topicBreakdown = Array.from(topicMap.entries()).sort(
    (a, b) => b[1].correct / b[1].total - a[1].correct / a[1].total
  );

  const today = new Date().toLocaleDateString("en-PH", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  return (
    <>
      <style>{`
        @media print {
          .no-print { display: none !important; }
          body { background: white; margin: 0; }
          @page { margin: 20mm; }
        }
        body { font-family: sans-serif; background: #f8fafc; }
      `}</style>

      <div className="no-print fixed top-4 right-4 z-10 flex gap-2">
        <a
          href={`/student/exams/${params.attemptId}`}
          className="bg-white text-slate-600 text-sm px-4 py-2 rounded shadow border border-slate-200 hover:bg-slate-50"
        >
          ← Back
        </a>
        <PrintButton />
      </div>

      <div className="max-w-2xl mx-auto p-8 bg-white min-h-screen shadow-sm">
        {/* Header */}
        <div className="text-center mb-6 pb-4 border-b border-slate-200">
          <h1 className="text-2xl font-bold tracking-tight">AUDITLY</h1>
          <p className="text-slate-500 text-sm">
            Polytechnic University of the Philippines — Lopez Campus
          </p>
          <p className="text-slate-400 text-xs mt-1">Exam Result Report</p>
        </div>

        {/* Student + exam info */}
        <table className="w-full mb-6 text-sm">
          <tbody>
            <tr>
              <td className="font-medium w-1/3 pb-1.5 text-slate-600">Student</td>
              <td className="pb-1.5">
                {attempt.student.lastName}, {attempt.student.firstName} (
                {attempt.student.studentNumber})
              </td>
            </tr>
            <tr>
              <td className="font-medium pb-1.5 text-slate-600">Exam</td>
              <td className="pb-1.5">{attempt.exam.title}</td>
            </tr>
            <tr>
              <td className="font-medium pb-1.5 text-slate-600">Class</td>
              <td className="pb-1.5">
                {attempt.exam.class.name} ({attempt.exam.class.code})
              </td>
            </tr>
            <tr>
              <td className="font-medium pb-1.5 text-slate-600">Faculty</td>
              <td className="pb-1.5">
                {attempt.exam.class.faculty.lastName},{" "}
                {attempt.exam.class.faculty.firstName}
              </td>
            </tr>
            <tr>
              <td className="font-medium pb-1.5 text-slate-600">Date</td>
              <td className="pb-1.5">
                {attempt.enteredAt
                  ? new Date(attempt.enteredAt).toLocaleDateString("en-PH", {
                      year: "numeric",
                      month: "long",
                      day: "numeric",
                    })
                  : "—"}
              </td>
            </tr>
          </tbody>
        </table>

        {/* Score summary */}
        <div className="grid grid-cols-3 gap-4 mb-6 text-center">
          <div className="border border-slate-200 rounded-lg p-3">
            <div className="text-slate-500 text-xs mb-1">Score</div>
            <div className="text-2xl font-bold">
              {attempt.score}/{attempt.exam.totalItems}
            </div>
          </div>
          <div className="border border-slate-200 rounded-lg p-3">
            <div className="text-slate-500 text-xs mb-1">Percentage</div>
            <div className="text-2xl font-bold">{attempt.percent?.toFixed(2)}%</div>
            <div className="text-slate-400 text-xs">Passing: {attempt.exam.passingPercent}%</div>
          </div>
          <div className="border border-slate-200 rounded-lg p-3">
            <div className="text-slate-500 text-xs mb-1">Result</div>
            <div
              className={`text-2xl font-bold ${
                attempt.passed ? "text-green-600" : "text-red-600"
              }`}
            >
              {attempt.passed ? "PASSED" : "FAILED"}
            </div>
          </div>
        </div>

        {/* Topic breakdown */}
        {topicBreakdown.length > 0 && (
          <>
            <h2 className="font-semibold text-sm mb-2 text-slate-700">Topic Breakdown</h2>
            <table className="w-full border border-slate-200 text-xs mb-6 rounded overflow-hidden">
              <thead>
                <tr className="bg-slate-50">
                  <th className="text-left p-2 border-b border-slate-200 font-medium">Topic</th>
                  <th className="text-right p-2 border-b border-slate-200 font-medium">Correct</th>
                  <th className="text-right p-2 border-b border-slate-200 font-medium">Total</th>
                  <th className="text-right p-2 border-b border-slate-200 font-medium">%</th>
                </tr>
              </thead>
              <tbody>
                {topicBreakdown.map(([topic, { correct, total }]) => (
                  <tr key={topic} className="border-b border-slate-100 last:border-0">
                    <td className="p-2">{topic}</td>
                    <td className="p-2 text-right">{correct}</td>
                    <td className="p-2 text-right">{total}</td>
                    <td className="p-2 text-right">
                      {((correct / total) * 100).toFixed(0)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}

        {/* Faculty feedback */}
        {attempt.feedback && (
          <>
            <h2 className="font-semibold text-sm mb-2 text-slate-700">Faculty Feedback</h2>
            <div className="border border-slate-200 rounded-lg p-4 space-y-3 mb-6 text-sm">
              {attempt.feedback.remarks && (
                <div>
                  <p className="text-xs font-medium text-slate-500 uppercase tracking-wide mb-1">
                    Remarks
                  </p>
                  <p className="text-slate-700 whitespace-pre-wrap">{attempt.feedback.remarks}</p>
                </div>
              )}
              {attempt.feedback.recommendations && (
                <div>
                  <p className="text-xs font-medium text-slate-500 uppercase tracking-wide mb-1">
                    Recommendations
                  </p>
                  <p className="text-slate-700 whitespace-pre-wrap">
                    {attempt.feedback.recommendations}
                  </p>
                </div>
              )}
              {attempt.feedback.remediation && (
                <div>
                  <p className="text-xs font-medium text-slate-500 uppercase tracking-wide mb-1">
                    Remediation Notes
                  </p>
                  <p className="text-slate-700 whitespace-pre-wrap">
                    {attempt.feedback.remediation}
                  </p>
                </div>
              )}
            </div>
          </>
        )}

        {/* Footer */}
        <p className="text-slate-300 text-xs text-center mt-8 border-t border-slate-100 pt-4">
          Generated by AUDITLY · {today}
        </p>
      </div>
    </>
  );
}
