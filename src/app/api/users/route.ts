import { NextResponse } from "next/server";
import argon2 from "argon2";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/rbac";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const auth = await requireRole(["ADMIN"]);
  if (!auth.ok) return auth.response;

  const body = await req.json().catch(() => ({}));
  const { role, email, password, firstName, lastName, employeeId } = body;

  if (role !== "FACULTY") {
    return NextResponse.json(
      { error: "Only FACULTY creation is supported via this route." },
      { status: 400 }
    );
  }
  if (!email || !password || !firstName || !lastName || !employeeId) {
    return NextResponse.json({ error: "All fields are required." }, { status: 400 });
  }
  if (typeof password !== "string" || password.length < 8) {
    return NextResponse.json({ error: "Password must be at least 8 characters." }, { status: 400 });
  }

  const existingEmail = await prisma.user.findUnique({ where: { email } });
  if (existingEmail) {
    return NextResponse.json({ error: "Email already registered." }, { status: 400 });
  }

  const existingEmp = await prisma.facultyProfile.findUnique({ where: { employeeId } });
  if (existingEmp) {
    return NextResponse.json({ error: "Employee ID already in use." }, { status: 400 });
  }

  const passwordHash = await argon2.hash(password);

  const user = await prisma.$transaction(async (tx) => {
    const u = await tx.user.create({
      data: { email, passwordHash, role: "FACULTY" },
    });
    await tx.facultyProfile.create({
      data: { userId: u.id, firstName, lastName, employeeId },
    });
    return u;
  });

  return NextResponse.json(
    { id: user.id, email: user.email, firstName, lastName, employeeId },
    { status: 201 }
  );
}
