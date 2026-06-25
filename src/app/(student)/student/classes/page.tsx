import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { Card, CardBody } from "@/components/ui/Card";
import { EmptyState } from "@/components/EmptyState";

export default async function StudentClassesPage() {
  const user = await getCurrentUser();
  if (!user || user.role !== "STUDENT") redirect("/login");

  const enrollments = await prisma.classEnrollment.findMany({
    where: { studentId: user.studentId! },
    include: {
      class: {
        include: {
          faculty: true,
          academicYear: true,
          _count: { select: { exams: { where: { archivedAt: null } } } },
        },
      },
    },
  });

  if (enrollments.length === 0) {
    return (
      <div className="space-y-4">
        <h1 className="page-title">Classes</h1>
        <EmptyState
          icon={
            <svg
              className="w-7 h-7"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.5}
                d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.753 0-3.332.477-4.5 1.253"
              />
            </svg>
          }
          title="No classes yet"
          message="Your classes will appear here once you join via an invite link."
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <h1 className="page-title">Classes</h1>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {enrollments.map(({ class: klass }) => {
          const examCount = klass._count.exams;
          return (
            <Link
              key={klass.id}
              href={`/student/classes/${klass.id}`}
              className="block focus-visible:outline-none"
            >
              <Card hoverable className="h-full">
                <CardBody>
                  <p className="mono-label text-brand-600 dark:text-brand-400">
                    {klass.code}
                  </p>
                  <p className="font-semibold text-slate-900 dark:text-zinc-100 mt-1">
                    {klass.name}
                  </p>
                  <p className="text-sm text-slate-500 dark:text-zinc-400 mt-0.5">
                    {klass.faculty.firstName} {klass.faculty.lastName}
                  </p>
                  <p className="text-xs text-slate-400 dark:text-zinc-500 mt-3">
                    {examCount} exam{examCount !== 1 ? "s" : ""}
                  </p>
                </CardBody>
              </Card>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
