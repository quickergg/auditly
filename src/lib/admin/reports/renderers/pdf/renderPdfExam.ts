import { renderToBuffer } from "@react-pdf/renderer";
import React from "react";
import type { DocumentProps } from "@react-pdf/renderer";
import { ExamReportDocument } from "./documents/ExamReportDocument";
import type { ExamReportData, BufferResult } from "@/lib/admin/reports/types";

export async function renderPdfExam(data: ExamReportData): Promise<BufferResult> {
  const element = React.createElement(
    ExamReportDocument,
    { data }
  ) as React.ReactElement<DocumentProps>;
  const buffer = Buffer.from(await renderToBuffer(element));
  const date = data.meta.generatedAt.toISOString().slice(0, 10);
  return {
    buffer,
    contentType: "application/pdf",
    filename:    `exam-report-${date}.pdf`,
  };
}
