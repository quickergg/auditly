import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export const runtime = "nodejs";

export async function GET(
  _req: NextRequest,
  { params }: { params: { token: string } },
) {
  const now = new Date();

  const invite = await prisma.classInvite.findUnique({
    where: { token: params.token },
    include: {
      class: {
        include: { faculty: true },
      },
    },
  });

  if (!invite) {
    return NextResponse.json({ valid: false, reason: "not_found" });
  }
  if (invite.revokedAt !== null) {
    return NextResponse.json({ valid: false, reason: "revoked" });
  }
  if (invite.expiresAt !== null && invite.expiresAt <= now) {
    return NextResponse.json({ valid: false, reason: "expired" });
  }

  return NextResponse.json({
    valid: true,
    className: invite.class.name,
    facultyName: `${invite.class.faculty.firstName} ${invite.class.faculty.lastName}`,
  });
}
