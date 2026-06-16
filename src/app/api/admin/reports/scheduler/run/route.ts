export const runtime = "nodejs";

import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import { processDueScheduledReports } from "@/lib/admin/reports/scheduler/processDueScheduledReports";

export async function POST() {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await processDueScheduledReports();

  return NextResponse.json({ ok: true });
}
