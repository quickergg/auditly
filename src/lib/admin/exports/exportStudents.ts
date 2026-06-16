import type { PrismaClient } from "@prisma/client";
import { toCsv } from "./toCsv";

export async function exportStudents(
  prisma: PrismaClient
): Promise<{ csv: string; filename: string }> {
  const today = new Date().toISOString().slice(0, 10);

  const students = await prisma.studentProfile.findMany({
    include: {
      user: {
        select: { id: true, email: true, createdAt: true },
      },
      attempts: {
        where: { status: "SUBMITTED", percent: { not: null } },
        select: { percent: true, passed: true },
      },
    },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
  });

  const headers = [
    "Student Number",
    "First Name",
    "Last Name",
    "Email",
    "Year Level",
    "Exams Taken",
    "Average Score (%)",
    "Pass Count",
    "Fail Count",
    "Account Created",
  ];

  const rows = students.map((s) => {
    const examsTaken = s.attempts.length;
    const passCount = s.attempts.filter((a) => a.passed === true).length;
    const failCount = s.attempts.filter((a) => a.passed === false).length;
    const avgScore =
      examsTaken === 0
        ? ""
        : (
            s.attempts.reduce((sum, a) => sum + (a.percent ?? 0), 0) /
            examsTaken
          ).toFixed(1);

    return [
      s.studentNumber,
      s.firstName,
      s.lastName,
      s.user.email,
      s.yearLevel.toString(),
      examsTaken.toString(),
      avgScore,
      passCount.toString(),
      failCount.toString(),
      s.user.createdAt.toISOString().slice(0, 10),
    ];
  });

  return { csv: toCsv(headers, rows), filename: `students_${today}.csv` };
}
