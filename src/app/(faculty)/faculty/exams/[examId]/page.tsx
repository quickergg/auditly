import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ExamHeader } from "./ExamHeader";

type Status = "DRAFT" | "PUBLISHED" | "CLOSED";

export default async function ExamPage({
  params, searchParams,
}: {
  params: { examId: string };
  searchParams: { tab?: string };
}) {
  const user = (await getCurrentUser())!;
  const exam = await prisma.exam.findUnique({
    where: { id: params.examId },
    include: { class: true, questions: { orderBy: { number: "asc" } } },
  });
  if (!exam) notFound();
  if (exam.class.facultyId !== user.facultyId) redirect("/faculty");

  const tab = searchParams.tab ?? "questions";

  return (
    <div className="space-y-4">
      <Link href={`/faculty/classes/${exam.classId}`} className="text-sm text-slate-500 hover:underline">← {exam.class.name}</Link>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">{exam.title}</h1>
          <p className="text-sm text-slate-500">{exam.totalItems} items · pass at {exam.passingPercent}%</p>
        </div>
        <ExamHeader examId={exam.id} status={exam.status as Status} />
      </div>

      <nav className="border-b border-slate-200 flex gap-4 text-sm">
        <Link href={`/faculty/exams/${exam.id}?tab=questions`}
          className={`pb-2 -mb-px ${tab === "questions" ? "border-b-2 border-slate-900 font-medium" : "text-slate-500"}`}>
          Questions ({exam.questions.length}/{exam.totalItems})
        </Link>
        <Link href={`/faculty/exams/${exam.id}?tab=roster`}
          className={`pb-2 -mb-px ${tab === "roster" ? "border-b-2 border-slate-900 font-medium" : "text-slate-500"}`}>
          Roster & answers
        </Link>
        <Link href={`/faculty/exams/${exam.id}/results`} className="pb-2 -mb-px text-slate-500">Results</Link>
      </nav>

      {tab === "questions" && (
        <Card>
          <CardHeader><h2 className="font-medium">Questions editor</h2></CardHeader>
          <CardBody>
            <p className="text-sm text-slate-500">Question editor lives at <Link className="underline" href={`/faculty/exams/${exam.id}/questions`}>this page</Link>.</p>
          </CardBody>
        </Card>
      )}

      {tab === "roster" && (
        <Card>
          <CardHeader><h2 className="font-medium">Roster</h2></CardHeader>
          <CardBody>
            <p className="text-sm text-slate-500">Roster + answer entry lives at <Link className="underline" href={`/faculty/exams/${exam.id}/roster`}>this page</Link>.</p>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
