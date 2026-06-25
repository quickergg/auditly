import { describe, it, expect } from "vitest";
import { generateInviteToken, buildActiveInviteWhere } from "@/lib/invite";

describe("generateInviteToken()", () => {
  it("returns a 64-character hex string", () => {
    const token = generateInviteToken();
    expect(token).toMatch(/^[0-9a-f]{64}$/);
  });

  it("returns a different token each call", () => {
    expect(generateInviteToken()).not.toBe(generateInviteToken());
  });
});

describe("buildActiveInviteWhere()", () => {
  it("includes classId and revokedAt: null", () => {
    const where = buildActiveInviteWhere("class-abc");
    expect(where.classId).toBe("class-abc");
    expect(where.revokedAt).toBeNull();
  });

  it("includes OR with expiresAt: null and gt: now", () => {
    const before = new Date();
    const where = buildActiveInviteWhere("class-abc");
    const after = new Date();

    expect(where.OR).toHaveLength(2);
    expect(where.OR[0]).toEqual({ expiresAt: null });
    const gtDate = (where.OR[1] as { expiresAt: { gt: Date } }).expiresAt.gt;
    expect(gtDate >= before && gtDate <= after).toBe(true);
  });
});
