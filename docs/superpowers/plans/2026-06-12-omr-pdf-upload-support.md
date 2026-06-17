# OMR PDF Upload Support Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix PDF upload so that multi-page PDFs expand correctly, each OmrSheet stores its own rendered page image, and a missing-Poppler installation surfaces a clear operational error instead of `decode_failed`.

**Architecture:** Three-layer fix applied in dependency order: (1) `format_utils.py` raises a typed `PdfExpansionError` instead of silently returning raw PDF bytes; (2) `main.py` catches that error and returns a `pdf_rendering_unavailable` result, and attaches `page_img_b64` (base64 JPEG of the rendered page) to each PDF-expanded sheet result; (3) Next.js `stream/route.ts` and `route.ts` decode `page_img_b64` and write a per-page JPEG to disk for each sheet instead of sharing the source PDF path. Non-PDF uploads (JPEG, PNG, ZIP) are unaffected at every layer.

**Tech Stack:** Python 3.12, FastAPI, pdf2image 1.17.0, Poppler (system dep), Next.js 14, Prisma, TypeScript 5

---

### File Structure

| File | Change |
|---|---|
| `omr-service/format_utils.py` | Add `PdfExpansionError`; replace silent `except Exception` fallback with typed raises |
| `omr-service/tests/test_format_utils.py` | **New** — unit tests for `expand_upload()` covering pass-through, ZIP, and PDF paths |
| `omr-service/main.py` | Add imports; restructure `/process` to catch `PdfExpansionError` and attach `page_img_b64`; guard `/debug` |
| `omr-service/tests/test_api.py` | Add 5 PDF-specific API tests |
| `src/lib/omr-client.ts` | Add `page_img_b64?: string \| null` to `OmrSheetResult` |
| `src/app/api/exams/[id]/omr-upload/stream/route.ts` | Write per-page JPEG when `result.page_img_b64` is set |
| `src/app/api/exams/[id]/omr-upload/route.ts` | Same per-page JPEG write for the non-streaming route |

---

### Task 1: Fix `format_utils.py` — typed PDF expansion errors

**Files:**
- Modify: `omr-service/format_utils.py`
- Create: `omr-service/tests/test_format_utils.py`

- [ ] **Step 1: Write the failing tests**

Create `omr-service/tests/test_format_utils.py`:

