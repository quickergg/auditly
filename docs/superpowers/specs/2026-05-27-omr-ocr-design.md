# OMR/OCR Answer Sheet Scanning — Design Spec

**Date:** 2026-05-27
**Status:** Approved

---

## Goal

Enable faculty to upload scanned answer sheets (physical OMR sheets) and have Auditly automatically detect student identity via OCR and extract bubble answers via OMR, with a mandatory faculty review step before results are saved. This replaces or supplements the existing manual `InlineAnswerPanel` encoding flow.

---

## Constraints

- Processing architecture: **Python microservice** (Option B) — FastAPI + OpenCV + pytesseract, running alongside Next.js on port 8001, internal only
- Existing `ExamAttempt` / `AttemptAnswer` schema is **not changed** — OMR output writes into these same tables via the existing scoring pipeline
- No message queue — sequential batch processing with SSE progress stream is sufficient for class sizes of 20–50
- The answer sheet format is **fixed and known** (75 items, 3 × 25 columns, 5 choices A–E, 4 corner fiducials, student number OCR zone) — coordinate-based bubble sampling, not general OMR
- Tailwind utility classes only. No arbitrary values. No new pages beyond the exam roster.
- `tsc --noEmit` and `next build` must pass after each task.

---

## Answer Sheet Reference

The Auditly OMR sheet (`OMR Answer Sheet — Letter 215.9×279.4mm.pdf`) has the following fixed zones:

| Zone | Description |
|------|-------------|
| A | 4 corner fiducials — 8mm black squares, used for perspective correction |
| B | 2pt outer border for edge detection |
| C | Name field — OCR zone (wide box, top-left) |
| D | Student ID field — OCR zone (narrow box, top-right, format `YYYY-XXXXX-LQ-0`) |
| E | OCR/OMR separator line |
| F | Timing strips — small black squares left/right of each row, 75 total |
| G | 3 columns × 25 rows × 5 choices (A–E) = 75 bubbles |
| H | 25mm gutters between columns |
| I | 5-row dividers (horizontal lines every 5 rows) |
| J | 1.2pt bubble stroke — unfilled circle |
| K | Footer — AUDITLY branding |

---

## Architecture Overview

```
Faculty Browser
     │
     │ multipart/form-data (images / PDF / ZIP)
     ▼
Next.js API Route — POST /api/exams/[id]/omr-upload
     │ saves files to disk → public/omr-uploads/[examId]/
     │ creates OmrUpload record (PROCESSING)
     │
     │ internal HTTP POST http://localhost:8001/process
     ▼
Python Microservice (FastAPI, port 8001)
     │
     ├── pdf2image  → convert PDF pages to PNG at 300 DPI
     ├── OpenCV     → grayscale, threshold, fiducial detection
     ├── OpenCV     → getPerspectiveTransform + warpPerspective
     ├── NumPy      → fill-ratio per bubble cell (75 cells)
     ├── pytesseract→ OCR on Name zone + Student No. zone
     │
     └── returns JSON: { sheets: [{ detectedStudentNo, detectedName,
                          ocrConfidence, answers: {"1":"A","2":"C",...},
                          bubbleIssues: [{q:7, type:"double"}], error? }] }
     │
     ▼
Next.js API Route — roster match + OmrSheet rows created (READY)
     │
     ▼
Faculty Review UI (on exam roster page — /faculty/exams/[examId]/roster)
     │
     │ Faculty fixes unmatched / double-marked sheets
     │
     ▼
Next.js API Route — POST /api/omr-uploads/[id]/confirm
     │ writes ExamAttempt + AttemptAnswer records
     │ calls existing scoring engine
     │ sends student notifications
     ▼
Existing Roster / Results / Analytics — all work unchanged
```

---

## Python Microservice Stack

| Library | Role |
|---------|------|
| FastAPI | HTTP server, receives multipart image, returns JSON |
| OpenCV (cv2) | Fiducial detection, perspective warp, bubble fill sampling |
| pytesseract | OCR on Name + Student No. zones |
| NumPy | Pixel fill-ratio calculations |
| pdf2image | PDF page → PIL image at 300 DPI |
| Pillow | Image open/save, format normalization |
| uvicorn | ASGI server (port 8001, localhost only) |

**Location:** `omr-service/` directory at project root. Started separately (`uvicorn main:app --port 8001`).

**Single endpoint:** `POST /process` — accepts `multipart/form-data` with one or more image files. Returns a JSON array of per-sheet results.

---

## OMR Processing Pipeline (per sheet)

