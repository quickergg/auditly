import { NewExamForm } from "./NewExamForm";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import Link from "next/link";

export default function NewExamPage({ params }: { params: { classId: string } }) {
  return (
    <div className="max-w-xl">
      <Link href={`/faculty/classes/${params.classId}`} className="text-sm text-slate-500 hover:underline">← Back to class</Link>
      <Card className="mt-3">
        <CardHeader><h1 className="text-lg font-semibold">New exam</h1></CardHeader>
        <CardBody><NewExamForm classId={params.classId} /></CardBody>
      </Card>
    </div>
  );
}
