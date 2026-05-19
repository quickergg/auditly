import { z } from "zod";

export const addStudentSchema = z.object({
  firstName: z.string().min(1).max(80),
  lastName: z.string().min(1).max(80),
  studentNumber: z.string().min(1).max(40),
  yearLevel: z.coerce.number().int().min(1).max(6),
  email: z.string().email().max(200),
  password: z.string().min(6).max(200),
});
export type AddStudentInput = z.infer<typeof addStudentSchema>;
