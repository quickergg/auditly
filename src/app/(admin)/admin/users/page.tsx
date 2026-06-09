import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { type FacultyRow } from "./FacultyList";
import { type StudentRow } from "./StudentList";
import { UsersShell } from "./UsersShell";

export default async function UsersPage() {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") redirect("/login");

  const [facultyUsers, studentUsers] = await Promise.all([
    prisma.user.findMany({
      where: { role: "FACULTY" },
      include: { faculty: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.user.findMany({
      where: { role: "STUDENT" },
      include: { student: true },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const faculty: FacultyRow[] = facultyUsers
    .filter((u): u is typeof u & { faculty: NonNullable<typeof u.faculty> } => u.faculty !== null)
    .map((u) => ({
      id: u.id,
      facultyId: u.faculty.id,
      firstName: u.faculty.firstName,
      lastName: u.faculty.lastName,
      employeeId: u.faculty.employeeId,
      email: u.email,
      joinedAt: new Date(u.createdAt).toLocaleDateString(),
    }));

  const students: StudentRow[] = studentUsers
    .filter((u): u is typeof u & { student: NonNullable<typeof u.student> } => u.student !== null)
    .map((u) => ({
      id: u.id,
      studentId: u.student.id,
      firstName: u.student.firstName,
      lastName: u.student.lastName,
      studentNumber: u.student.studentNumber,
      yearLevel: u.student.yearLevel,
      email: u.email,
      joinedAt: new Date(u.createdAt).toLocaleDateString(),
    }));

  return <UsersShell faculty={faculty} students={students} />;
}
