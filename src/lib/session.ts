import { cookies } from "next/headers";
import { verifySessionToken, type Role } from "@/lib/auth";
import { prisma } from "@/lib/db";

export const SESSION_COOKIE = "auditly_session";

export type CurrentUser = {
  id: string;
  email: string;
  role: Role;
  facultyId?: string;
  studentId?: string;
  firstName?: string;
  lastName?: string;
};

export async function getCurrentUser(): Promise<CurrentUser | null> {
  const token = cookies().get(SESSION_COOKIE)?.value;
  const payload = await verifySessionToken(token);
  if (!payload) return null;

  const u = await prisma.user.findUnique({
    where: { id: payload.sub },
    include: { faculty: true, student: true },
  });
  if (!u) return null;

  return {
    id: u.id,
    email: u.email,
    role: u.role as Role,
    facultyId: u.faculty?.id,
    studentId: u.student?.id,
    firstName: u.faculty?.firstName ?? u.student?.firstName,
    lastName: u.faculty?.lastName ?? u.student?.lastName,
  };
}
