import { z } from "zod";

export const createAttemptSchema = z.object({
  studentId: z.string().cuid(),
});

export const putAnswersSchema = z.object({
  answers: z.array(z.object({
    questionId: z.string().cuid(),
    chosen: z.enum(["A", "B", "C", "D", "E"]).nullable(),
  })).min(1).max(200),
});
