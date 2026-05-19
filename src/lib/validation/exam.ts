import { z } from "zod";

export const createExamSchema = z.object({
  classId: z.string().cuid(),
  title: z.string().min(1).max(200),
  instructions: z.string().max(2000).optional(),
  passingPercent: z.coerce.number().int().min(1).max(100).optional(),
});

export const updateExamSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  instructions: z.string().max(2000).optional(),
  passingPercent: z.coerce.number().int().min(1).max(100).optional(),
  status: z.enum(["DRAFT", "PUBLISHED", "CLOSED"]).optional(),
});

export const choiceEnum = z.enum(["A", "B", "C", "D", "E"]);

export const bulkQuestionsSchema = z.object({
  questions: z.array(z.object({
    number: z.number().int().min(1).max(200),
    prompt: z.string().min(1).max(2000),
    choiceA: z.string().min(1).max(500),
    choiceB: z.string().min(1).max(500),
    choiceC: z.string().min(1).max(500),
    choiceD: z.string().min(1).max(500),
    choiceE: z.string().min(1).max(500),
    correctChoice: choiceEnum,
  })).min(1).max(200),
});
