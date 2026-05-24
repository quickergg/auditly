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

export async function POST(req: Request) {
  const auth = await requireRole(["ADMIN"]);
  if (!auth.ok) return auth.response;

  const body = await req.json().catch(() => ({}));
  const { label, startsOn, endsOn, isActive } = body;

  if (!label || typeof label !== "string" || !label.trim()) {
    return NextResponse.json({ error: "Label is required." }, { status: 400 });
  }
  if (!startsOn || !endsOn) {
    return NextResponse.json({ error: "Start and end dates are required." }, { status: 400 });
  }
  const start = new Date(startsOn);
  const end = new Date(endsOn);
  if (isNaN(start.getTime()) || isNaN(end.getTime())) {
    return NextResponse.json({ error: "Invalid date format." }, { status: 400 });
  }
  if (end <= start) {
    return NextResponse.json({ error: "End date must be after start date." }, { status: 400 });
  }

  try {
    let year;
    if (isActive === true) {
      year = await prisma.$transaction(async (tx) => {
        await tx.academicYear.updateMany({ data: { isActive: false } });
        return tx.academicYear.create({
          data: { label: label.trim(), startsOn: start, endsOn: end, isActive: true },
        });
      });
    } else {
      year = await prisma.academicYear.create({
        data: { label: label.trim(), startsOn: start, endsOn: end, isActive: false },
      });
    }
    return NextResponse.json({ academicYear: year }, { status: 201 });
  } catch (e: unknown) {
    if (e && typeof e === "object" && "code" in e && (e as { code: string }).code === "P2002") {
      return NextResponse.json({ error: "Label already exists." }, { status: 400 });
    }
    return NextResponse.json({ error: "Failed to create academic year." }, { status: 500 });
  }
}
