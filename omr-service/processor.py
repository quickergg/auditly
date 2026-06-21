# omr-service/processor.py
"""
Full OMR pipeline: decode → validate → fiducial → warp → OCR → bubbles → answers.

Each stage is logged individually.  Set DEBUG_OMR=1 to save intermediate
image artifacts to DEBUG_OMR_DIR (default: omr-service/debug_artifacts/).
"""
import logging
import os
import time
from dataclasses import dataclass, field

import cv2
import numpy as np

from fiducial import detect_fiducials_with_fallback, warp_to_canonical
from page_detect import detect_page, crop_to_page_bbox, render_page_overlay
from normalize import flat_field
from grid import detect_row_anchors, detect_column_centers, build_bubble_grid
from bubbles import sample_all_bubbles, sample_all_bubbles_hybrid
from answers import extract_answers, BubbleIssue
from confidence import assess_confidence
from ocr import extract_student_number, extract_name
from constants import (
    CONFIDENCE_ERROR_THRESHOLD,
    CANONICAL_W, CANONICAL_H,
    BINARIZE_THRESHOLD,
    BUBBLE_SAMPLE_RADIUS, FILL_THRESHOLD, CHOICES,
    MIN_IMAGE_DIM, MAX_IMAGE_DIM,
    EXPECTED_ASPECT, MAX_ASPECT_DEVIATION,
    MIN_DPI, MAX_DPI,
)

# ── Logging setup ────────────────────────────────────────────────────────────
# The root logger is configured by uvicorn; use a child logger so messages
# flow through without double-printing.
logger = logging.getLogger("omr.processor")

# ── Debug artifacts ──────────────────────────────────────────────────────────
DEBUG_OMR = os.environ.get("DEBUG_OMR", "").lower() in ("1", "true", "yes")
DEBUG_DIR = os.environ.get("DEBUG_OMR_DIR", "debug_artifacts")


# ── Result type ──────────────────────────────────────────────────────────────

@dataclass
class SheetResult:
    detected_student_no: str | None = None
    detected_name: str | None = None
    ocr_confidence: float = 0.0
    answers: dict[str, str | None] = field(default_factory=dict)
    bubble_issues: list[BubbleIssue] = field(default_factory=list)
    processing_error: str | None = None
    failed_stage: str | None = None

    def to_dict(self) -> dict:
        return {
            "detected_student_no": self.detected_student_no,
            "detected_name": self.detected_name,
            "ocr_confidence": round(self.ocr_confidence, 4),
            "answers": self.answers,
            "bubble_issues": [issue.to_dict() for issue in self.bubble_issues],
            "processing_error": self.processing_error,
            "failed_stage": self.failed_stage,
        }


# ── Internal helpers ─────────────────────────────────────────────────────────

def _save_artifact(name: str, img: np.ndarray, prefix: str = "") -> None:
    """Write an intermediate image to DEBUG_DIR when DEBUG_OMR is set."""
    if not DEBUG_OMR:
        return
    try:
        os.makedirs(DEBUG_DIR, exist_ok=True)
        tag = f"{prefix}_" if prefix else ""
        path = os.path.join(DEBUG_DIR, f"{tag}{name}.jpg")
        cv2.imwrite(path, img)
        logger.info("[artifact] saved %s", path)
    except Exception as exc:  # noqa: BLE001
        logger.warning("[artifact] could not save %s: %s", name, exc)


def _draw_bubble_overlay(warped: np.ndarray, matrix: np.ndarray, grid: np.ndarray) -> np.ndarray:
    """Return a copy of *warped* with bubble sampling circles drawn at the
    per-scan grid positions (green = filled, orange = empty)."""
    overlay = warped.copy()
    for q_idx in range(75):
        for choice_idx in range(5):
            cx = int(round(grid[q_idx, choice_idx, 0]))
            cy = int(round(grid[q_idx, choice_idx, 1]))
            fill = float(matrix[q_idx, choice_idx])
            color = (0, 180, 0) if fill > FILL_THRESHOLD else (0, 120, 220)
            cv2.circle(overlay, (cx, cy), BUBBLE_SAMPLE_RADIUS, color, 2)
    return overlay


# ── Pre-flight validation ────────────────────────────────────────────────────

def validate_image(img: np.ndarray) -> str | None:
    """
    Run fast pre-flight checks before the pipeline.

    Returns an error-code string (e.g. ``"resolution_too_low: 400x600"``)
    when a check fails, or ``None`` when the image passes all checks.
    """
    h, w = img.shape[:2]

    if w < MIN_IMAGE_DIM or h < MIN_IMAGE_DIM:
        return f"resolution_too_low: {w}x{h} (min {MIN_IMAGE_DIM}px each side)"

    if w > MAX_IMAGE_DIM or h > MAX_IMAGE_DIM:
        return f"resolution_too_high: {w}x{h} (max {MAX_IMAGE_DIM}px)"

    aspect = w / h
    deviation = abs(aspect - EXPECTED_ASPECT) / EXPECTED_ASPECT
    if deviation > MAX_ASPECT_DEVIATION:
        return (
            f"aspect_ratio_mismatch: got {aspect:.3f}, "
            f"expected {EXPECTED_ASPECT:.3f} "
            f"(tolerance {MAX_ASPECT_DEVIATION:.0%})"
        )

    est_dpi = min(w / 8.5, h / 11.0)  # conservative estimate for Letter
    if est_dpi < MIN_DPI:
        return f"dpi_too_low: estimated {est_dpi:.0f} DPI (min {MIN_DPI})"
    if est_dpi > MAX_DPI:
        return f"dpi_too_high: estimated {est_dpi:.0f} DPI (max {MAX_DPI})"

    return None


