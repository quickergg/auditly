import { NextRequest, NextResponse } from "next/server";
import { readFile } from "node:fs/promises";
import { join, extname } from "node:path";
import { prisma } from "@/lib/db";
import { requireRole, jsonError } from "@/lib/rbac";

export const runtime = "nodejs";

const MIME_MAP: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".pdf": "application/pdf",
  ".zip": "application/zip",
};

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const auth = await requireRole(["FACULTY"]);
  if (!auth.ok) return auth.response;
  if (!auth.user.facultyId) return jsonError("Faculty profile missing", 403);

  const sheet = await prisma.omrSheet.findUnique({
    where: { id: params.id },
    include: { upload: { select: { facultyId: true } } },
  });
  if (!sheet) return jsonError("Sheet not found", 404);
  if (sheet.upload.facultyId !== auth.user.facultyId) return jsonError("Forbidden", 403);

  let fileBytes: Buffer;
  try {
    const absPath = join(process.cwd(), sheet.imageStoragePath);
    fileBytes = await readFile(absPath);
  } catch {
    return jsonError("Image file not found on server", 404);
  }

  const ext = extname(sheet.imageStoragePath).toLowerCase();
  const contentType = MIME_MAP[ext] ?? "application/octet-stream";

  return new NextResponse(fileBytes, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Length": String(fileBytes.length),
      "Cache-Control": "private, no-store",
    },
  });
}
