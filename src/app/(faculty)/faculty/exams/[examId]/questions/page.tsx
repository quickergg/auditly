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
      <Link href={`/faculty/exams/${exam.id}`} className="text-sm text-slate-500 hover:underline">← {exam.title}</Link>
      <h1 className="text-xl font-semibold">Questions — {exam.title}</h1>
      <p className="text-sm text-slate-500">{exam.totalItems} items. {exam.status === "DRAFT" ? "Editable." : "Read-only (exam not in DRAFT)."}</p>
      <QuestionsEditor
        examId={exam.id}
        readOnly={exam.status !== "DRAFT"}
        totalItems={exam.totalItems}
        initial={exam.questions.map((q) => ({
          number: q.number, prompt: q.prompt,
          choiceA: q.choiceA, choiceB: q.choiceB, choiceC: q.choiceC, choiceD: q.choiceD, choiceE: q.choiceE,
          correctChoice: q.correctChoice as Choice,
          topic: q.topic ?? "",
        }))}
      />
    </div>
  );
}
