import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";

export const runtime = "nodejs";

export async function PATCH(_req: Request, { params }: { params: { id: string } }) {
  const auth = await requireRole(["STUDENT"]);
  if (!auth.ok) return auth.response;

  const n = await prisma.notification.findUnique({ where: { id: params.id } });
  if (!n) return jsonError("Not found", 404);
  if (n.userId !== auth.user.id) return jsonError("Forbidden", 403);
  if (n.readAt) return NextResponse.json({ ok: true }); // already read — idempotent

  await prisma.notification.update({
    where: { id: params.id },
    data: { readAt: new Date() },
  });
  return NextResponse.json({ ok: true });
}
