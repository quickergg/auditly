export interface OmrFile {
  name: string;
  buffer: Buffer;
  mimeType: string;
}

export interface OmrBubbleIssue {
  question: number;     // 1-based
  issue_type: string;   // "double"
  choices: string[];    // e.g. ["A", "B"]
}

export interface OmrSheetResult {
  detected_student_no: string | null;
  detected_name: string | null;
  ocr_confidence: number;           // 0.0–1.0
  answers: Record<string, string | null>; // "1"→"A", "2"→null, ...
  bubble_issues: OmrBubbleIssue[];
  processing_error: string | null;
  /** Base64-encoded JPEG of the rendered PDF page. Null for JPEG/PNG/ZIP uploads. */
  page_img_b64?: string | null;
}

/**
 * Send image files to the Python OMR microservice and return per-sheet results.
 * Uses OMR_SERVICE_URL env var if set; defaults to http://localhost:8001.
 * Throws if the service returns a non-2xx status.
 */
export async function callOmrService(files: OmrFile[]): Promise<OmrSheetResult[]> {
  const baseUrl = process.env.OMR_SERVICE_URL ?? "http://localhost:8001";
  const form = new FormData();
  for (const f of files) {
    form.append("files", new Blob([f.buffer], { type: f.mimeType }), f.name);
  }

  const timeoutMs = Number(process.env.OMR_TIMEOUT_MS ?? 180_000);
  const res = await fetch(`${baseUrl}/process`, {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`OMR service error: ${res.status} ${text}`);
  }

  const data = (await res.json()) as { sheets: OmrSheetResult[] };
  return data.sheets;
}