```python
"""Tests for format_utils.expand_upload().

Patch target for pdf2image is "pdf2image.convert_from_bytes" — the function
is imported lazily inside _pdf_to_images() on each call, so patching at the
source module captures the lazy import correctly.
"""
import io
import sys
import os
import zipfile

import pytest
from unittest.mock import patch
from PIL import Image

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from format_utils import expand_upload, PdfExpansionError


class TestExpandUploadPassthrough:
    def test_jpeg_returned_as_is(self):
        data = b"fake jpeg bytes"
        assert expand_upload("sheet.jpg", data) == [("sheet.jpg", data)]

    def test_png_returned_as_is(self):
        data = b"fake png bytes"
        assert expand_upload("sheet.png", data) == [("sheet.png", data)]

    def test_jpeg_uppercase_extension(self):
        data = b"fake bytes"
        assert expand_upload("SHEET.JPG", data) == [("SHEET.JPG", data)]

    def test_unknown_extension_returned_as_is(self):
        data = b"unknown format"
        assert expand_upload("sheet.tiff", data) == [("sheet.tiff", data)]


class TestExpandUploadZip:
    def _make_zip(self, files: dict) -> bytes:
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as zf:
            for name, content in files.items():
                zf.writestr(name, content)
        return buf.getvalue()

    def test_zip_extracts_image_files(self):
        zip_data = self._make_zip({"a.jpg": b"img1", "b.png": b"img2"})
        result = expand_upload("batch.zip", zip_data)
        names = [r[0] for r in result]
        assert "a.jpg" in names and "b.png" in names

    def test_zip_skips_non_image_files(self):
        zip_data = self._make_zip({"a.jpg": b"img", "readme.txt": b"ignore"})
        result = expand_upload("batch.zip", zip_data)
        assert len(result) == 1 and result[0][0] == "a.jpg"


class TestExpandUploadPdf:
    def _fake_pages(self, count: int) -> list:
        return [Image.new("RGB", (100, 100), "white") for _ in range(count)]

    def test_pdf_raises_pdf_expansion_error_when_poppler_missing(self):
        from pdf2image.exceptions import PDFInfoNotInstalledError
        with patch("pdf2image.convert_from_bytes",
                   side_effect=PDFInfoNotInstalledError("no poppler")):
            with pytest.raises(PdfExpansionError) as exc_info:
                expand_upload("sheet.pdf", b"%PDF-1.4 fake")
        msg = str(exc_info.value)
        assert "decode_failed" not in msg
        assert "Poppler" in msg or "unavailable" in msg.lower()

    def test_pdf_raises_pdf_expansion_error_for_corrupt_pdf(self):
        from pdf2image.exceptions import PDFPageCountError
        with patch("pdf2image.convert_from_bytes",
                   side_effect=PDFPageCountError("bad pdf", "pdfinfo")):
            with pytest.raises(PdfExpansionError) as exc_info:
                expand_upload("corrupt.pdf", b"garbage")
        msg = str(exc_info.value).lower()
        assert "corrupt" in msg or "unreadable" in msg

    def test_pdf_raises_pdf_expansion_error_on_generic_exception(self):
        """Verifies that no generic exception silently falls through."""
        with patch("pdf2image.convert_from_bytes",
                   side_effect=RuntimeError("unexpected")):
            with pytest.raises(PdfExpansionError):
                expand_upload("sheet.pdf", b"fake")

    def test_pdf_returns_one_tuple_per_page(self):
        with patch("pdf2image.convert_from_bytes",
                   return_value=self._fake_pages(3)):
            result = expand_upload("sheet.pdf", b"fake-pdf")
        assert len(result) == 3

    def test_pdf_names_pages_with_stem_and_index(self):
        with patch("pdf2image.convert_from_bytes",
                   return_value=self._fake_pages(3)):
            result = expand_upload("my-scan.pdf", b"fake-pdf")
        assert result[0][0] == "my-scan_p1.jpg"
        assert result[1][0] == "my-scan_p2.jpg"
        assert result[2][0] == "my-scan_p3.jpg"

    def test_pdf_page_bytes_are_valid_jpeg(self):
        with patch("pdf2image.convert_from_bytes",
                   return_value=self._fake_pages(1)):
            result = expand_upload("sheet.pdf", b"fake-pdf")
        _, page_bytes = result[0]
        assert page_bytes[:2] == b"\xff\xd8"  # JPEG magic bytes
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
cd omr-service
python -m pytest tests/test_format_utils.py -v
```

Expected: `ImportError` — `PdfExpansionError` not yet defined.

- [ ] **Step 3: Implement the changes in `format_utils.py`**

Replace the entire contents of `omr-service/format_utils.py` with:

