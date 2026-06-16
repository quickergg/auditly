import { renderToBuffer } from "@react-pdf/renderer";
import React from "react";
import type { DocumentProps } from "@react-pdf/renderer";
import { StudentReportDocument } from "./documents/StudentReportDocument";
import type { StudentReportData, BufferResult } from "@/lib/admin/reports/types";

export async function renderPdfStudent(data: StudentReportData): Promise<BufferResult> {
  const element = React.createElement(
    StudentReportDocument,
    { data }
  ) as React.ReactElement<DocumentProps>;
  const buffer = Buffer.from(await renderToBuffer(element));
  const date = data.meta.generatedAt.toISOString().slice(0, 10);
  return {
    buffer,
    contentType: "application/pdf",
    filename:    `student-report-${date}.pdf`,
  };
}
