import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";
import { createExamSchema } from "@/lib/validation/exam";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;
  const classId = req.nextUrl.searchParams.get("classId");
  if (!classId) return jsonError("classId required", 400);
  const klass = await prisma.class.findUnique({ where: { id: classId } });
  if (!klass || klass.facultyId !== auth.user.facultyId) return jsonError("Not found", 404);
  const exams = await prisma.exam.findMany({
    where: { classId },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({ exams });
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;
  const body = await req.json().catch(() => null);
  const parsed = createExamSchema.safeParse(body);
  if (!parsed.success) return jsonError("Invalid input", 400, { issues: parsed.error.issues });

  const klass = await prisma.class.findUnique({ where: { id: parsed.data.classId } });
  if (!klass || klass.facultyId !== auth.user.facultyId) return jsonError("Class not found", 404);

  const exam = await prisma.exam.create({
    data: {
      classId: parsed.data.classId,
      title: parsed.data.title,
      instructions: parsed.data.instructions ?? "",
      passingPercent: parsed.data.passingPercent ?? 75,
      totalItems: 75,
    },
  });
  return NextResponse.json({ exam }, { status: 201 });
}
