export const runtime = "nodejs";

import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { prisma } from "@/lib/db";
import { CreateScheduleSchema } from "@/lib/admin/reports/scheduledReports";

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = CreateScheduleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const { nextRunAt: nextRunAtStr, ...rest } = parsed.data;
  const nextRunAt = new Date(nextRunAtStr);

  if (nextRunAt <= new Date()) {
    return NextResponse.json(
      { error: "nextRunAt must be in the future" },
      { status: 400 }
    );
  }

  const schedule = await prisma.scheduledReport.create({
    data: {
      ...rest,
      nextRunAt,
      createdById: user.id,
    },
    select: {
      id: true,
      entityType: true,
      entityId: true,
      format: true,
      academicYear: true,
      frequency: true,
      nextRunAt: true,
      isActive: true,
      createdAt: true,
    },
  });

  return NextResponse.json(schedule, { status: 201 });
}
