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

export const difficultyEnum = z.enum(["Easy", "Medium", "Hard"]);

export const cognitiveLevelEnum = z.enum([
  "Remember", "Understand", "Apply", "Analyze", "Evaluate", "Create",
]);

export const bulkQuestionsSchema = z.object({
  questions: z.array(z.object({
    number: z.number().int().min(1).max(200),
    prompt: z.string().min(1).max(2000),
    choiceA: z.string().max(500),
    choiceB: z.string().max(500),
    choiceC: z.string().max(500),
    choiceD: z.string().max(500),
    choiceE: z.string().max(500),
    correctChoice: choiceEnum,
    topic: z.string().max(100).optional(),
    choicesMeta: z.string().optional(),
    aiDifficulty: difficultyEnum.optional(),
    aiCognitiveLevel: cognitiveLevelEnum.optional(),
  })).min(1).max(200),
});

export const patchQuestionSchema = z.object({
  prompt: z.string().min(1).max(2000).optional(),
  choiceA: z.string().min(1).max(500).optional(),
  choiceB: z.string().min(1).max(500).optional(),
  choiceC: z.string().min(1).max(500).optional(),
  choiceD: z.string().min(1).max(500).optional(),
  choiceE: z.string().min(1).max(500).optional(),
  correctChoice: choiceEnum.optional(),
  topic: z.string().max(100).nullable().optional(),
  aiDifficulty: difficultyEnum.nullable().optional(),
  aiCognitiveLevel: cognitiveLevelEnum.nullable().optional(),
});
