import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import { signSessionToken } from "@/lib/auth";
import { SESSION_COOKIE } from "@/lib/session";
import { registerSchema } from "@/lib/validation/invite";
import { jsonError } from "@/lib/rbac";

export const runtime = "nodejs";

export async function POST(
  req: NextRequest,
  { params }: { params: { token: string } },
) {
  const body = await req.json().catch(() => null);
  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError("Invalid input", 400, { issues: parsed.error.issues });
  }
  const { firstName, lastName, studentNumber, yearLevel, email, password } = parsed.data;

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

  let userId: string;
  try {
    const passwordHash = await hashPassword(password);
    const result = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email,
          passwordHash,
          role: "STUDENT",
          student: {
            create: { firstName, lastName, studentNumber, yearLevel },
          },
        },
        include: { student: true },
      });
      await tx.classEnrollment.create({
        data: { classId: invite.classId, studentId: user.student!.id },
      });
      return user;
    });
    userId = result.id;
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      const fields = e.meta?.target;
      const fieldStr = Array.isArray(fields)
        ? fields.join(",")
        : String(fields ?? "");
      if (fieldStr.includes("email")) {
        return NextResponse.json({ error: "duplicate_email" }, { status: 409 });
      }
      return NextResponse.json(
        { error: "duplicate_student_number" },
        { status: 409 },
      );
    }
    throw e;
  }

  const sessionToken = await signSessionToken({ sub: userId, role: "STUDENT" });
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, sessionToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return res;
}
