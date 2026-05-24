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

  const klass = await prisma.class.findUnique({ where: { id: params.id } });
  if (!klass) return jsonError("Not found", 404);
  if (klass.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);

  await prisma.class.update({
    where: { id: params.id },
    data: { archivedAt: new Date() },
  });
  return NextResponse.json({});
}
