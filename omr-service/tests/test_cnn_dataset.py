import numpy as np
import pytest

torch = pytest.importorskip("torch")
from cnn.dataset import extract_roi, parse_manifest_row, labels_from_answer_str


class TestExtractRoi:
    def test_center_bubble_shape(self):
        gray = np.zeros((200, 200), dtype=np.uint8)
        assert extract_roi(gray, cx=100, cy=100).shape == (36, 36)

    def test_edge_bubble_padded_to_36x36(self):
        gray = np.zeros((200, 200), dtype=np.uint8)
        assert extract_roi(gray, cx=5, cy=100).shape == (36, 36)

    def test_dtype_preserved(self):
        gray = np.zeros((200, 200), dtype=np.uint8)
        assert extract_roi(gray, cx=100, cy=100).dtype == np.uint8

    def test_center_pixel_preserved(self):
        gray = np.zeros((200, 200), dtype=np.uint8)
        gray[100, 100] = 200
        roi = extract_roi(gray, cx=100, cy=100)
        assert roi[17:19, 17:19].max() == 200


class TestParseManifestRow:
    def test_should_accept_true(self):
        row = {"filename": "IMG.jpg", "should_accept": "1",
               "answers": "A" * 75, "conditions": "", "notes": ""}
        assert parse_manifest_row(row)["should_accept"] is True

    def test_should_accept_false(self):
        row = {"filename": "IMG.jpg", "should_accept": "0",
               "answers": "A" * 75, "conditions": "", "notes": ""}
        assert parse_manifest_row(row)["should_accept"] is False


class TestLabelsFromAnswerStr:
    def test_length(self):
        assert len(labels_from_answer_str("A" * 75)) == 75

    def test_filled_choice_labeled_filled(self):
        labels = labels_from_answer_str("A" + "B" * 74)
        row0 = dict(labels[0])  # {choice_idx: label}
        assert row0[0] == "filled"
        assert row0[1] == "empty"

    def test_blank_all_empty(self):
        labels = labels_from_answer_str("_" + "B" * 74)
        assert all(lbl == "empty" for _, lbl in labels[0])

    def test_double_mark_excluded(self):
        labels = labels_from_answer_str("X" + "B" * 74)
        assert labels[0] is None

    def test_invalid_char_raises(self):
        with pytest.raises(ValueError):
            labels_from_answer_str("Z" + "A" * 74)
