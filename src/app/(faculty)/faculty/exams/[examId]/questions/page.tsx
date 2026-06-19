import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { QuestionsEditor } from "./QuestionsEditor";

type Choice = "A" | "B" | "C" | "D" | "E";

export default async function QuestionsPage({ params }: { params: { examId: string } }) {
  const user = (await getCurrentUser())!;
  const exam = await prisma.exam.findUnique({
    where: { id: params.examId },
    include: { class: true, questions: { orderBy: { number: "asc" } } },
  });
  if (!exam) notFound();
  if (exam.class.facultyId !== user.facultyId) redirect("/faculty");

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-sm">
        <Link href="/faculty/classes" className="text-slate-400 hover:text-slate-600 transition-colors">Classes</Link>
        <span className="text-slate-300">/</span>
        <Link href={`/faculty/exams/${exam.id}`} className="text-slate-400 hover:text-slate-600 transition-colors">
          {exam.title}
        </Link>
        <span className="text-slate-300">/</span>
        <span className="text-slate-600 font-medium">Questions</span>
      </div>
      <div>
        <h1 className="page-title">Questions</h1>
        <p className="body-text mt-1">
          {exam.title} · {exam.totalItems} items ·{" "}
          {exam.status === "DRAFT" ? "Draft — editable" : exam.status === "PUBLISHED" ? "Active — read-only" : "Closed — read-only"}
        </p>
      </div>
      <QuestionsEditor
        examId={exam.id}
        readOnly={exam.status !== "DRAFT"}
        totalItems={exam.totalItems}
        initial={exam.questions.map((q) => ({
          id: q.id,
          number: q.number,
          prompt: q.prompt,
          choiceA: q.choiceA, choiceB: q.choiceB, choiceC: q.choiceC,
          choiceD: q.choiceD, choiceE: q.choiceE,
          correctChoice: q.correctChoice as Choice,
          topic: q.topic ?? "",
          aiDifficulty: q.aiDifficulty ?? undefined,
          aiCognitiveLevel: q.aiCognitiveLevel ?? undefined,
          choicesMeta: q.choicesMeta ?? undefined,
        }))}
      />
    </div>
  );
}
