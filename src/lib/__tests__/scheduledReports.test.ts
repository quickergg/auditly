import { describe, it, expect } from "vitest";
import {
  ReportFrequency,
  VALID_FREQUENCIES,
  CreateScheduleSchema,
} from "@/lib/admin/reports/scheduledReports";

describe("ReportFrequency", () => {
  it("has ONCE, DAILY, WEEKLY, MONTHLY values", () => {
    expect(ReportFrequency.ONCE).toBe("ONCE");
    expect(ReportFrequency.DAILY).toBe("DAILY");
    expect(ReportFrequency.WEEKLY).toBe("WEEKLY");
    expect(ReportFrequency.MONTHLY).toBe("MONTHLY");
  });

  it("VALID_FREQUENCIES contains exactly four entries", () => {
    expect(VALID_FREQUENCIES).toHaveLength(4);
    expect(VALID_FREQUENCIES).toContain("ONCE");
    expect(VALID_FREQUENCIES).toContain("DAILY");
    expect(VALID_FREQUENCIES).toContain("WEEKLY");
    expect(VALID_FREQUENCIES).toContain("MONTHLY");
  });
});

const validBody = {
  entityType:  "exam",
  entityId:    "clm123",
  format:      "pdf",
  frequency:   "DAILY",
  nextRunAt:   new Date(Date.now() + 60_000).toISOString(), // 1 min in future
};

describe("CreateScheduleSchema", () => {
  it("accepts a valid request body", () => {
    const result = CreateScheduleSchema.safeParse(validBody);
    expect(result.success).toBe(true);
  });

  it("accepts an optional academicYear", () => {
    const result = CreateScheduleSchema.safeParse({ ...validBody, academicYear: "2025-2026" });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.academicYear).toBe("2025-2026");
  });

  it("rejects an invalid entityType", () => {
    const result = CreateScheduleSchema.safeParse({ ...validBody, entityType: "teacher" });
    expect(result.success).toBe(false);
  });

  it("rejects an invalid format", () => {
    const result = CreateScheduleSchema.safeParse({ ...validBody, format: "word" });
    expect(result.success).toBe(false);
  });

  it("rejects an invalid frequency", () => {
    const result = CreateScheduleSchema.safeParse({ ...validBody, frequency: "HOURLY" });
    expect(result.success).toBe(false);
  });

  it("rejects a missing entityId", () => {
    const { entityId: _, ...rest } = validBody;
    const result = CreateScheduleSchema.safeParse(rest);
    expect(result.success).toBe(false);
  });

  it("rejects a non-ISO-8601 nextRunAt", () => {
    const result = CreateScheduleSchema.safeParse({ ...validBody, nextRunAt: "tomorrow" });
    expect(result.success).toBe(false);
  });
});
