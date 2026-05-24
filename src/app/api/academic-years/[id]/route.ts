import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/rbac";

export const runtime = "nodejs";

export async function PATCH(
  req: Request,
  { params }: { params: { id: string } }
) {
  const auth = await requireRole(["ADMIN"]);
  if (!auth.ok) return auth.response;

  const body = await req.json().catch(() => ({}));
  if (body.isActive !== true) {
    return NextResponse.json(
      { error: "Only activation (isActive: true) is supported." },
      { status: 400 }
    );
  }

  const existing = await prisma.academicYear.findUnique({ where: { id: params.id } });
  if (!existing) {
    return NextResponse.json({ error: "Academic year not found." }, { status: 404 });
  }

  let year;
  try {
    year = await prisma.$transaction(async (tx) => {
      await tx.academicYear.updateMany({ data: { isActive: false } });
      return tx.academicYear.update({
        where: { id: params.id },
        data: { isActive: true },
      });
    });
  } catch {
    return NextResponse.json({ error: "Failed to activate academic year." }, { status: 500 });
  }

  return NextResponse.json({ academicYear: year });
}
