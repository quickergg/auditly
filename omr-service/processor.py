# omr-service/processor.py
from dataclasses import dataclass, field
import cv2
import numpy as np
from fiducial import detect_fiducials, warp_to_canonical
from bubbles import sample_all_bubbles
from answers import extract_answers, BubbleIssue
from ocr import extract_student_number, extract_name
from constants import CONFIDENCE_ERROR_THRESHOLD


@dataclass
class SheetResult:
    detected_student_no: str | None = None
    detected_name: str | None = None
    ocr_confidence: float = 0.0
    answers: dict[str, str | None] = field(default_factory=dict)
    bubble_issues: list[BubbleIssue] = field(default_factory=list)
    processing_error: str | None = None

    def to_dict(self) -> dict:
        return {
            "detected_student_no": self.detected_student_no,
            "detected_name": self.detected_name,
            "ocr_confidence": round(self.ocr_confidence, 4),
            "answers": self.answers,
            "bubble_issues": [issue.to_dict() for issue in self.bubble_issues],
            "processing_error": self.processing_error,
        }


def process_image(image_bytes: bytes) -> SheetResult:
    """
    Full OMR pipeline for one answer sheet image.

    Args:
        image_bytes: raw bytes of any OpenCV-readable image format (JPEG, PNG)

    Returns:
        SheetResult with all fields populated. If a fatal error occurs,
        processing_error is set and answers/bubbles are empty — this function
        never raises.
    """
    try:
        # ── 1. Decode image ──────────────────────────────────────────────
        arr = np.frombuffer(image_bytes, dtype=np.uint8)
        img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
        if img is None:
            return SheetResult(processing_error="decode_failed: could not read image bytes")

        # ── 2. Detect fiducials ──────────────────────────────────────────
        corners = detect_fiducials(img)
        if corners is None:
            return SheetResult(processing_error="no_fiducials: could not detect 4 corner markers")

        # ── 3. Perspective warp ──────────────────────────────────────────
        warped = warp_to_canonical(img, corners)

        # ── 4. OCR zones ────────────────────────────────────────────────
        student_no, sn_conf = extract_student_number(warped)
        name, nm_conf = extract_name(warped)
        # Weighted average: student number contributes more to overall confidence
        ocr_confidence = sn_conf * 0.7 + nm_conf * 0.3

        # ── 5. Bubble sampling ───────────────────────────────────────────
        matrix = sample_all_bubbles(warped)

        # ── 6. Answer extraction ─────────────────────────────────────────
        answers, bubble_issues = extract_answers(matrix)

        # Flag low-confidence OCR so the caller can route for manual review
        error = (
            f"low_ocr_confidence: {ocr_confidence:.2f}"
            if ocr_confidence < CONFIDENCE_ERROR_THRESHOLD
            else None
        )

        return SheetResult(
            detected_student_no=student_no,
            detected_name=name,
            ocr_confidence=ocr_confidence,
            answers=answers,
            bubble_issues=bubble_issues,
            processing_error=error,
        )

    except Exception as exc:  # noqa: BLE001
        return SheetResult(processing_error=f"pipeline_error: {exc}")
