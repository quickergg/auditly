import { vi, describe, it, expect, beforeEach } from "vitest";

vi.mock("@/lib/db", () => ({
  prisma: { auditLog: { create: vi.fn() } },
}));

import { logAudit, AuditAction } from "@/lib/audit";
import { prisma } from "@/lib/db";

const baseEntry = {
  actorId:    "user-1",
  actorEmail: "admin@school.edu",
  actorRole:  "ADMIN",
  action:     AuditAction.RESULT_PUBLISHED,
  entityType: "Exam",
  entityId:   "exam-abc",
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(prisma.auditLog.create).mockResolvedValue({} as never);
});

describe("logAudit()", () => {
  it("calls prisma.auditLog.create with the correct field shape", async () => {
    await logAudit(baseEntry);
    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: {
        actorId:    "user-1",
        actorEmail: "admin@school.edu",
        actorRole:  "ADMIN",
        action:     "RESULT_PUBLISHED",
        entityType: "Exam",
        entityId:   "exam-abc",
        metadata:   null,
      },
    });
  });

  it("JSON-encodes metadata when provided", async () => {
    await logAudit({ ...baseEntry, metadata: { examTitle: "Midterm", studentCount: 30 } });
    const [call] = vi.mocked(prisma.auditLog.create).mock.calls;
    expect(call[0].data.metadata).toBe('{"examTitle":"Midterm","studentCount":30}');
  });

  it("passes null for metadata when omitted", async () => {
    await logAudit(baseEntry);
    const [call] = vi.mocked(prisma.auditLog.create).mock.calls;
    expect(call[0].data.metadata).toBeNull();
  });

  it("resolves to undefined on success", async () => {
    await expect(logAudit(baseEntry)).resolves.toBeUndefined();
  });

  it("rejects when prisma.auditLog.create throws (caller must .catch())", async () => {
    vi.mocked(prisma.auditLog.create).mockRejectedValueOnce(new Error("DB error"));
    await expect(logAudit(baseEntry)).rejects.toThrow("DB error");
  });
});
