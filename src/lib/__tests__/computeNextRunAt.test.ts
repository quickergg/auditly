import { describe, it, expect } from "vitest";
import { computeNextRunAt } from "@/lib/admin/reports/scheduler/computeNextRunAt";

const BASE = new Date("2026-06-16T10:00:00.000Z");

describe("computeNextRunAt()", () => {
  it("returns null for ONCE", () => {
    expect(computeNextRunAt("ONCE", BASE)).toBeNull();
  });

  it("adds exactly 1 day for DAILY", () => {
    const result = computeNextRunAt("DAILY", BASE);
    expect(result?.toISOString()).toBe("2026-06-17T10:00:00.000Z");
  });

  it("adds exactly 7 days for WEEKLY", () => {
    const result = computeNextRunAt("WEEKLY", BASE);
    expect(result?.toISOString()).toBe("2026-06-23T10:00:00.000Z");
  });

  it("adds exactly 1 month for MONTHLY", () => {
    const result = computeNextRunAt("MONTHLY", BASE);
    expect(result?.toISOString()).toBe("2026-07-16T10:00:00.000Z");
  });

  it("does not mutate the input date", () => {
    const original = new Date(BASE);
    computeNextRunAt("DAILY", BASE);
    expect(BASE.toISOString()).toBe(original.toISOString());
  });
});
