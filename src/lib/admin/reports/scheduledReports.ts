import { z } from "zod";

export const ReportFrequency = {
  ONCE:    "ONCE",
  DAILY:   "DAILY",
  WEEKLY:  "WEEKLY",
  MONTHLY: "MONTHLY",
} as const;

export type ReportFrequency = typeof ReportFrequency[keyof typeof ReportFrequency];

export const VALID_FREQUENCIES = Object.values(ReportFrequency) as [string, ...string[]];

export const CreateScheduleSchema = z.object({
  entityType:   z.enum(["exam", "class", "student"]),
  entityId:     z.string().min(1),
  format:       z.enum(["pdf", "excel"]),
  academicYear: z.string().optional(),
  frequency:    z.enum(VALID_FREQUENCIES as [string, ...string[]]),
  nextRunAt:    z.string().datetime(),
});

export type CreateScheduleInput = z.infer<typeof CreateScheduleSchema>;
