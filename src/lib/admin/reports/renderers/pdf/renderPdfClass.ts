import { renderToBuffer } from "@react-pdf/renderer";
import React from "react";
import type { DocumentProps } from "@react-pdf/renderer";
import { ClassReportDocument } from "./documents/ClassReportDocument";
import type { ClassReportData, BufferResult } from "@/lib/admin/reports/types";

export async function renderPdfClass(data: ClassReportData): Promise<BufferResult> {
  const element = React.createElement(
    ClassReportDocument,
    { data }
  ) as React.ReactElement<DocumentProps>;
  const buffer = Buffer.from(await renderToBuffer(element));
  const date = data.meta.generatedAt.toISOString().slice(0, 10);
  return {
    buffer,
    contentType: "application/pdf",
    filename:    `class-report-${date}.pdf`,
  };
}
