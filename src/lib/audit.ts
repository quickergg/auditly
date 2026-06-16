import { prisma } from "@/lib/db";

export const AuditAction = {
  RESULT_PUBLISHED:  "RESULT_PUBLISHED",
  QUESTIONS_SAVED:   "QUESTIONS_SAVED",
  EXPORT_DOWNLOADED: "EXPORT_DOWNLOADED",
  REPORT_GENERATED:  "REPORT_GENERATED",
} as const;

export interface AuditEntry {
  actorId:    string;
  actorEmail: string;
  actorRole:  string;
  action:     typeof AuditAction[keyof typeof AuditAction];
  entityType: string;
  entityId:   string;
  metadata?:  Record<string, unknown>;
}

export async function logAudit(entry: AuditEntry): Promise<void> {
  await prisma.auditLog.create({
    data: {
      actorId:    entry.actorId,
      actorEmail: entry.actorEmail,
      actorRole:  entry.actorRole,
      action:     entry.action,
      entityType: entry.entityType,
      entityId:   entry.entityId,
      metadata:   entry.metadata ? JSON.stringify(entry.metadata) : null,
    },
  });
}
