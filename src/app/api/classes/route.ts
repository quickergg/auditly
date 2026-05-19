import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";
import { createClassSchema } from "@/lib/validation/class";

export const runtime = "nodejs";

export async function GET() {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;
  const classes = await prisma.class.findMany({
    where: { facultyId: auth.user.facultyId },
    include: { academicYear: true, _count: { select: { enrollments: true, exams: true } } },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({ classes });
}

export async function POST(req: NextRequest) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;
  const body = await req.json().catch(() => null);
  const parsed = createClassSchema.safeParse(body);
  if (!parsed.success) return jsonError("Invalid input", 400, { issues: parsed.error.issues });

  let academicYearId = parsed.data.academicYearId;
  if (!academicYearId) {
    const active = await prisma.academicYear.findFirst({ where: { isActive: true } });
    if (!active) return jsonError("No active academic year", 409);
    academicYearId = active.id;
  }

  const klass = await prisma.class.create({
    data: {
      name: parsed.data.name,
      code: parsed.data.code,
      facultyId: auth.user.facultyId!,
      academicYearId,
    },
  });
  return NextResponse.json({ class: klass }, { status: 201 });
}
