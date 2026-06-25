import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";
import { buildActiveInviteWhere, generateInviteToken } from "@/lib/invite";

export const runtime = "nodejs";

export async function POST(
  _req: NextRequest,
  { params }: { params: { id: string } },
) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;

  const klass = await prisma.class.findUnique({ where: { id: params.id } });
  if (!klass) return jsonError("Class not found", 404);
  if (klass.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);

  const existing = await prisma.classInvite.findFirst({
    where: buildActiveInviteWhere(params.id),
  });

  if (existing) {
    return NextResponse.json({
      token: existing.token,
      createdAt: existing.createdAt.toISOString(),
    });
  }

  const invite = await prisma.classInvite.create({
    data: { classId: params.id, token: generateInviteToken() },
  });

  return NextResponse.json(
    { token: invite.token, createdAt: invite.createdAt.toISOString() },
    { status: 201 },
  );
}