```python
"""
Utilities to normalize uploaded file bytes into a list of raw image
byte strings regardless of whether the upload is a JPEG, PNG, PDF, or ZIP.
"""
import io
import zipfile
from pathlib import Path

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png"}


class PdfExpansionError(Exception):
    """Raised when a PDF cannot be converted to images (e.g., Poppler not installed)."""


def expand_upload(filename: str, data: bytes) -> list[tuple[str, bytes]]:
    """
    Given an uploaded file's name and bytes, return a list of
    (name, raw_image_bytes) tuples ready to pass to process_image().

    Handles:
      - JPEG / PNG  -> [(filename, data)]
      - PDF         -> [(stem_p1.jpg, page1_bytes), ...]
      - ZIP         -> expand and recurse on images inside

    Raises:
        PdfExpansionError: when a PDF cannot be rendered. Callers must catch
            this and surface a clear error — never let it reach process_image().
    """
    ext = Path(filename).suffix.lower()

    if ext in IMAGE_EXTENSIONS:
        return [(filename, data)]

    if ext == ".pdf":
        return _pdf_to_images(filename, data)

    if ext == ".zip":
        return _zip_to_images(data)

    # Unknown format — return as-is and let process_image handle the error
    return [(filename, data)]


def _pdf_to_images(pdf_name: str, data: bytes) -> list[tuple[str, bytes]]:
    """Convert each page of a PDF to a JPEG image.

    Raises:
        PdfExpansionError: when Poppler is not installed, the PDF is corrupt,
            or conversion fails for any other reason.
    """
    try:
        from pdf2image import convert_from_bytes
        from pdf2image.exceptions import (
            PDFInfoNotInstalledError,
            PDFPageCountError,
            PDFSyntaxError,
        )
    except ImportError as e:
        raise PdfExpansionError("pdf2image is not installed") from e

    try:
        pages = convert_from_bytes(data, dpi=300)
    except PDFInfoNotInstalledError as e:
        raise PdfExpansionError(
            "PDF processing is unavailable: Poppler is not installed or not in PATH"
        ) from e
    except (PDFPageCountError, PDFSyntaxError) as e:
        raise PdfExpansionError(f"PDF is corrupt or unreadable: {e}") from e
    except Exception as e:
        raise PdfExpansionError(f"PDF conversion failed: {e}") from e

    results = []
    stem = Path(pdf_name).stem
    for i, page in enumerate(pages, start=1):
        buf = io.BytesIO()
        page.save(buf, format="JPEG", quality=90)
        results.append((f"{stem}_p{i}.jpg", buf.getvalue()))
    return results


def _zip_to_images(data: bytes) -> list[tuple[str, bytes]]:
    """Extract images from a ZIP archive."""
    results = []
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as zf:
            for name in sorted(zf.namelist()):
                ext = Path(name).suffix.lower()
                if ext not in IMAGE_EXTENSIONS:
                    continue
                img_bytes = zf.read(name)
                results.append((name, img_bytes))
    except Exception:
        pass
    return results
```

- [ ] **Step 4: Run `test_format_utils.py` to confirm all pass**

```bash
cd omr-service
python -m pytest tests/test_format_utils.py -v
```

Expected: all 10 tests PASS.

- [ ] **Step 5: Run full test suite to check for regressions**

```bash
cd omr-service
python -m pytest -v
```

Expected: all tests pass (168+ passing, 0 failures).

- [ ] **Step 6: Commit**

```bash
git add omr-service/format_utils.py omr-service/tests/test_format_utils.py
git commit -m "fix(omr): replace silent PDF fallback with typed PdfExpansionError"
```

---

### Task 2: Fix `main.py` — PDF error routing and `page_img_b64` attachment

**Files:**
- Modify: `omr-service/main.py`
- Modify: `omr-service/tests/test_api.py`

**Context:** `main.py` currently collects all expanded images into a single `image_list` before processing, which prevents per-file error handling. The restructured version processes one upload at a time, catches `PdfExpansionError` per file, and attaches `page_img_b64` (base64 JPEG bytes of the rendered page) to each result that came from a PDF. The `/debug` endpoint also calls `expand_upload` and must be guarded. `SheetResult` is imported so the error-path result can be built consistently.

- [ ] **Step 1: Write the failing API tests**

Append to `omr-service/tests/test_api.py` (after all existing tests):