1. **Normalize** — convert to grayscale, apply adaptive threshold (handles uneven lighting)
2. **Detect fiducials** — find 4 corner black squares using contour detection; abort with `error: "no_fiducials"` if fewer than 3 found
3. **Perspective correction** — `cv2.getPerspectiveTransform` + `cv2.warpPerspective` to a canonical 2480×3508 pixel canvas (Letter at 300 DPI)
4. **OCR zones** — crop Name zone (fixed coords after warp) → pytesseract `--psm 7`; crop Student No. zone → pytesseract `--psm 7` with digit + hyphen whitelist
5. **Bubble sampling** — for each of 75 cells (known pixel coordinates in canonical space), compute fill ratio = dark pixels / total cell pixels. Threshold: fill > 0.35 = shaded.
6. **Answer extraction** — per row, choose the highest-fill bubble if it exceeds threshold. If 0 bubbles shaded → null (blank). If 2+ bubbles shaded → record all in `bubbleIssues`.
7. **Confidence score** — average of OCR confidence (Tesseract's own score) and fiducial detection certainty. Range 0.0–1.0. Sheets below 0.5 flagged as ERROR.
8. **Return JSON** — structured result for this sheet.

---

## Database Schema Changes

### New: `OmrUpload`

```prisma
model OmrUpload {
  id        String   @id @default(cuid())
  examId    String
  exam      Exam     @relation(fields: [examId], references: [id], onDelete: Cascade)
  facultyId String
  faculty   FacultyProfile @relation(fields: [facultyId], references: [id])
  createdAt DateTime @default(now())
  status    String   // "PROCESSING" | "READY" | "SAVED" | "FAILED"

  sheets OmrSheet[]

  @@index([examId])
}
```

### New: `OmrSheet`

```prisma
model OmrSheet {
  id                String     @id @default(cuid())
  uploadId          String
  upload            OmrUpload  @relation(fields: [uploadId], references: [id], onDelete: Cascade)
  imageStoragePath  String     // relative path under public/omr-uploads/
  detectedStudentNo String?    // OCR result
  detectedName      String?    // OCR result
  ocrConfidence     Float?     // 0.0–1.0
  matchedStudentId  String?    // FK to StudentProfile after roster match
  matchStatus       String     // "MATCHED" | "UNMATCHED" | "DUPLICATE" | "CONFLICT" | "ERROR"
  rawAnswers        String     // JSON: {"1":"A","2":"C",...} — null entries for blank
  bubbleIssues      String?    // JSON: [{q:7, type:"double", choices:["A","B"]}]
  savedAttemptId    String?    // FK to ExamAttempt after confirm
  processingError   String?    // error message if matchStatus = ERROR

  @@index([uploadId])
}
```

### Schema additions to existing models

Add relations to `Exam` and `FacultyProfile`:

```prisma
// Exam model — add:
omrUploads OmrUpload[]

// FacultyProfile model — add:
omrUploads OmrUpload[]
```

**Migration:** `npx prisma migrate dev --name add-omr-upload-sheet`

---

## New API Routes

| Route | Method | Purpose |
|-------|--------|---------|
| `/api/exams/[id]/omr-upload` | POST | Receive files, call Python, create OmrUpload + OmrSheets |
| `/api/omr-uploads/[id]` | GET | Return upload status + all OmrSheet results |
| `/api/omr-sheets/[id]` | PATCH | Faculty override: assign student or fix an answer |
| `/api/omr-sheets/[id]/image` | GET | Stream the stored scan image (faculty-only, ownership checked) |
| `/api/omr-uploads/[id]/confirm` | POST | Bulk-save confirmed sheets → ExamAttempt records |

All routes: `export const runtime = "nodejs"`, `requireRole(["FACULTY"])`, ownership check.

---

## Faculty UX Flow

### Entry Point

On the exam roster page (`/faculty/exams/[examId]/roster`), add a **"Scan Upload"** button next to the existing "Encode Answers" workflow. The button opens an upload modal.

### Step 1 — Upload Modal

- Drag-and-drop zone + file picker
- Accepted: `image/jpeg`, `image/png`, `application/pdf`, `application/zip`
- Max: 20MB per file, 200MB per ZIP, 100 sheets per batch
- On submit: POST to `/api/exams/[id]/omr-upload`, show progress bar per sheet as SSE events stream back

### Step 2 — Processing Progress

- Modal updates live: `"Processing 12 of 40 sheets…"`
- Per-sheet status chips: ⏳ Processing → ✓ Matched / ⚠ Needs review / ✗ Error
- On completion, "Review Results" button activates

### Step 3 — Review Screen

Full-page review table (replaces modal on completion). Columns:

| # | Thumbnail | Detected Name | Student No. | Match | Answers | Issues | Action |
|---|-----------|---------------|-------------|-------|---------|--------|--------|

Row states:
- **Green** — MATCHED, no issues → pre-selected for save
- **Amber** — MATCHED but has bubble issues → requires Fix
- **Red** — UNMATCHED or ERROR → requires Fix or Skip
- **Purple** — DUPLICATE (attempt already exists) → requires explicit Overwrite or Skip

**Fix side panel** (opens on "Fix →" click):
- Left: original scan image (served from `public/omr-uploads/`)
- Right: editable answer grid (all 75 questions), student picker dropdown (enrolled students, fuzzy search), override button per answer
- Top 3 fuzzy-matched student suggestions shown for UNMATCHED sheets

### Step 4 — Confirm & Save

- "Save X sheets" button (X = count of checked rows with no unresolved issues)
- Skipped/unresolved sheets are excluded with a warning count
- On confirm: POST `/api/omr-uploads/[id]/confirm`
- Backend: creates ExamAttempt + AttemptAnswer records per sheet, scores via existing engine, sends student notifications
- Redirect to roster page — all new scores visible

---

## Supported Upload Formats

| Format | Support | Notes |
|--------|---------|-------|
| JPEG / PNG | ✅ Full | Primary — flatbed scanner or phone camera |
| PDF single-page | ✅ Full | pdf2image converts to PNG at 300 DPI |
| PDF multi-page | ✅ Full | Each page treated as one answer sheet |
| ZIP batch | ✅ Full | Unzipped server-side; each image processed |
| Phone camera photo | ✅ Full | JPEG; perspective correction handles tilt |
| HEIC (iPhone native) | ❌ Not MVP | Requires libheif; deferred |

---

## Risk Handling

| Risk | Detection | Mitigation |
|------|-----------|------------|
| Bad scan / low contrast | ocrConfidence < 0.5 | Flag as ERROR; faculty falls back to manual InlineAnswerPanel |
| Double-shaded bubble | 2+ bubbles > 35% fill | `bubbleIssues` entry; review screen highlights amber; faculty picks answer |
| Blank row (no bubble) | 0 bubbles > 35% fill | `rawAnswers[q] = null`; shown as blank in review; faculty can fill |
| Duplicate upload | Student + exam has SUBMITTED attempt | DUPLICATE status; faculty must choose Overwrite or Skip |
| OCR misread Student ID | No exact match in roster | Levenshtein fuzzy match (distance ≤ 2); top 3 candidates shown |
| Student not enrolled | No match in enrolled students | UNMATCHED status; faculty assigns from dropdown or discards |
| Severe skew / rotation | Fiducial detection fails | ERROR with "no_fiducials" message; faculty re-scans |
| Multi-page confusion | Multiple sheets per PDF | Each page processed independently (single-sheet assumption) |
| File too large | > 20MB per file | Rejected at Next.js layer with 413 error before Python call |

---

## Analytics Integration

OMR confirm writes to the same `ExamAttempt` + `AttemptAnswer` tables as manual encoding. All existing analytics work with zero changes:

- Score distribution histogram
- Topic weakness breakdown
- Pass/fail rate per exam
- CSV results export
- Student attempt history and trend chart
- Faculty feedback per student

**Future analytics (post-MVP):**
- Scan quality metrics per batch (avg confidence, error rate)
- Most-missed questions across multiple exams
- Item discrimination index
- OMR error rate by scanner type

---

## File Storage

Uploaded images stored at: `uploads/omr/[examId]/[omrSheetId].[ext]` — **outside** `public/` so they are not served as static assets.

Served through an authenticated API route: `GET /api/omr-sheets/[id]/image` — verifies `requireRole(["FACULTY"])` and ownership before streaming the file. This prevents student scan images from being publicly accessible via guessable URLs.

`OmrSheet.imageStoragePath` stores the path relative to the project root. No CDN or object storage needed for campus-scale deployment.

**Cleanup:** A future admin job can delete images for uploads older than 30 days (post-MVP).

---

## Processing Mode

- **Single sheet:** Synchronous — upload → Python call → response → OmrSheet created. Total ~2–4 seconds.
- **Batch (2–100 sheets):** Sequential with Server-Sent Events (SSE) progress stream. Next.js processes files one at a time, streaming `data: {"processed": N, "total": M}` events. Client shows live counter. Batch of 40 sheets ≈ 2–3 minutes.
- **No message queue required** — class sizes of 20–50 students, single-campus deployment.

---

## Sub-Project Decomposition

This feature is large. Implementation proceeds as four independent slices:

| Slice | Scope |
|-------|-------|
| **8A** — Python microservice | FastAPI service, OpenCV pipeline, pytesseract OCR, bubble detection, returns JSON. Testable independently with sample scans. |
| **8B** — Schema + API routes | Prisma migration, all 4 Next.js API routes, file upload handling, Python service call, roster matching logic. |
| **8C** — Upload UI + Progress | Upload modal on roster page, SSE progress stream, per-sheet status chips. |
| **8D** — Review UI + Confirm | Full review table, Fix side panel, student picker, answer override, Confirm & Save flow. |

Each slice produces working, testable software on its own. Slices 8A and 8B are prerequisites for 8C and 8D.

---

## Success Criteria

1. Upload a correctly scanned sheet → student automatically matched + 75 answers extracted correctly
2. Upload a skewed sheet (up to ~15°) → perspective correction applied, answers still correct
3. Upload a sheet with a double-marked bubble → flagged in review, faculty can pick correct answer
4. Upload a sheet with an unreadable Student ID → top 3 fuzzy matches shown, faculty selects correct student
5. Upload a multi-page PDF (30 sheets) → all pages processed, progress shown live
6. Confirm save on all matched sheets → ExamAttempt records created, existing results/analytics updated
7. Duplicate upload → DUPLICATE status, overwrite requires explicit faculty action
8. `tsc --noEmit` passes, `next build` succeeds after all slices
