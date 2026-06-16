// Force Node.js runtime — @react-pdf/renderer requires Node APIs not available in Edge
export const runtime = "nodejs";

import { type NextRequest } from "next/server";
import { getCurrentUser }   from "@/lib/session";
import { prisma }           from "@/lib/db";
import { logAudit, AuditAction } from "@/lib/audit";
import { REPORT_REGISTRY }  from "@/lib/admin/reports/registry";
import type { ReportType, OutputFormat } from "@/lib/admin/reports/registry";
import type { BufferResult } from "@/lib/admin/reports/types";

const VALID_TYPES   = ["exam", "class", "student"] as const;
const VALID_FORMATS = ["pdf", "excel"] as const;

export async function GET(
  req:      NextRequest,
  { params }: { params: { type: string } }
) {
  // Auth — admin only
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") {
    return new Response("Unauthorized", { status: 401 });
  }

  // Validate type
  if (!(VALID_TYPES as readonly string[]).includes(params.type)) {
    return new Response(`Unknown report type: ${params.type}`, { status: 400 });
  }

  // Validate format
  const format = req.nextUrl.searchParams.get("format");
  if (!format || !(VALID_FORMATS as readonly string[]).includes(format)) {
    return new Response("format must be pdf or excel", { status: 400 });
  }

  // Validate id
  const id = req.nextUrl.searchParams.get("id");
  if (!id) {
    return new Response("id is required", { status: 400 });
  }

  const ay   = req.nextUrl.searchParams.get("ay") ?? null;
  const meta = { generatedBy: user.email, academicYear: ay };
  const type = params.type as ReportType;
  const fmt  = format as OutputFormat;

  const entry = REPORT_REGISTRY[type];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let data: any;
  try {
    data = await entry.build(id, meta, prisma);
  } catch (err) {
    console.error(`[report] build failed for ${type}/${id}:`, err);
    return new Response("Report generation failed", { status: 500 });
  }

  let result: BufferResult;
  try {
    // The cast is safe: registry's satisfies guarantee type correctness at definition time
    result = await (entry[fmt] as (d: unknown) => Promise<BufferResult>)(data);
  } catch (err) {
    console.error(`[report] render failed for ${type}/${id} as ${fmt}:`, err);
    return new Response("Render failed", { status: 500 });
  }

  // Fire-and-forget audit log
  logAudit({
    actorId:    user.id,
    actorEmail: user.email,
    actorRole:  user.role,
    action:     AuditAction.REPORT_GENERATED,
    entityType: "Report",
    entityId:   `${type}/${id}`,
    metadata:   { format: fmt, reportType: type, academicYear: ay },
  }).catch((err) => console.error("[audit] REPORT_GENERATED log failed:", err));

  return new Response(result.buffer, {
    headers: {
      "Content-Type":        result.contentType,
      "Content-Disposition": `attachment; filename="${result.filename}"`,
    },
  });
}
