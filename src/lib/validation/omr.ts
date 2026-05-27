import { z } from "zod";

/** PATCH /api/omr-sheets/[id] body */
export const patchOmrSheetSchema = z
  .object({
    /** Reassign matched student. Pass null to clear (sets matchStatus = "UNMATCHED"). */
    matchedStudentId: z.string().nullable().optional(),
    /** Faculty-corrected answers. Partial: only provided keys are updated. */
    rawAnswers: z.record(z.string(), z.string().nullable()).optional(),
  })
  .refine(
    (d) => d.matchedStudentId !== undefined || d.rawAnswers !== undefined,
    { message: "Provide matchedStudentId or rawAnswers" }
  );

/** POST /api/omr-uploads/[id]/confirm body */
export const confirmUploadSchema = z.object({
  /** IDs of OmrSheets to save as ExamAttempt records. */
  sheetIds: z.array(z.string()).min(1, "Provide at least one sheetId"),
});
