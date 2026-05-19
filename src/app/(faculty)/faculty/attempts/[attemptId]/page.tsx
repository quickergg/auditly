import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { AnswerGrid } from "./AnswerGrid";

type Choice = "A" | "B" | "C" | "D" | "E";

export default async function AttemptPage({ params }: { params: { attemptId: string } }) {
  const user = (await getCurrentUser())!;
  const attempt = await prisma.examAttempt.findUnique({
    where: { id: params.attemptId },
    include: {
      exam: { include: { class: true, questions: { orderBy: { number: "asc" } } } },
      student: true,
      answers: true,
    },
  });
  if (!attempt) notFound();
  if (attempt.exam.class.facultyId !== user.facultyId) redirect("/faculty");

  const answerByQuestion = new Map(attempt.answers.map((a) => [a.questionId, a]));
  const grid = attempt.exam.questions.map((q) => ({
    questionId: q.id,
    number: q.number,
    chosen: (answerByQuestion.get(q.id)?.chosen ?? null) as Choice | null,
  }));

  return (
    <div className="space-y-4">
      <Link href={`/faculty/exams/${attempt.examId}/roster`} className="text-sm text-slate-500 hover:underline">← Roster</Link>
      <div>
        <h1 className="text-xl font-semibold">{attempt.exam.title}</h1>
        <p className="text-sm text-slate-500">{attempt.student.studentNumber} · {attempt.student.lastName}, {attempt.student.firstName}</p>
      </div>
      <AnswerGrid
        attemptId={attempt.id}
        submitted={attempt.status === "SUBMITTED"}
        score={attempt.score}
        percent={attempt.percent}
        passed={attempt.passed}
        initial={grid}
      />
    </div>
  );
}
