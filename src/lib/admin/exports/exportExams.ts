import type { PrismaClient } from "@prisma/client";
import { toCsv } from "./toCsv";

export async function exportExams(
  prisma: PrismaClient
): Promise<{ csv: string; filename: string }> {
  const today = new Date().toISOString().slice(0, 10);

  const exams = await prisma.exam.findMany({
    include: {
      class: {
        include: {
          faculty: { select: { firstName: true, lastName: true } },
        },
      },
      attempts: {
        where: { status: "SUBMITTED", percent: { not: null } },
        select: { percent: true },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  const headers = [
    "Title",
    "Class Code",
    "Faculty Name",
    "Total Items",
    "Passing %",
    "Attempt Count",
    "Results Published",
    "Average Score (%)",
    "Created Date",
  ];

  const rows = exams.map((e) => {
    const attemptCount = e.attempts.length;
    const avgScore =
      attemptCount === 0
        ? ""
        : (
            e.attempts.reduce((sum, a) => sum + (a.percent ?? 0), 0) /
            attemptCount
          ).toFixed(1);

    return [
      e.title,
      e.class.code,
      `${e.class.faculty.firstName} ${e.class.faculty.lastName}`,
      e.totalItems.toString(),
      e.passingPercent.toString(),
      attemptCount.toString(),
      e.resultsPublished ? "Yes" : "No",
      avgScore,
      e.createdAt.toISOString().slice(0, 10),
    ];
  });

  return { csv: toCsv(headers, rows), filename: `exams_${today}.csv` };
}
