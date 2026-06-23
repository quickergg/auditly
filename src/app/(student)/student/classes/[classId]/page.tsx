import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { ExamsClient } from "@/app/(student)/student/exams/ExamsClient";

export default async function StudentClassDetailPage({
  params,
}: {
  params: { classId: string };
}) {
  const user = await getCurrentUser();
  if (!user || user.role !== "STUDENT") redirect("/login");

  const classId = params.classId;

  const enrollment = await prisma.classEnrollment.findUnique({
    where: {
      classId_studentId: {
        classId,
        studentId: user.studentId!,
      },
    },
    include: {
      class: {
        include: {
          faculty: true,
          academicYear: true,
        },
      },
    },
  });

  if (!enrollment) redirect("/student/classes");

  const klass = enrollment.class;

  const rawAttempts = await prisma.examAttempt.findMany({
    where: {
      studentId: user.studentId!,
      status: "SUBMITTED",
      exam: { classId },
    },
    include: {
      exam: {
        include: {
          class: {
            include: { faculty: true },
          },
        },
      },
    },
    orderBy: { enteredAt: "desc" },
  });

  const attempts = rawAttempts.map((a) => ({
    ...a,
    exam: {
      ...a.exam,
      resultsPublished: a.exam.resultsPublished,
      score: a.exam.resultsPublished ? a.score : null,
      percent: a.exam.resultsPublished ? a.percent : null,
      passed: a.exam.resultsPublished ? a.passed : null,
    },
  }));

  return (
    <div className="space-y-6">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-2 text-sm" aria-label="Breadcrumb">
        <Link
          href="/student/classes"
          className="text-slate-400 hover:text-slate-600 dark:text-zinc-500 dark:hover:text-zinc-300 transition-colors"
        >
          Classes
        </Link>
        <span className="text-slate-300 dark:text-zinc-600" aria-hidden="true">
          /
        </span>
        <span className="text-slate-700 dark:text-zinc-300 font-medium">
          {klass.code}
        </span>
      </nav>

      {/* Page header */}
      <div>
        <h1 className="page-title">{klass.name}</h1>
        <p className="body-text mt-1">
          {klass.faculty.firstName} {klass.faculty.lastName}
          {klass.academicYear ? ` · ${klass.academicYear.label}` : ""}
        </p>
      </div>

      {/* Exams */}
      <ExamsClient
        attempts={attempts}
        emptyMessage="No exams available for this class yet."
      />
    </div>
  );
}
