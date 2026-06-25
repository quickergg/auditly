import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";

export const runtime = "nodejs";

export async function POST(
  _req: Request,
  { params }: { params: { id: string } }
) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;
  if (!auth.user.facultyId) return jsonError("Forbidden", 403);

  const exam = await prisma.exam.findUnique({
    where: { id: params.id },
    include: { class: { select: { facultyId: true } } },
  });
  if (!exam) return jsonError("Not found", 404);
  if (exam.class.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);
  if (exam.archivedAt) return jsonError("Already archived", 409);

  try {
    await prisma.exam.update({
      where: { id: params.id },
      data: { archivedAt: new Date() },
    });
  } catch {
    return jsonError("Failed to archive exam", 500);
  }
  return NextResponse.json({});
}
