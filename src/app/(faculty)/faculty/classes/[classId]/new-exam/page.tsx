import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { NewExamForm } from "./NewExamForm";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";

export default async function NewExamPage({ params }: { params: { classId: string } }) {
  const cls = await prisma.class.findUnique({
    where: { id: params.classId },
    select: { id: true, code: true },
  });
  if (!cls) notFound();

  return (
    <div className="max-w-2xl">
      <nav className="flex items-center gap-2 text-sm mb-6">
        <Link href="/faculty/classes" className="text-slate-400 hover:text-slate-600 transition-colors">Classes</Link>
        <span className="text-slate-300">/</span>
        <Link href={`/faculty/classes/${cls.id}`} className="text-slate-400 hover:text-slate-600 transition-colors">{cls.code}</Link>
        <span className="text-slate-300">/</span>
        <span className="text-slate-700 font-medium">New Exam</span>
      </nav>
      <Card>
        <CardHeader><h1 className="text-base font-semibold text-slate-900 dark:text-zinc-100">Create New Exam</h1></CardHeader>
        <CardBody><NewExamForm classId={cls.id} /></CardBody>
      </Card>
    </div>
  );
}
