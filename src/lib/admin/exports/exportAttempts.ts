import type { PrismaClient } from "@prisma/client";
import { toCsv } from "./toCsv";

export async function exportAttempts(
  prisma: PrismaClient
): Promise<{ csv: string; filename: string }> {
  const today = new Date().toISOString().slice(0, 10);

  // "All final-state attempts" — currently SUBMITTED.
  // If Phase 2 adds GRADED/REVISED states, expand this filter.
  const attempts = await prisma.examAttempt.findMany({
    where: { status: "SUBMITTED" },
    include: {
      student: { select: { studentNumber: true, firstName: true, lastName: true } },
      exam: {
        select: {
          title: true,
          resultsPublished: true,
          class: { select: { code: true } },
        },
      },
      enteredBy: { select: { firstName: true, lastName: true } },
    },
    orderBy: { enteredAt: "desc" },
  });

  const headers = [
    "Student Number",
    "Student Name",
    "Exam Title",
    "Class Code",
    "Score",
    "Percentage",
    "Pass / Fail",
    "Results Published",
    "Encoded Date",
    "Encoded By",
  ];

  const rows = attempts.map((a) => {
    const passLabel =
      a.passed === true ? "Pass" : a.passed === false ? "Fail" : "—";

    return [
      a.student.studentNumber,
      `${a.student.firstName} ${a.student.lastName}`,
      a.exam.title,
      a.exam.class.code,
      a.score?.toString() ?? "—",
      a.percent != null ? a.percent.toFixed(1) : "—",
      passLabel,
      a.exam.resultsPublished ? "Yes" : "No",
      a.enteredAt ? a.enteredAt.toISOString().slice(0, 10) : "—",
      a.enteredBy
        ? `${a.enteredBy.firstName} ${a.enteredBy.lastName}`
        : "—",
    ];
  });

  return { csv: toCsv(headers, rows), filename: `attempts_${today}.csv` };
}
