import { type NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { exportStudents } from "@/lib/admin/exports/exportStudents";
import { exportFaculty } from "@/lib/admin/exports/exportFaculty";
import { exportExams } from "@/lib/admin/exports/exportExams";
import { exportAttempts } from "@/lib/admin/exports/exportAttempts";
import { logAudit, AuditAction } from "@/lib/audit";

// Disable all caching — each request is a fresh database read of sensitive data.
export const dynamic = "force-dynamic";

const ALLOWED_TYPES = ["students", "faculty", "exams", "attempts"] as const;
type ExportType = (typeof ALLOWED_TYPES)[number];

export async function GET(
  _req: NextRequest,
  { params }: { params: { type: string } }
) {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") {
    return new Response("Unauthorized", { status: 401 });
  }

  if (!(ALLOWED_TYPES as readonly string[]).includes(params.type)) {
    return new Response(`Unknown export type: ${params.type}`, { status: 400 });
  }

  const type = params.type as ExportType;

  const exporters: Record<
    ExportType,
    () => Promise<{ csv: string; filename: string }>
  > = {
    students: () => exportStudents(prisma),
    faculty:  () => exportFaculty(prisma),
    exams:    () => exportExams(prisma),
    attempts: () => exportAttempts(prisma),
  };

  const { csv, filename } = await exporters[type]();

  logAudit({
    actorId:    user.id,
    actorEmail: user.email,
    actorRole:  user.role,
    action:     AuditAction.EXPORT_DOWNLOADED,
    entityType: "Export",
    entityId:   type,
    metadata:   { filename },
  }).catch((err) => console.error("[audit] EXPORT_DOWNLOADED log failed:", err));

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
