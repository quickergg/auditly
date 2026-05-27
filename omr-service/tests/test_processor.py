import json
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
