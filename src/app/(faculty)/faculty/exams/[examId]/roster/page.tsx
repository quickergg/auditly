import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { RosterTable } from "./RosterTable";

type Status = "DRAFT" | "PUBLISHED" | "CLOSED";
type AttemptStatus = "IN_PROGRESS" | "SUBMITTED";

export default async function RosterPage({ params }: { params: { examId: string } }) {
  const user = (await getCurrentUser())!;
  const exam = await prisma.exam.findUnique({
    where: { id: params.examId },
    include: {
      questions: {
        orderBy: { number: "asc" },
        select: { id: true, number: true },
      },
      class: {
        include: {
          enrollments: { include: { student: { include: { user: true } } } },
        },
      },
      attempts: {
        include: {
          answers: { select: { questionId: true, chosen: true } },
        },
      },
    },
  });
  if (!exam) notFound();
  if (exam.class.facultyId !== user.facultyId) redirect("/faculty");

  const attemptByStudent = new Map(exam.attempts.map((a) => [a.studentId, a]));
  const rows = exam.class.enrollments.map((e) => {
    const a = attemptByStudent.get(e.student.id) ?? null;
    return {
      studentId: e.student.id,
      studentNumber: e.student.studentNumber,
      firstName: e.student.firstName,
      lastName: e.student.lastName,
      attempt: a
        ? {
            id: a.id,
            status: a.status as AttemptStatus,
            score: a.score,
            percent: a.percent,
            passed: a.passed,
            answers: a.answers.map((ans) => ({
              questionId: ans.questionId,
              chosen: ans.chosen,
            })),
          }
        : null,
    };
  });

  const enrolledStudents = exam.class.enrollments.map((e) => ({
    id: e.student.id,
    studentNumber: e.student.studentNumber,
    firstName: e.student.firstName,
    lastName: e.student.lastName,
  }));

  const submittedCount = exam.attempts.filter((a) => a.status === "SUBMITTED").length;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-sm">
        <Link href="/faculty/classes" className="text-slate-400 hover:text-slate-600 transition-colors">Classes</Link>
        <span className="text-slate-300">/</span>
        <Link href={`/faculty/exams/${exam.id}`} className="text-slate-400 hover:text-slate-600 transition-colors">{exam.title}</Link>
        <span className="text-slate-300">/</span>
        <span className="text-slate-600 font-medium">Answer Entry</span>
      </div>

      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="page-title">Answer Entry</h1>
          <p className="body-text mt-0.5">
            {exam.class.enrollments.length} students · {exam.totalItems} questions · pass at {exam.passingPercent}%
          </p>
        </div>
        <div className="text-right text-sm text-slate-500">
          <div className="font-semibold text-slate-900 dark:text-zinc-100 text-lg">{submittedCount}/{exam.class.enrollments.length}</div>
          <div>submitted</div>
        </div>
      </div>

      {exam.status !== "DRAFT" && exam.class.enrollments.length > 0 && (
        <div className="flex items-start gap-3 rounded-lg bg-slate-50 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 px-4 py-3">
          <svg className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <p className="text-sm text-slate-600 dark:text-zinc-300">
            Click a student row to open the answer sheet. Enter the letter (A–E) each student chose for each question — the system calculates and saves scores automatically.
          </p>
        </div>
      )}

      {exam.status === "DRAFT" && (
        <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-4 py-2.5">
          This exam is still a <strong>draft</strong>.{" "}
          <Link href={`/faculty/exams/${exam.id}`} className="underline font-medium hover:text-amber-900">
            Activate the exam →
          </Link>{" "}
          before entering student answers.
        </p>
      )}

      {exam.class.enrollments.length === 0 ? (
        <p className="text-sm text-slate-500 bg-slate-50 border border-slate-200 rounded-md px-4 py-2.5">
          No students enrolled yet.{" "}
          <Link href={`/faculty/classes/${exam.classId}`} className="underline hover:text-slate-800">
            Go to the class page
          </Link>{" "}
          to add students.
        </p>
      ) : (
        <RosterTable
          examId={exam.id}
          examStatus={exam.status as Status}
          passingPercent={exam.passingPercent}
          totalItems={exam.totalItems}
          questions={exam.questions}
          rows={rows}
          enrolledStudents={enrolledStudents}
        />
      )}
    </div>
  );
}
