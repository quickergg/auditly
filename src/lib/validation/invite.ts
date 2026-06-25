import { z } from "zod";

export const STUDENT_NUMBER_REGEX = /^\d{4}-\d{5}-[A-Z]{2}-\d$/;

export const registerSchema = z.object({
  firstName:       z.string().min(1).max(80),
  lastName:        z.string().min(1).max(80),
  studentNumber:   z.string().regex(STUDENT_NUMBER_REGEX, "Invalid format — must be YYYY-XXXXX-LQ-0"),
  yearLevel:       z.coerce.number().int().min(1).max(6),
  email:           z.string().email().max(200),
  password:        z.string().min(6).max(200),
  confirmPassword: z.string(),
}).refine((d) => d.password === d.confirmPassword, {
  message: "Passwords do not match",
  path: ["confirmPassword"],
});

export type RegisterInput = z.infer<typeof registerSchema>;
