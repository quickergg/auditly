import { PrismaClient } from "@prisma/client";
import argon2 from "argon2";

const prisma = new PrismaClient();

async function main() {
  await prisma.attemptAnswer.deleteMany();
  await prisma.examAttempt.deleteMany();
  await prisma.question.deleteMany();
  await prisma.exam.deleteMany();
  await prisma.classEnrollment.deleteMany();
  await prisma.class.deleteMany();
  await prisma.academicYear.deleteMany();
  await prisma.facultyProfile.deleteMany();
  await prisma.studentProfile.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.user.deleteMany();

  const pwHash = await argon2.hash("password123");

  await prisma.user.create({
    data: { email: "admin@auditly.local", passwordHash: pwHash, role: "ADMIN" },
  });

  const facultyUser = await prisma.user.create({
    data: {
      email: "faculty@auditly.local",
      passwordHash: pwHash,
      role: "FACULTY",
      faculty: {
        create: {
          firstName: "Maria",
          lastName: "Santos",
          employeeId: "EMP-0001",
        },
      },
    },
    include: { faculty: true },
  });

  const year = await prisma.academicYear.create({
    data: {
      label: "2025-2026",
      startsOn: new Date("2025-08-01"),
      endsOn: new Date("2026-05-31"),
      isActive: true,
    },
  });

  const klass = await prisma.class.create({
    data: {
      name: "BSA 4-A Qualifying Exam",
      code: "BSA-4A-QE",
      facultyId: facultyUser.faculty!.id,
      academicYearId: year.id,
    },
  });

  const students = [
    { firstName: "Juan",   lastName: "Dela Cruz", studentNumber: "2022-00001", yearLevel: 4, email: "juan@auditly.local" },
    { firstName: "Liza",   lastName: "Reyes",     studentNumber: "2022-00002", yearLevel: 4, email: "liza@auditly.local" },
    { firstName: "Andres", lastName: "Bonifacio", studentNumber: "2022-00003", yearLevel: 4, email: "andres@auditly.local" },
  ];

  for (const s of students) {
    const u = await prisma.user.create({
      data: {
        email: s.email,
        passwordHash: pwHash,
        role: "STUDENT",
        student: {
          create: {
            firstName: s.firstName,
            lastName: s.lastName,
            studentNumber: s.studentNumber,
            yearLevel: s.yearLevel,
          },
        },
      },
      include: { student: true },
    });
    await prisma.classEnrollment.create({
      data: { classId: klass.id, studentId: u.student!.id },
    });
  }

  console.log("Seeded:");
  console.log("  admin@auditly.local / password123");
  console.log("  faculty@auditly.local / password123");
  console.log("  juan@auditly.local / password123 (and 2 more students)");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
