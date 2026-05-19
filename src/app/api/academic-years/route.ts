import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/rbac";

export const runtime = "nodejs";

export async function GET() {
  const auth = await requireRole(["FACULTY", "ADMIN"]);
  if (!auth.ok) return auth.response;
  const years = await prisma.academicYear.findMany({ orderBy: { startsOn: "desc" } });
  return NextResponse.json({ academicYears: years });
}