```python
# ── PDF-specific tests ────────────────────────────────────────────────────────

async def test_pdf_without_poppler_returns_pdf_rendering_unavailable(client):
    """When Poppler is not installed the response is HTTP 200 with a clear error — not decode_failed."""
    from unittest.mock import patch
    from pdf2image.exceptions import PDFInfoNotInstalledError

    fake_pdf = b"%PDF-1.4 fake content"
    with patch("pdf2image.convert_from_bytes",
               side_effect=PDFInfoNotInstalledError("no poppler")):
        response = await client.post(
            "/process",
            files={"files": ("sheet.pdf", io.BytesIO(fake_pdf), "application/pdf")},
        )
    assert response.status_code == 200
    data = response.json()
    assert len(data["sheets"]) == 1
    err = data["sheets"][0]["processing_error"]
    assert err is not None
    assert "decode_failed" not in err
    assert err.startswith("pdf_rendering_unavailable")


async def test_pdf_without_poppler_sets_failed_stage_pdf_expand(client):
    from unittest.mock import patch
    from pdf2image.exceptions import PDFInfoNotInstalledError

    fake_pdf = b"%PDF-1.4 fake"
    with patch("pdf2image.convert_from_bytes",
               side_effect=PDFInfoNotInstalledError("no poppler")):
        response = await client.post(
            "/process",
            files={"files": ("sheet.pdf", io.BytesIO(fake_pdf), "application/pdf")},
        )
    data = response.json()
    assert data["sheets"][0]["failed_stage"] == "pdf_expand"


async def test_pdf_with_poppler_returns_one_sheet_per_page(client):
    """When Poppler works, each PDF page produces one sheet result."""
    from unittest.mock import patch
    from PIL import Image

    fake_pages = [Image.new("RGB", (100, 100), "white") for _ in range(3)]
    with patch("pdf2image.convert_from_bytes", return_value=fake_pages):
        response = await client.post(
            "/process",
            files={"files": ("sheet.pdf", io.BytesIO(b"fake"), "application/pdf")},
        )
    assert response.status_code == 200
    data = response.json()
    assert len(data["sheets"]) == 3


async def test_pdf_sheet_result_includes_page_img_b64(client):
    """Each sheet result from a PDF upload includes page_img_b64 as a valid base64 JPEG."""
    import base64
    from unittest.mock import patch
    from PIL import Image

    fake_pages = [Image.new("RGB", (100, 100), "white")]
    with patch("pdf2image.convert_from_bytes", return_value=fake_pages):
        response = await client.post(
            "/process",
            files={"files": ("sheet.pdf", io.BytesIO(b"fake"), "application/pdf")},
        )
    data = response.json()
    sheet = data["sheets"][0]
    assert "page_img_b64" in sheet
    b64_str = sheet["page_img_b64"]
    assert b64_str is not None
    decoded = base64.b64decode(b64_str)
    assert decoded[:2] == b"\xff\xd8"  # JPEG magic bytes


async def test_jpeg_sheet_result_has_null_page_img_b64(client):
    """JPEG/PNG uploads have page_img_b64=null — Next.js uses the source file path."""
    jpeg = make_synthetic_sheet_bytes()
    response = await client.post(
        "/process",
        files={"files": ("sheet.jpg", io.BytesIO(jpeg), "image/jpeg")},
    )
    assert response.status_code == 200
    data = response.json()
    sheet = data["sheets"][0]
    assert "page_img_b64" in sheet
    assert sheet["page_img_b64"] is None
```

- [ ] **Step 2: Run the new tests to confirm they fail**

```bash
cd omr-service
python -m pytest tests/test_api.py -k "pdf" -v
```

Expected: FAIL — `PdfExpansionError` not caught by `/process`, `page_img_b64` key missing.

- [ ] **Step 3: Update imports at the top of `main.py`**

In `omr-service/main.py`, replace:

```python
import logging
from typing import Annotated

import numpy as np
from fastapi import FastAPI, UploadFile, File

from processor import process_image, validate_image
from format_utils import expand_upload
```

with:

```python
import base64
import logging
from pathlib import Path
from typing import Annotated

import numpy as np
from fastapi import FastAPI, UploadFile, File

from processor import process_image, validate_image, SheetResult
from format_utils import expand_upload, PdfExpansionError
```

- [ ] **Step 4: Replace the `/process` endpoint**

