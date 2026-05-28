import os
import cv2
import numpy as np
import pytesseract
from constants import (
    OCR_NAME_ZONE, OCR_STUDENT_ZONE,
    PSM_SINGLE_LINE, STUDENT_NO_WHITELIST,
)

# Allow overriding via environment variable for Linux/macOS dev and CI environments.
# Falls back to the Windows installation path used in production.
_TESSERACT_DEFAULT = r"C:\Program Files\Tesseract-OCR\tesseract.exe"
pytesseract.pytesseract.tesseract_cmd = os.environ.get("TESSERACT_CMD", _TESSERACT_DEFAULT)


def _crop_zone(img: np.ndarray, zone: tuple) -> np.ndarray:
    """Crop zone (x1, y1, x2, y2) from the image and upscale 2x for better OCR."""
    x1, y1, x2, y2 = zone
    roi = img[y1:y2, x1:x2]
    # Upscale to improve Tesseract accuracy on small text
    roi = cv2.resize(roi, None, fx=2.0, fy=2.0, interpolation=cv2.INTER_CUBIC)
    return roi


def _run_tesseract(roi: np.ndarray, config: str) -> tuple[str, float]:
    """
    Run pytesseract on a preprocessed zone.
    Returns (text, confidence) where confidence is 0.0-1.0.
    """
    gray = cv2.cvtColor(roi, cv2.COLOR_BGR2GRAY) if roi.ndim == 3 else roi
    # Binarize to improve OCR on scanned images
    _, bw = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)

    data = pytesseract.image_to_data(
        bw, config=config, output_type=pytesseract.Output.DICT
    )
    # Tesseract confidence values:
    #   -1  → no text found at all (skip)
    #    0  → text found but Tesseract is uncertain (include — better than nothing)
    #   >0  → normal confident read
    # Previously filtered `> 0`, which discarded all conf=0 reads and caused
    # combined_ocr_confidence=0.00 on phone-photo scans.
    words = [
        (data["text"][i], max(int(data["conf"][i]), 1))  # floor conf at 1 so avg > 0
        for i in range(len(data["text"]))
        if data["text"][i].strip() and int(data["conf"][i]) >= 0
    ]
    if not words:
        return ("", 0.0)

    combined_text = " ".join(w for w, _ in words).strip()
    avg_conf = sum(c for _, c in words) / len(words) / 100.0  # normalize to 0-1
    return (combined_text, avg_conf)


def extract_student_number(img: np.ndarray) -> tuple[str | None, float]:
    """
    Extract the student number from the OCR zone of the canonical image.

    Returns (student_number_string, confidence).
    student_number_string is None if zone is blank or unreadable.
    confidence is 0.0-1.0.
    """
    roi = _crop_zone(img, OCR_STUDENT_ZONE)
    config = f"{PSM_SINGLE_LINE} {STUDENT_NO_WHITELIST}"
    text, conf = _run_tesseract(roi, config)
    return (text if text.strip() else None, conf)


def extract_name(img: np.ndarray) -> tuple[str | None, float]:
    """
    Extract the student name from the Name OCR zone.

    Returns (name_string, confidence). name_string is None if blank.
    """
    roi = _crop_zone(img, OCR_NAME_ZONE)
    config = PSM_SINGLE_LINE
    text, conf = _run_tesseract(roi, config)
    return (text if text.strip() else None, conf)
