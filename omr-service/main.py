# omr-service/main.py
import base64
import logging
from pathlib import Path
from typing import Annotated

import numpy as np
from fastapi import FastAPI, UploadFile, File

from processor import process_image, validate_image, SheetResult
from format_utils import expand_upload, PdfExpansionError
from constants import (
    CANONICAL_W, CANONICAL_H,
    BUBBLE_SAMPLE_RADIUS, FILL_THRESHOLD,
    OCR_NAME_ZONE, OCR_STUDENT_ZONE,
    BINARIZE_THRESHOLD, CHOICES,
    EXPECTED_ASPECT, MIN_DPI, MAX_DPI,
    MIN_IMAGE_DIM, MAX_IMAGE_DIM,
)

# ── Logging ──────────────────────────────────────────────────────────────────
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(name)s] %(levelname)s: %(message)s",
)
logger = logging.getLogger("omr.main")

app = FastAPI(title="Auditly OMR Service", version="1.1.0")


# ── Health ───────────────────────────────────────────────────────────────────

@app.get("/health")
async def health():
    return {"status": "ok"}


# ── Process ──────────────────────────────────────────────────────────────────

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


# ── Debug ─────────────────────────────────────────────────────────────────────

@app.post("/debug")
async def debug_sheet(
    files: Annotated[list[UploadFile], File(description="Single image for diagnostic analysis")]
):
    """
    Run full diagnostic analysis on one answer sheet image.

    Returns a detailed JSON report of every pipeline stage — image dimensions,
    detected fiducial corners, per-stage status, top fill ratios, OCR output,
    and the constants the pipeline was using.  Nothing is persisted.

    Useful for calibrating constants.py against a new answer sheet format.
    """
    import cv2

    if not files:
        return {"error": "No file provided"}

    upload = files[0]
    raw = await upload.read()
    logger.info("debug: received %r — %d bytes", upload.filename, len(raw))

    try:
        image_list = expand_upload(upload.filename or "upload", raw)
    except PdfExpansionError as e:
        return {"error": f"pdf_rendering_unavailable: {e}"}
    if not image_list:
        return {"error": "Could not extract any images from upload"}

    name, img_bytes = image_list[0]

    report: dict = {
        "filename": upload.filename,
        "raw_bytes": len(img_bytes),
        "stages": {},
        "validation": {},
        "image": {},
        "fiducials": None,
        "warp": None,
        "ocr": None,
        "bubbles": None,
        "answers": None,
        "constants": {
            "CANONICAL_W": CANONICAL_W,
            "CANONICAL_H": CANONICAL_H,
            "BUBBLE_SAMPLE_RADIUS": BUBBLE_SAMPLE_RADIUS,
            "FILL_THRESHOLD": FILL_THRESHOLD,
            "BINARIZE_THRESHOLD": BINARIZE_THRESHOLD,
            "OCR_NAME_ZONE": list(OCR_NAME_ZONE),
            "OCR_STUDENT_ZONE": list(OCR_STUDENT_ZONE),
            "EXPECTED_ASPECT": round(EXPECTED_ASPECT, 4),
        },
    }

    # 1. Decode
    arr = np.frombuffer(img_bytes, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        report["stages"]["decode"] = "FAILED: could not decode image bytes"
        return report
    report["stages"]["decode"] = "OK"

    h, w = img.shape[:2]
    aspect = w / h
    est_dpi_w = w / 8.5
    est_dpi_h = h / 11.0
    report["image"] = {
        "width": w,
        "height": h,
        "aspect_ratio": round(aspect, 4),
        "expected_aspect": round(EXPECTED_ASPECT, 4),
        "aspect_deviation_pct": round(abs(aspect - EXPECTED_ASPECT) / EXPECTED_ASPECT * 100, 1),
        "estimated_dpi_w": round(est_dpi_w, 0),
        "estimated_dpi_h": round(est_dpi_h, 0),
        "min_dpi_required": MIN_DPI,
    }

    # 2. Validation
    val_err = validate_image(img)
    report["validation"] = {"passed": val_err is None, "error": val_err}
    report["stages"]["validate"] = "OK" if val_err is None else f"FAILED: {val_err}"
    logger.info("debug: validate=%s", report["stages"]["validate"])

    # 3. Fiducial detection
    from fiducial import detect_fiducials_with_fallback, warp_to_canonical
    fid_result = detect_fiducials_with_fallback(img, page_corners=None)
    if fid_result is None:
        report["stages"]["fiducial"] = "FAILED: could not detect 4 corner markers"
        report["fiducials"] = None
        return report
    pts = [[round(float(c[0]), 1), round(float(c[1]), 1)] for c in fid_result.corners]
    report["stages"]["fiducial"] = "OK"
    report["fiducials"] = {"tl": pts[0], "tr": pts[1], "br": pts[2], "bl": pts[3],
                           "source": fid_result.source}
    logger.info("debug: fiducials=%s source=%s", pts, fid_result.source)

    # 4. Perspective warp
    warped = warp_to_canonical(img, fid_result.corners)
    wh, ww = warped.shape[:2]
    report["stages"]["warp"] = "OK"
    report["warp"] = {"width": ww, "height": wh}

    # 5. OCR
    from ocr import extract_student_number, extract_name
    student_no, sn_conf = extract_student_number(warped)
    name_str, nm_conf = extract_name(warped)
    ocr_combined = round(sn_conf * 0.7 + nm_conf * 0.3, 4)
    report["stages"]["ocr"] = "OK"
    report["ocr"] = {
        "student_no": student_no,
        "student_no_confidence": round(sn_conf, 4),
        "name": name_str,
        "name_confidence": round(nm_conf, 4),
        "combined_confidence": ocr_combined,
        "low_confidence_threshold": 0.50,
        "ocr_zone_name": list(OCR_NAME_ZONE),
        "ocr_zone_student": list(OCR_STUDENT_ZONE),
    }
    logger.info(
        "debug: ocr student_no=%r (%.2f)  name=%r (%.2f)  combined=%.2f",
        student_no, sn_conf, name_str, nm_conf, ocr_combined,
    )

    # 6. Normalize + grid detection + bubble sampling + confidence gate
    import cv2
    from normalize import flat_field
    from grid import detect_row_anchors, detect_column_centers, build_bubble_grid
    from bubbles import sample_all_bubbles
    from confidence import assess_confidence

    flat = flat_field(warped)
    gray = cv2.cvtColor(warped, cv2.COLOR_BGR2GRAY)
    det = detect_row_anchors(flat)
    report["grid"] = {
        "rows_detected": det.anchors is not None,
        "row_reason": det.reason,
    }
    if det.anchors is None:
        report["stages"]["grid"] = f"FAILED: {det.reason}"
        return report

    column_centers = detect_column_centers(flat, det.anchors)
    report["grid"]["columns_detected"] = column_centers is not None
    matrix = None
    if column_centers is not None:
        grid = build_bubble_grid(det.anchors, column_centers)
        matrix = sample_all_bubbles(gray, grid)

    conf = assess_confidence(gray, det.left_fit, det.right_fit, column_centers, matrix)
    report["stages"]["grid"] = "OK"
    report["confidence"] = {"accepted": conf.ok, "reason": conf.reason, "metrics": conf.metrics}

    if matrix is not None:
        top_fills = sorted(
            [
                {"q": q + 1, "choice": CHOICES[c], "fill": round(float(matrix[q, c]), 4)}
                for q in range(75)
                for c in range(5)
                if matrix[q, c] > 0.01
            ],
            key=lambda x: x["fill"],
            reverse=True,
        )[:30]
        report["stages"]["bubbles"] = "OK"
        report["bubbles"] = {
            "fill_threshold": FILL_THRESHOLD,
            "max_fill": round(float(matrix.max()), 4),
            "above_threshold": int(np.sum(matrix > FILL_THRESHOLD)),
            "top_30_fills": top_fills,
        }
    else:
        report["stages"]["bubbles"] = "SKIPPED: columns not detected"

    if not conf.ok:
        report["stages"]["confidence"] = f"REJECTED: {conf.reason}"
        return report
    report["stages"]["confidence"] = "OK"

    # 7. Answers
    from answers import extract_answers
    answers, issues = extract_answers(matrix)
    answered = sum(1 for v in answers.values() if v is not None)
    report["stages"]["answers"] = "OK"
    report["answers"] = {
        "total_answered": answered,
        "total_blank": 75 - answered,
        "double_marks": len(issues),
        "sample": {k: v for k, v in list(answers.items())[:10]},
    }

    return report
