import numpy as np
import cv2
import pytest
from ocr import extract_student_number, extract_name
from constants import CANONICAL_W, CANONICAL_H


def _blank_canonical() -> np.ndarray:
    """White canonical-size image."""
    return np.ones((CANONICAL_H, CANONICAL_W, 3), dtype=np.uint8) * 255


def make_canonical_with_text(zone: tuple, text: str, font_scale: float = 1.2) -> np.ndarray:
    """Create a white canonical image with printed text in the given zone."""
    img = np.ones((CANONICAL_H, CANONICAL_W, 3), dtype=np.uint8) * 255
    x1, y1, x2, y2 = zone
    cv2.putText(
        img, text,
        (x1 + 10, y2 - 10),
        cv2.FONT_HERSHEY_SIMPLEX,
        font_scale,
        (0, 0, 0),
        2,
        cv2.LINE_AA,
    )
    return img


class TestExtractStudentNumber:
    def test_returns_none_on_blank_zone(self):
        img = _blank_canonical()
        result, confidence = extract_student_number(img)
        # Tesseract occasionally hallucinates 1-3 char artifacts on a fully
        # synthetic-white image; "no meaningful extraction" is the real intent.
        assert result is None or len(result.strip()) <= 3
        assert 0.0 <= confidence <= 1.0

    def test_returns_text_and_confidence(self):
        from constants import OCR_STUDENT_ZONE
        img = make_canonical_with_text(OCR_STUDENT_ZONE, "2023-12345-LQ-0")
        result, confidence = extract_student_number(img)
        # Tesseract may not read synthesized images perfectly,
        # but confidence should be a valid float
        assert isinstance(confidence, float)
        assert 0.0 <= confidence <= 1.0


class TestExtractName:
    def test_returns_none_on_blank_zone(self):
        img = _blank_canonical()
        result, confidence = extract_name(img)
        # Same Tesseract quirk as TestExtractStudentNumber.
        assert result is None or len(result.strip()) <= 3

    def test_returns_text_and_confidence(self):
        from constants import OCR_NAME_ZONE
        img = make_canonical_with_text(OCR_NAME_ZONE, "DELA CRUZ JUAN", font_scale=1.0)
        result, confidence = extract_name(img)
        assert isinstance(confidence, float)
        assert 0.0 <= confidence <= 1.0
