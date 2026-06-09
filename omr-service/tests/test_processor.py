import json
import numpy as np
import pytest
from processor import process_image, SheetResult
from test_helpers import make_synthetic_sheet_bytes


class TestProcessImage:
    def test_returns_sheet_result(self):
        image_bytes = make_synthetic_sheet_bytes()
        result = process_image(image_bytes)
        assert isinstance(result, SheetResult)

    def test_answers_dict_has_75_entries(self):
        image_bytes = make_synthetic_sheet_bytes()
        result = process_image(image_bytes)
        assert len(result.answers) == 75
        assert all(str(q) in result.answers for q in range(1, 76))

    def test_all_blank_sheet_returns_all_none_answers(self):
        image_bytes = make_synthetic_sheet_bytes()
        result = process_image(image_bytes)
        assert all(v is None for v in result.answers.values())
        # A synthetic sheet with no text has zero OCR confidence → low_ocr_confidence flag.
        # The 75-answer payload is still fully populated; only the error field is set.
        if result.processing_error is not None:
            assert "low_ocr_confidence" in result.processing_error

    def test_ocr_confidence_is_float(self):
        image_bytes = make_synthetic_sheet_bytes()
        result = process_image(image_bytes)
        assert isinstance(result.ocr_confidence, float)
        assert 0.0 <= result.ocr_confidence <= 1.0

    def test_invalid_bytes_returns_error(self):
        result = process_image(b"not an image")
        assert result.processing_error is not None
        assert "no_fiducials" in result.processing_error or "decode" in result.processing_error.lower()

    def test_to_dict_is_json_serializable(self):
        image_bytes = make_synthetic_sheet_bytes()
        result = process_image(image_bytes)
        d = result.to_dict()
        # Must not raise
        serialized = json.dumps(d)
        parsed = json.loads(serialized)
        assert "answers" in parsed
        assert "ocr_confidence" in parsed
        assert "processing_error" in parsed

    def test_to_dict_error_path_is_json_serializable(self):
        result = process_image(b"not an image")
        d = result.to_dict()
        serialized = json.dumps(d)
        parsed = json.loads(serialized)
        assert parsed["processing_error"] is not None
        assert parsed["answers"] == {}


def test_page_rejection_returns_specific_error():
    """A scan with no rectangular bright region should be rejected at the
    page-detection stage with a specific reason.

    The image has a Letter-like aspect (2000x1546) so it clears the validate
    stage, but contains only a large circle on a dark background. A circle
    cannot be approximated as a 4-vertex convex polygon, so detect_page
    reliably rejects it at no_quadrilateral or not_rectangular_enough.
    Using a circle instead of random noise makes the test deterministic."""
    import cv2 as _cv2
    # Dark background with a large white circle — no quadrilateral page-shape.
    img = np.full((2000, 1546, 3), 30, np.uint8)
    _cv2.circle(img, (773, 1000), 600, (255, 255, 255), -1)
    _, buf = _cv2.imencode(".jpg", img)
    result = process_image(buf.tobytes())
    assert result.failed_stage == "page_detection"
    assert result.processing_error.startswith("page_not_detected:")


def test_synthetic_sheet_passes_page_detection():
    """The existing make_synthetic_sheet_bytes generator produces a tightly
    framed sheet; page detection should choose pass_through and the rest
    of the pipeline should still answer 75 questions."""
    img_bytes = make_synthetic_sheet_bytes()
    result = process_image(img_bytes)
    # The fixture's sheet is tightly framed -> pass_through. Fiducial
    # detection then runs on the full image as before. We don't assert any
    # specific answer here, just that the pipeline progressed past the
    # page-detection stage.
    assert result.failed_stage != "page_detection"
    assert len(result.answers) == 75
