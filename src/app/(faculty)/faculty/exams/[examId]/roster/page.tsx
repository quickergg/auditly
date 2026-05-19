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
      class: {
        include: {
          enrollments: { include: { student: { include: { user: true } } } },
        },
      },
      attempts: true,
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
          }
        : null,
    };
  });

  return (
    <div className="space-y-4">
      <Link href={`/faculty/exams/${exam.id}`} className="text-sm text-slate-500 hover:underline">← {exam.title}</Link>
      <h1 className="text-xl font-semibold">Roster & answer entry</h1>
      {exam.status === "DRAFT" && (
        <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded p-2">
          Exam is still in DRAFT. Publish it before creating attempts.
        </p>
      )}
      <RosterTable examId={exam.id} examStatus={exam.status as Status} rows={rows} />
    </div>
  );
}
