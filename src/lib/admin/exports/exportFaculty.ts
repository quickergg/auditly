import type { PrismaClient } from "@prisma/client";
import { toCsv } from "./toCsv";

export async function exportFaculty(
  prisma: PrismaClient
): Promise<{ csv: string; filename: string }> {
  const today = new Date().toISOString().slice(0, 10);

  const faculty = await prisma.facultyProfile.findMany({
    include: {
      user: { select: { email: true, createdAt: true } },
      classes: {
        include: {
          exams: { select: { id: true } },
          enrollments: { select: { studentId: true } },
        },
      },
    },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
  });

  const headers = [
    "Employee ID",
    "First Name",
    "Last Name",
    "Email",
    "Classes Count",
    "Exams Created",
    "Students Handled",
    "Account Created",
  ];

  const rows = faculty.map((f) => {
    const classCount = f.classes.length;
    const examCount = f.classes.reduce((sum, c) => sum + c.exams.length, 0);
    const studentIds = new Set(
      f.classes.flatMap((c) => c.enrollments.map((e) => e.studentId))
    );

    return [
      f.employeeId,
      f.firstName,
      f.lastName,
      f.user.email,
      classCount.toString(),
      examCount.toString(),
      studentIds.size.toString(),
      f.user.createdAt.toISOString().slice(0, 10),
    ];
  });

  return { csv: toCsv(headers, rows), filename: `faculty_${today}.csv` };
}
