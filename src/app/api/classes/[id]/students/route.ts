import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";
import { addStudentSchema } from "@/lib/validation/student";
import { hashPassword } from "@/lib/password";

export const runtime = "nodejs";

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;

  const klass = await prisma.class.findUnique({ where: { id: params.id } });
  if (!klass) return jsonError("Class not found", 404);
  if (klass.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);

  const body = await req.json().catch(() => null);
  const parsed = addStudentSchema.safeParse(body);
  if (!parsed.success) return jsonError("Invalid input", 400, { issues: parsed.error.issues });
  const d = parsed.data;

  try {
    const passwordHash = await hashPassword(d.password);
    const result = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: d.email,
          passwordHash,
          role: "STUDENT",
          student: {
            create: {
              firstName: d.firstName,
              lastName: d.lastName,
              studentNumber: d.studentNumber,
              yearLevel: d.yearLevel,
            },
          },
        },
        include: { student: true },
      });
      await tx.classEnrollment.create({
        data: { classId: klass.id, studentId: user.student!.id },
      });
      return user;
    });
    return NextResponse.json({ studentId: result.student!.id }, { status: 201 });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return jsonError("Email or student number already exists", 409);
    }
    throw e;
  }
}
