import Link from "next/link";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { NewClassForm } from "./NewClassForm";

export default async function FacultyHome() {
  const user = (await getCurrentUser())!;
  const classes = await prisma.class.findMany({
    where: { facultyId: user.facultyId },
    include: { academicYear: true, _count: { select: { enrollments: true, exams: true } } },
    orderBy: { createdAt: "desc" },
  });
  const years = await prisma.academicYear.findMany({ orderBy: { startsOn: "desc" } });

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between">
        <h1 className="text-2xl font-semibold">My classes</h1>
      </div>

      <Card>
        <CardHeader><h2 className="font-medium">New class</h2></CardHeader>
        <CardBody><NewClassForm years={years.map((y) => ({ id: y.id, label: y.label }))} /></CardBody>
      </Card>

      {classes.length === 0 ? (
        <p className="text-slate-600">No classes yet. Create one above.</p>
      ) : (
        <ul className="grid sm:grid-cols-2 gap-4">
          {classes.map((c) => (
            <li key={c.id}>
              <Link href={`/faculty/classes/${c.id}`}>
                <Card className="hover:shadow-md transition-shadow">
                  <CardBody>
                    <div className="font-medium">{c.name}</div>
                    <div className="text-sm text-slate-500">{c.code} · {c.academicYear.label}</div>
                    <div className="text-xs text-slate-500 mt-2">
                      {c._count.enrollments} students · {c._count.exams} exams
                    </div>
                  </CardBody>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
