import { randomBytes } from "crypto";

export function generateInviteToken(): string {
  return randomBytes(32).toString("hex");
}

export function buildActiveInviteWhere(classId: string) {
  const now = new Date();
  return {
    classId,
    revokedAt: null,
    OR: [
      { expiresAt: null },
      { expiresAt: { gt: now } },
    ],
  };
}
