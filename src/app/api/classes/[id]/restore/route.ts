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

  const klass = await prisma.class.findUnique({ where: { id: params.id } });
  if (!klass) return jsonError("Not found", 404);
  if (klass.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);
  if (!klass.archivedAt) return jsonError("Not archived", 409);

  try {
    await prisma.class.update({
      where: { id: params.id },
      data: { archivedAt: null },
    });
  } catch {
    return jsonError("Failed to restore class", 500);
  }
  return NextResponse.json({});
}