In `omr-service/main.py`, replace the entire `process_sheets` function (from `@app.post("/process")` through its closing `return`) with:

```python
@app.post("/process")
async def process_sheets(
    files: Annotated[list[UploadFile], File(description="Images, PDFs, or ZIP archives")]
):
    """
    Process one or more answer sheets.

    Accepts: JPEG, PNG (single), PDF (one sheet per page), ZIP (images inside).
    Returns: { "sheets": [ SheetResult, ... ] }

    Each result for a PDF-sourced page includes page_img_b64 (base64 JPEG of the
    rendered page) so the caller can store a per-page display image. Non-PDF results
    have page_img_b64=null.
    """
    results = []

    for upload in files:
        raw = await upload.read()
        filename = upload.filename or "upload"
        logger.info("process: received %r — %d bytes", filename, len(raw))

        try:
            image_list = expand_upload(filename, raw)
        except PdfExpansionError as e:
            logger.error("process: PDF expansion failed for %r: %s", filename, e)
            d = SheetResult(
                processing_error=f"pdf_rendering_unavailable: {e}",
                failed_stage="pdf_expand",
            ).to_dict()
            d["page_img_b64"] = None
            results.append(d)
            continue

        logger.info("process: %r expanded to %d image(s)", filename, len(image_list))
        is_pdf = Path(filename).suffix.lower() == ".pdf"

        for name, img_bytes in image_list:
            sheet_id = f"proc_{len(results)}"
            logger.info("process: sheet %d — %r", len(results) + 1, name)
            sheet = process_image(img_bytes, sheet_id=sheet_id)
            d = sheet.to_dict()
            d["page_img_b64"] = base64.b64encode(img_bytes).decode() if is_pdf else None
            results.append(d)

    logger.info("process: done — %d sheet(s) returned", len(results))
    return {"sheets": results}
```

- [ ] **Step 5: Guard the `/debug` endpoint against `PdfExpansionError`**

In `omr-service/main.py`, inside `async def debug_sheet(...)`, find:

```python
    image_list = expand_upload(upload.filename or "upload", raw)
    if not image_list:
        return {"error": "Could not extract any images from upload"}
```

Replace with:

```python
    try:
        image_list = expand_upload(upload.filename or "upload", raw)
    except PdfExpansionError as e:
        return {"error": f"pdf_rendering_unavailable: {e}"}
    if not image_list:
        return {"error": "Could not extract any images from upload"}
```

- [ ] **Step 6: Run the new API tests to confirm they pass**

```bash
cd omr-service
python -m pytest tests/test_api.py -k "pdf" -v
```

Expected: all 5 new PDF tests PASS.

- [ ] **Step 7: Run full test suite**

```bash
cd omr-service
python -m pytest -v
```

Expected: all tests pass (173+ passing, 0 failures).

- [ ] **Step 8: Commit**

```bash
git add omr-service/main.py omr-service/tests/test_api.py
git commit -m "feat(omr): catch PdfExpansionError in /process; attach page_img_b64 to PDF sheet results"
```

---

### Task 3: Fix Next.js routes — store per-page JPEG for PDF sheets

**Files:**
- Modify: `src/lib/omr-client.ts`
- Modify: `src/app/api/exams/[id]/omr-upload/stream/route.ts`
- Modify: `src/app/api/exams/[id]/omr-upload/route.ts`

**Context:** Both upload routes currently write the raw source buffer (`buf`) once and share the resulting path (`sourceRelPath` or `relPath`) for every OmrSheet record. For PDFs this means all sheets point to the PDF binary, which browsers cannot display in an `<img>` tag. The fix: when a result carries `page_img_b64`, decode the base64 JPEG and write it as a `.jpg` file for that sheet; otherwise fall back to the existing source-file path. The non-streaming `route.ts` writes a new file per result regardless — it just needs to write the right bytes.

- [ ] **Step 1: Add `page_img_b64` to the TypeScript interface**

