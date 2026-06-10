import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { AnswerGrid } from "./AnswerGrid";
import { FeedbackForm } from "./FeedbackForm";

type Choice = "A" | "B" | "C" | "D" | "E";

export default async function AttemptPage({ params }: { params: { attemptId: string } }) {
  const user = (await getCurrentUser())!;
  const attempt = await prisma.examAttempt.findUnique({
    where: { id: params.attemptId },
    include: {
      exam: { include: { class: true, questions: { orderBy: { number: "asc" } } } },
      student: true,
      answers: true,
      feedback: true,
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

  const correctChoices = attempt.status === "SUBMITTED"
    ? Object.fromEntries(
        attempt.exam.questions.map((q) => [q.id, q.correctChoice])
      )
    : undefined;

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-4 flex-wrap mb-6">
        <div>
          <nav className="flex items-center gap-2 text-sm mb-2" aria-label="Breadcrumb">
            <Link href="/faculty/classes" className="text-slate-400 hover:text-slate-600 transition-colors">Classes</Link>
            <span className="text-slate-300">/</span>
            <Link href={`/faculty/exams/${attempt.examId}/roster`} className="text-slate-400 hover:text-slate-600 transition-colors">Roster</Link>
            <span className="text-slate-300">/</span>
            <span className="text-slate-700 font-medium">{attempt.student.lastName}, {attempt.student.firstName}</span>
          </nav>
          <h1 className="page-title">{attempt.student.lastName}, {attempt.student.firstName}</h1>
          <p className="body-text mt-1">{attempt.exam.title} · {attempt.exam.class?.code ?? ""}</p>
        </div>
        {attempt.status === "SUBMITTED" && (
          <div className="flex items-center gap-3">
            <span className="metric-hero tabular-nums text-slate-900 dark:text-zinc-100">{attempt.percent?.toFixed(1)}%</span>
            <Badge variant={attempt.passed ? "gold" : "danger"} dot>
              {attempt.passed ? "PASSED" : "FAILED"}
            </Badge>
          </div>
        )}
      </div>
      <AnswerGrid
        attemptId={attempt.id}
        submitted={attempt.status === "SUBMITTED"}
        score={attempt.score}
        percent={attempt.percent}
        passed={attempt.passed}
        initial={grid}
        correctChoices={correctChoices}
      />
      {attempt.status === "SUBMITTED" && (
        <Card>
          <CardHeader>
            <h2 className="font-medium">Faculty Feedback</h2>
            <p className="text-xs text-slate-500">
              {attempt.feedback
                ? "Update your feedback below — the student can see it immediately."
                : "Add feedback for this student — they will be notified when you save."}
            </p>
          </CardHeader>
          <CardBody>
            <FeedbackForm attemptId={attempt.id} initial={attempt.feedback ?? null} />
          </CardBody>
        </Card>
      )}
    </div>
  );
}
