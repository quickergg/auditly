import json
import numpy as np
import cv2
import pytest
from processor import process_image, SheetResult
from constants import CANONICAL_W, CANONICAL_H, GRID_TOP, ROW_PITCH, COLUMN_CHOICE_X, BUBBLE_SAMPLE_RADIUS


def make_full_synthetic_sheet() -> bytes:
    """
    Build a complete synthetic answer sheet image with 4 corner fiducial squares.

    Returns raw JPEG bytes (as the processor receives from file upload).
    """
    # Make a slightly larger image to simulate the full sheet
    W, H = 850, 1100
    img = np.ones((H, W, 3), dtype=np.uint8) * 255

    # Draw fiducials
    fid_size = 30
    margin = 100
    for (x, y) in [(margin, margin), (W-margin-fid_size, margin),
                   (margin, H-margin-fid_size), (W-margin-fid_size, H-margin-fid_size)]:
        cv2.rectangle(img, (x, y), (x+fid_size, y+fid_size), (0, 0, 0), -1)

    # Encode to JPEG
    _, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 95])
    return buf.tobytes()


class TestProcessImage:
    def test_returns_sheet_result(self):
        image_bytes = make_full_synthetic_sheet()
        result = process_image(image_bytes)
        assert isinstance(result, SheetResult)

    def test_answers_dict_has_75_entries(self):
        image_bytes = make_full_synthetic_sheet()
        result = process_image(image_bytes)
        assert len(result.answers) == 75
        assert all(str(q) in result.answers for q in range(1, 76))

    def test_all_blank_sheet_returns_all_none_answers(self):
        image_bytes = make_full_synthetic_sheet()
        result = process_image(image_bytes)
        assert all(v is None for v in result.answers.values())
        assert result.processing_error is None

    def test_ocr_confidence_is_float(self):
        image_bytes = make_full_synthetic_sheet()
        result = process_image(image_bytes)
        assert isinstance(result.ocr_confidence, float)
        assert 0.0 <= result.ocr_confidence <= 1.0

    def test_invalid_bytes_returns_error(self):
        result = process_image(b"not an image")
        assert result.processing_error is not None
        assert "no_fiducials" in result.processing_error or "decode" in result.processing_error.lower()

    def test_to_dict_is_json_serializable(self):
        image_bytes = make_full_synthetic_sheet()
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