In `src/lib/omr-client.ts`, find `OmrSheetResult`:

```typescript
export interface OmrSheetResult {
  detected_student_no: string | null;
  detected_name: string | null;
  ocr_confidence: number;           // 0.0–1.0
  answers: Record<string, string | null>; // "1"→"A", "2"→null, ...
  bubble_issues: OmrBubbleIssue[];
  processing_error: string | null;
}
```

Replace with:

```typescript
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
```

- [ ] **Step 2: Fix per-sheet image storage in the streaming route**

In `src/app/api/exams/[id]/omr-upload/stream/route.ts`, find the comment and line:

```typescript
          // One result per detected sheet (PDF/ZIP may produce multiple).
          // Fix #3: all sheets from this source file share the same stored path (no buffer re-writes).
          for (const result of results) {
            const sheetId = randomUUID();
```

Replace that `for` block's opening and the `imageStoragePath: sourceRelPath,` line — specifically, insert per-page image writing logic. The full replacement covers from the `for (const result of results)` line through (but not including) the call to `matchStudents`. Change:

```typescript
          for (const result of results) {
            const sheetId = randomUUID();

            const matchResult = matchStudents(result.detected_student_no, enrolled);
```

to:

```typescript
          for (const result of results) {
            const sheetId = randomUUID();

            // For PDF uploads the Python service returns a base64 JPEG of each rendered page.
            // Write it as a .jpg file so the UI can display it in an <img> tag.
            // For JPEG/PNG/ZIP uploads page_img_b64 is null — reuse the source file path.
            let sheetRelPath: string;
            if (result.page_img_b64) {
              const pageId = randomUUID();
              sheetRelPath = `uploads/omr/${params.id}/${pageId}.jpg`;
              await writeFile(
                join(process.cwd(), sheetRelPath),
                Buffer.from(result.page_img_b64, "base64"),
              );
            } else {
              sheetRelPath = sourceRelPath;
            }

            const matchResult = matchStudents(result.detected_student_no, enrolled);
```

Then find the `imageStoragePath: sourceRelPath,` line inside `prisma.omrSheet.create` and change it to:

```typescript
                imageStoragePath: sheetRelPath,
```

- [ ] **Step 3: Fix per-sheet image storage in the non-streaming route**

In `src/app/api/exams/[id]/omr-upload/route.ts`, find the `for (const result of results)` loop (around line 120). Inside that loop, find:

```typescript
        const sheetId = randomUUID();
        const ext = extname(omrFile.name) || ".jpg";
        const relPath = join("uploads", "omr", params.id, `${sheetId}${ext}`);
        await writeFile(join(process.cwd(), relPath), buf);
```

Replace with:

```typescript
        const sheetId = randomUUID();
        let relPath: string;
        if (result.page_img_b64) {
          relPath = join("uploads", "omr", params.id, `${sheetId}.jpg`);
          await writeFile(
            join(process.cwd(), relPath),
            Buffer.from(result.page_img_b64, "base64"),
          );
        } else {
          const ext = extname(omrFile.name) || ".jpg";
          relPath = join("uploads", "omr", params.id, `${sheetId}${ext}`);
          await writeFile(join(process.cwd(), relPath), buf);
        }
```

- [ ] **Step 4: Verify TypeScript compiles**

```bash
npx tsc --noEmit
```

Expected: 0 errors.

- [ ] **Step 5: Commit**

```bash
git add src/lib/omr-client.ts "src/app/api/exams/[id]/omr-upload/stream/route.ts" "src/app/api/exams/[id]/omr-upload/route.ts"
git commit -m "fix(upload): store per-page JPEG for PDF sheets instead of raw PDF binary"
```

---

### Task 4: Install Poppler and validate end-to-end

**Files:**
- No source changes — this task installs a system dependency and validates all 12 pages of the real PDF.

