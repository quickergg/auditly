import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { ScheduledReportsShell } from "./ScheduledReportsShell";

export default async function ScheduledReportsPage() {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") redirect("/login");

  const schedules = await prisma.scheduledReport.findMany({
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      entityType: true,
      entityId: true,
      format: true,
      academicYear: true,
      frequency: true,
      nextRunAt: true,
      lastRunAt: true,
      lastError: true,
      isActive: true,
      createdAt: true,
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="page-title">Scheduled Reports</h1>
      </div>
      <ScheduledReportsShell schedules={schedules} />
    </div>
  );
}
