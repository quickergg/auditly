import type { PrismaClient } from "@prisma/client";
import type {
  ExamReportData, ClassReportData, StudentReportData,
  BufferResult, ReportMeta,
} from "@/lib/admin/reports/types";

import { buildExamReport }    from "@/lib/admin/reports/builders/buildExamReport";
import { buildClassReport }   from "@/lib/admin/reports/builders/buildClassReport";
import { buildStudentReport } from "@/lib/admin/reports/builders/buildStudentReport";

import { renderPdfExam }     from "@/lib/admin/reports/renderers/pdf/renderPdfExam";
import { renderPdfClass }    from "@/lib/admin/reports/renderers/pdf/renderPdfClass";
import { renderPdfStudent }  from "@/lib/admin/reports/renderers/pdf/renderPdfStudent";

import { renderExcelExam }    from "@/lib/admin/reports/renderers/excel/renderExcelExam";
import { renderExcelClass }   from "@/lib/admin/reports/renderers/excel/renderExcelClass";
import { renderExcelStudent } from "@/lib/admin/reports/renderers/excel/renderExcelStudent";

// Each entry is typed with its specific TData — satisfies enforces this at
// definition time so mismatches are caught here, not at call sites.
interface ReportEntry<TData> {
  build: (id: string, meta: Omit<ReportMeta, "generatedAt">, prisma: PrismaClient) => Promise<TData>;
  pdf:   (data: TData) => Promise<BufferResult>;
  excel: (data: TData) => Promise<BufferResult>;
}

export const REPORT_REGISTRY = {
  exam:    { build: buildExamReport,    pdf: renderPdfExam,    excel: renderExcelExam    } satisfies ReportEntry<ExamReportData>,
  class:   { build: buildClassReport,   pdf: renderPdfClass,   excel: renderExcelClass   } satisfies ReportEntry<ClassReportData>,
  student: { build: buildStudentReport, pdf: renderPdfStudent, excel: renderExcelStudent } satisfies ReportEntry<StudentReportData>,
} as const;

export type ReportType   = keyof typeof REPORT_REGISTRY;
export type OutputFormat = "pdf" | "excel";