**Context:** All three previous tasks are complete. The Python tests pass with mocked Poppler. This task installs real Poppler, confirms the mocks are no longer needed to get test-level coverage, and validates the full upload pipeline with `pdf-dataset-answersheet.pdf`.

- [ ] **Step 1: Install Poppler on Windows**

Download the latest pre-built Poppler for Windows from:
```
https://github.com/oschwartz10612/poppler-windows/releases
```

Extract to a stable path such as `C:\poppler`. Then add the bin directory to the system PATH:

```powershell
# In PowerShell (run as administrator) — persists across sessions
[System.Environment]::SetEnvironmentVariable(
    "PATH",
    $env:PATH + ";C:\poppler\Library\bin",
    [System.EnvironmentVariableTarget]::Machine
)
```

Or add `C:\poppler\Library\bin` manually via: System Properties → Advanced → Environment Variables → Path.

Restart any open terminals so the new PATH takes effect.

- [ ] **Step 2: Verify Poppler is in PATH**

```bash
pdftoppm -v
```

Expected: output showing version info (e.g., `pdftoppm version 24.x`). If `pdftoppm` is not found, recheck the PATH and directory name — the bin directory may be named differently in newer releases (check inside your extracted folder for the directory containing `pdftoppm.exe`).

- [ ] **Step 3: Verify Python can convert PDFs**

```bash
cd omr-service
python -c "
from pdf2image import convert_from_bytes
data = open('../pdf-dataset-answersheet.pdf', 'rb').read()
pages = convert_from_bytes(data, dpi=300)
print(f'OK: {len(pages)} pages rendered')
"
```

Expected: `OK: 12 pages rendered`

- [ ] **Step 4: Run the full Python test suite with real Poppler**

```bash
cd omr-service
python -m pytest -v
```

Expected: all tests pass. The PDF tests that use `patch("pdf2image.convert_from_bytes", ...)` continue to work correctly — the mocks still intercept the call because they patch at the source module level.

- [ ] **Step 5: Start the OMR service and Next.js dev server**

Terminal 1 — OMR service:
```bash
cd omr-service
uvicorn main:app --port 8001 --reload
```

Terminal 2 — Next.js:
```bash
npm run dev
```

- [ ] **Step 6: Upload `pdf-dataset-answersheet.pdf` and validate**

Open the app, navigate to any exam's OMR upload page, and upload `pdf-dataset-answersheet.pdf`.

**Expected behavior:**
- Progress SSE emits 12 `sheet` events (one per page)
- Upload completes with status `READY` and 12 OmrSheet records
- Each OmrSheet's `imageStoragePath` ends in `.jpg` (not `.pdf`)
- Each sheet card in the UI shows a rendered page thumbnail (not a broken image)
- Sheets with detectable answers have `answers` populated; all have `processing_error` set to `null` or a stage-specific message (not `decode_failed`)

- [ ] **Step 7: Verify JPEG/PNG uploads are unaffected**

Upload a single JPEG answer sheet. Confirm:
- 1 sheet record created
- `imageStoragePath` uses the original `.jpg` extension
- `processing_error` is null or a pipeline-stage error (not `decode_failed`)

- [ ] **Step 8: Document Poppler as a required system dependency**

Append the following to `omr-service/README.md` (create the file if it does not exist):

```markdown
## System Dependencies

### Poppler (required for PDF upload support)

`pdf2image` (listed in `requirements.txt`) is a Python wrapper around the
Poppler command-line tools. You must install Poppler separately.

**Windows (development):**
1. Download the latest release from https://github.com/oschwartz10612/poppler-windows/releases
2. Extract to `C:\poppler`
3. Add `C:\poppler\Library\bin` to your PATH

**Linux / Docker:**
```bash
apt-get install -y poppler-utils
```

**macOS:**
```bash
brew install poppler
```

Verify installation: `pdftoppm -v`
```

- [ ] **Step 9: Commit**

```bash
git add omr-service/README.md
git commit -m "docs(omr): add Poppler installation requirements for PDF support"
```
