import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/rbac";

export const runtime = "nodejs";

export async function POST(
  _req: NextRequest,
  { params }: { params: { token: string } },
) {
  const auth = await requireRole(["STUDENT"]);
  if (!auth.ok) return auth.response;

  const now = new Date();
  const invite = await prisma.classInvite.findUnique({
    where: { token: params.token },
  });

  const isActive =
    invite !== null &&
    invite.revokedAt === null &&
    (invite.expiresAt === null || invite.expiresAt > now);

  if (!isActive) {
    return NextResponse.json({ error: "invalid_invite" }, { status: 400 });
  }

  const studentId = auth.user.studentId!;
  const classId = invite.classId;

  const existing = await prisma.classEnrollment.findUnique({
    where: { classId_studentId: { classId, studentId } },
  });
  if (existing) {
    return NextResponse.json({ ok: true, classId });
  }

  await prisma.classEnrollment.create({ data: { classId, studentId } });

  return NextResponse.json({ ok: true, classId });
}