# ── Public entry point ───────────────────────────────────────────────────────

def process_image(image_bytes: bytes, sheet_id: str = "") -> SheetResult:
    """
    Full OMR pipeline for one answer sheet image.

    Args:
        image_bytes: raw bytes of any OpenCV-readable image (JPEG, PNG).
        sheet_id:    optional identifier used as a prefix for debug artifacts.

    Returns:
        SheetResult with all fields populated.  ``processing_error`` is set
        and ``failed_stage`` names the stage that failed.  Never raises.
    """
    t0 = time.perf_counter()
    tag = sheet_id or "sheet"
    logger.info("[%s] start — %d bytes", tag, len(image_bytes))

    try:
        # ── Stage 1: Decode ──────────────────────────────────────────────
        arr = np.frombuffer(image_bytes, dtype=np.uint8)
        img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
        if img is None:
            logger.error("[%s] decode FAILED — could not read image bytes", tag)
            return SheetResult(
                processing_error="decode_failed: could not read image bytes",
                failed_stage="decode",
            )
        h, w = img.shape[:2]
        logger.info("[%s] decode OK — %dx%d px", tag, w, h)
        _save_artifact("01_original", img, tag)

        # ── Stage 2: Pre-flight validation ───────────────────────────────
        val_err = validate_image(img)
        if val_err:
            logger.warning("[%s] validate FAILED — %s", tag, val_err)
            _save_artifact("02_original_invalid", img, tag)
            return SheetResult(
                processing_error=f"validation_failed: {val_err}",
                failed_stage="validate",
            )
        aspect = w / h
        est_dpi = min(w / 8.5, h / 11.0)
        logger.info(
            "[%s] validate OK — aspect=%.3f (expected %.3f), est_dpi=%.0f",
            tag, aspect, EXPECTED_ASPECT, est_dpi,
        )

        # ── Stage 2.5: Page detection ────────────────────────────────────
        page = detect_page(img)
        logger.info(
            "[%s] page — action=%s reason=%s metrics=%s",
            tag, page.action, page.reason, page.metrics,
        )
        if DEBUG_OMR:
            # Recompute the Otsu binary so the spec's 02a_page_binary
            # artifact matches exactly what detect_page saw. Tiny duplication;
            # confined to the DEBUG path; keeps detect_page pure (no I/O).
            _dbg_gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY) if img.ndim == 3 else img
            _dbg_blur = cv2.GaussianBlur(_dbg_gray, (5, 5), 0)
            _, _dbg_binary = cv2.threshold(_dbg_blur, 0, 255,
                                           cv2.THRESH_BINARY | cv2.THRESH_OTSU)
            _save_artifact("02a_page_binary", _dbg_binary, tag)
            _save_artifact("02b_page_overlay", render_page_overlay(img, page), tag)

        if page.action == "reject":
            logger.error("[%s] page detection FAILED — %s", tag, page.reason)
            return SheetResult(
                processing_error=f"page_not_detected: {page.reason}",
                failed_stage="page_detection",
            )

        if page.action in ("crop", "soft_crop"):
            if page.action == "soft_crop":
                logger.warning(
                    "[%s] soft_crop — page quad failed '%s'; "
                    "attempting fiducial detection on best-effort crop",
                    tag, page.reason,
                )
            img_for_fiducial = crop_to_page_bbox(img, page.corners)
            if DEBUG_OMR:
                _save_artifact("02c_page_cropped", img_for_fiducial, tag)
            xs = [c[0] for c in page.corners]
            ys = [c[1] for c in page.corners]
            x_min, y_min = min(xs), min(ys)
            local_page_corners = [
                (c[0] - x_min, c[1] - y_min) for c in page.corners
            ]
        else:  # pass_through: sheet fills the frame; run fiducials on full image
            img_for_fiducial = img
            local_page_corners = None

        # ── Stage 3: Fiducial detection ──────────────────────────────────
        fid_result = detect_fiducials_with_fallback(img_for_fiducial, local_page_corners)
        if fid_result is None:
            logger.error("[%s] fiducial FAILED — could not detect 4 corner markers", tag)
            gray = cv2.cvtColor(img_for_fiducial, cv2.COLOR_BGR2GRAY)
            _, binary = cv2.threshold(gray, BINARIZE_THRESHOLD, 255, cv2.THRESH_BINARY_INV)
            _save_artifact("03_binary_no_fiducials", binary, tag)
            return SheetResult(
                processing_error="no_fiducials: could not detect 4 corner markers",
                failed_stage="fiducial_detection",
            )
        pts = [(round(float(c[0]), 1), round(float(c[1]), 1)) for c in fid_result.corners]
        logger.info(
            "[%s] fiducial OK — source=%s TL=%s TR=%s BR=%s BL=%s",
            tag, fid_result.source, pts[0], pts[1], pts[2], pts[3],
        )

        # ── Stage 4: Perspective warp ────────────────────────────────────
        warped = warp_to_canonical(img_for_fiducial, fid_result.corners)
        wh, ww = warped.shape[:2]
        logger.info("[%s] warp OK — %dx%d", tag, ww, wh)
        _save_artifact("04_warped", warped, tag)

        # ── Stage 4.5: Normalize (flat-field illumination) ───────────────
        flat = flat_field(warped)
        gray = cv2.cvtColor(warped, cv2.COLOR_BGR2GRAY)
        _save_artifact("045_flat", flat, tag)

        # ── Stage 5: OCR zones ───────────────────────────────────────────
        student_no, sn_conf = extract_student_number(warped)
        name, nm_conf = extract_name(warped)
        ocr_confidence = sn_conf * 0.7 + nm_conf * 0.3
        logger.info(
            "[%s] ocr — student_no=%r (conf=%.2f)  name=%r (conf=%.2f)  combined=%.2f",
            tag, student_no, sn_conf, name, nm_conf, ocr_confidence,
        )

        # ── Stage 6a: Grid detection (rows + columns) on normalized image ─
        det = detect_row_anchors(flat)
        if det.anchors is None:
            logger.error("[%s] grid detection FAILED — %s", tag, det.reason)
            return SheetResult(
                processing_error=f"grid_detection_failed: {det.reason}",
                failed_stage="grid_detection",
            )
        column_centers = detect_column_centers(flat, det.anchors)
        logger.info(
            "[%s] grid — 25 row anchors, columns=%s",
            tag, "ok" if column_centers else "FAILED",
        )

        # ── Stage 6b: Bubble sampling (fills read from raw gray) ──────────
        # Bubble fill ratios are measured on the raw grayscale image, NOT the
        # flat-fielded image. Flat-field normalization divides each pixel by
        # the local background brightness; for lightly-filled bubbles (pencil,
        # ~140 gray) on a bright page background (~200), this lifts the pixel
        # value above BUBBLE_DARK_THRESHOLD (170), making filled bubbles appear
        # empty. The flat image is only used for grid detection (row anchors +
        # column centers), where its contrast-enhancement benefits are needed.
        matrix = None
        if column_centers is not None:
            grid = build_bubble_grid(det.anchors, column_centers)
            _use_cnn = os.environ.get("OMR_USE_CNN", "false").lower() == "true"
            matrix = (
                sample_all_bubbles_hybrid(gray, grid)
                if _use_cnn
                else sample_all_bubbles(gray, grid)
            )
            logger.info(
                "[%s] bubbles — max_fill=%.3f  above_thresh(%.2f)=%d",
                tag, float(matrix.max()), FILL_THRESHOLD,
                int(np.sum(matrix > FILL_THRESHOLD)),
            )
            if DEBUG_OMR:
                _save_artifact("05_bubble_overlay", _draw_bubble_overlay(warped, matrix, grid), tag)

        # ── Stage 6c: Confidence gate — reject poor scans ────────────────
        conf = assess_confidence(gray, det.left_fit, det.right_fit, column_centers, matrix)
        logger.info("[%s] confidence — ok=%s metrics=%s", tag, conf.ok, conf.metrics)
        if not conf.ok:
            return SheetResult(
                detected_student_no=student_no,
                detected_name=name,
                ocr_confidence=ocr_confidence,
                processing_error=f"confidence_gate: {conf.reason}",
                failed_stage="confidence_gate",
            )

        # ── Stage 7: Answer extraction ───────────────────────────────────
        answers, bubble_issues = extract_answers(matrix)
        answered = sum(1 for v in answers.values() if v is not None)
        doubles = sum(1 for i in bubble_issues if i.issue_type == "double")
        faints = sum(1 for i in bubble_issues if i.issue_type == "faint")
        logger.info(
            "[%s] answers — %d/75 answered, %d double-marks, %d faint-recovered",
            tag, answered, doubles, faints,
        )

        # Low OCR confidence flag (not a hard failure — answers still returned)
        error = (
            f"low_ocr_confidence: {ocr_confidence:.2f}"
            if ocr_confidence < CONFIDENCE_ERROR_THRESHOLD
            else None
        )

        elapsed = time.perf_counter() - t0
        logger.info(
            "[%s] done in %.2fs — error=%r",
            tag, elapsed, error,
        )

        return SheetResult(
            detected_student_no=student_no,
            detected_name=name,
            ocr_confidence=ocr_confidence,
            answers=answers,
            bubble_issues=bubble_issues,
            processing_error=error,
            failed_stage="ocr" if error else None,
        )

    except Exception as exc:  # noqa: BLE001
        logger.exception("[%s] pipeline_error: %s", tag, exc)
        return SheetResult(
            processing_error=f"pipeline_error: {exc}",
            failed_stage="unknown",
        )
