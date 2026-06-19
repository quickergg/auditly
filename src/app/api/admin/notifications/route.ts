import { NextResponse } from "next/server";
import { requireRole } from "@/lib/rbac";
import { prisma } from "@/lib/db";

export async function GET() {
  const auth = await requireRole(["ADMIN"]);
  if (!auth.ok) return auth.response;

  return NextResponse.json({ notifications: [], unreadCount: 0 });
}

export async function PATCH() {
  const auth = await requireRole(["ADMIN"]);
  if (!auth.ok) return auth.response;

  await prisma.notification.updateMany({
    where: { userId: auth.user.id, readAt: null },
    data: { readAt: new Date() },
  });

  return NextResponse.json({ ok: true });
}
