import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";

export const runtime = "nodejs";

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;
  const klass = await prisma.class.findUnique({
    where: { id: params.id },
    include: {
      academicYear: true,
      enrollments: { include: { student: { include: { user: true } } } },
      exams: { orderBy: { createdAt: "desc" } },
    },
  });
  if (!klass) return jsonError("Class not found", 404);
  if (klass.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);
  return NextResponse.json({ class: klass });
}
