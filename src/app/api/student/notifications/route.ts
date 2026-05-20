import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/rbac";

export const runtime = "nodejs";

export async function GET() {
  const auth = await requireRole(["STUDENT"]);
  if (!auth.ok) return auth.response;

  const notifications = await prisma.notification.findMany({
    where: { userId: auth.user.id },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  return NextResponse.json({
    notifications: notifications.map((n) => ({
      id: n.id,
      type: n.type,
      payload: JSON.parse(n.payload) as Record<string, unknown>,
      readAt: n.readAt,
      createdAt: n.createdAt,
    })),
    unreadCount: notifications.filter((n) => !n.readAt).length,
  });
}
