import { z } from "zod";

export const createClassSchema = z.object({
  name: z.string().min(1).max(120),
  code: z.string().min(1).max(40),
  academicYearId: z.string().cuid().optional(),
});
export type CreateClassInput = z.infer<typeof createClassSchema>;
