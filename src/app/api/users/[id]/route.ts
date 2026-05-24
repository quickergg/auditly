import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/rbac";

export const runtime = "nodejs";

export async function PATCH(
  req: Request,
  { params }: { params: { id: string } }
) {
  const auth = await requireRole(["ADMIN"]);
  if (!auth.ok) return auth.response;

  const user = await prisma.user.findUnique({
    where: { id: params.id },
    include: { faculty: true, student: true },
  });
  if (!user) return NextResponse.json({ error: "User not found." }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  // Never allow password changes through this route
  delete body.password;
  delete body.passwordHash;

  if (user.role === "FACULTY") {
    const { email, firstName, lastName, employeeId } = body;

    // Pre-validate uniqueness before transaction
    if (email && email !== user.email) {
      const existing = await prisma.user.findUnique({ where: { email } });
      if (existing) return NextResponse.json({ error: "Email already in use." }, { status: 400 });
    }
    if (employeeId && employeeId !== user.faculty?.employeeId) {
      const existing = await prisma.facultyProfile.findUnique({ where: { employeeId } });
      if (existing && existing.userId !== params.id) {
        return NextResponse.json({ error: "Employee ID already in use." }, { status: 400 });
      }
    }

    try {
      await prisma.$transaction(async (tx) => {
        if (email && email !== user.email) {
          await tx.user.update({ where: { id: params.id }, data: { email } });
        }
        const profilePatch: Record<string, unknown> = {};
        if (firstName) profilePatch.firstName = firstName;
        if (lastName) profilePatch.lastName = lastName;
        if (employeeId && employeeId !== user.faculty?.employeeId) {
          profilePatch.employeeId = employeeId;
        }
        if (Object.keys(profilePatch).length > 0) {
          await tx.facultyProfile.update({ where: { userId: params.id }, data: profilePatch });
        }
      });
    } catch {
      return NextResponse.json({ error: "Failed to update faculty." }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  if (user.role === "STUDENT") {
    const { email, firstName, lastName, studentNumber, yearLevel } = body;

    // Validate yearLevel before transaction
    let level: number | undefined;
    if (yearLevel !== undefined) {
      level = Number(yearLevel);
      if (!Number.isInteger(level) || level < 1 || level > 4) {
        return NextResponse.json({ error: "Year level must be 1–4." }, { status: 400 });
      }
    }

    // Pre-validate uniqueness before transaction
    if (email && email !== user.email) {
      const existing = await prisma.user.findUnique({ where: { email } });
      if (existing) return NextResponse.json({ error: "Email already in use." }, { status: 400 });
    }
    if (studentNumber && studentNumber !== user.student?.studentNumber) {
      const existing = await prisma.studentProfile.findUnique({ where: { studentNumber } });
      if (existing && existing.userId !== params.id) {
        return NextResponse.json({ error: "Student number already in use." }, { status: 400 });
      }
    }

    try {
      await prisma.$transaction(async (tx) => {
        if (email && email !== user.email) {
          await tx.user.update({ where: { id: params.id }, data: { email } });
        }
        const profilePatch: Record<string, unknown> = {};
        if (firstName) profilePatch.firstName = firstName;
        if (lastName) profilePatch.lastName = lastName;
        if (studentNumber && studentNumber !== user.student?.studentNumber) {
          profilePatch.studentNumber = studentNumber;
        }
        if (level !== undefined) {
          profilePatch.yearLevel = level;
        }
        if (Object.keys(profilePatch).length > 0) {
          await tx.studentProfile.update({ where: { userId: params.id }, data: profilePatch });
        }
      });
    } catch {
      return NextResponse.json({ error: "Failed to update student." }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Cannot edit ADMIN users." }, { status: 400 });
}
