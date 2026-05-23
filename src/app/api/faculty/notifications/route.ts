import { NextResponse } from "next/server";
import { requireRole } from "@/lib/rbac";

export async function GET() {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;

  return NextResponse.json({ notifications: [], unreadCount: 0 });
}
