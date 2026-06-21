import os
import numpy as np
import cv2
import pytest
from unittest.mock import patch

from constants import (
    CANONICAL_W, CANONICAL_H, BUBBLE_SAMPLE_RADIUS,
    FILL_THRESHOLD, GRAY_ZONE_LOW, GRAY_ZONE_HIGH,
)


def _blank():
    return np.ones((CANONICAL_H, CANONICAL_W, 3), dtype=np.uint8) * 255


def _grid():
    grid = np.zeros((75, 5, 2), dtype=np.float32)
    for page_col in range(3):
        base_x = 300 + page_col * 800
        for row in range(25):
            q = page_col * 25 + row
            cy = 600 + row * 100
            for choice in range(5):
                grid[q, choice] = (base_x + choice * 70, cy)
    return grid


class TestSampleAllBubblesHybrid:
    def test_flag_false_matches_heuristic(self):
        from bubbles import sample_all_bubbles, sample_all_bubbles_hybrid
        img, grid = _blank(), _grid()
        m1 = sample_all_bubbles(img, grid)
        with patch.dict(os.environ, {"OMR_USE_CNN": "false"}):
            m2 = sample_all_bubbles_hybrid(img, grid)
        np.testing.assert_array_equal(m1, m2)

    def test_cnn_not_called_on_blank_sheet(self):
        from bubbles import sample_all_bubbles_hybrid
        img, grid = _blank(), _grid()
        with patch.dict(os.environ, {"OMR_USE_CNN": "true"}):
            with patch("cnn.inference.classify_gray_zone") as mock_cnn:
                sample_all_bubbles_hybrid(img, grid)
        mock_cnn.assert_not_called()

    def test_gray_zone_bubble_uses_cnn_output(self):
        from bubbles import sample_all_bubbles_hybrid
        img, grid = _blank(), _grid()
        gray_val = (GRAY_ZONE_LOW + GRAY_ZONE_HIGH) / 2  # 0.30
        cnn_output = 0.85

        def fake_fill(gray, cx, cy, radius):
            g = grid
            if abs(cx - int(g[0, 0, 0])) < 5 and abs(cy - int(g[0, 0, 1])) < 5:
                return gray_val
            return 0.01

        with patch.dict(os.environ, {"OMR_USE_CNN": "true"}):
            with patch("bubbles.compute_fill_ratio", side_effect=fake_fill):
                with patch("cnn.inference.classify_gray_zone", return_value=cnn_output):
                    matrix = sample_all_bubbles_hybrid(img, grid)

        assert abs(matrix[0, 0] - cnn_output) < 1e-6

    def test_output_shape(self):
        from bubbles import sample_all_bubbles_hybrid
        img, grid = _blank(), _grid()
        with patch.dict(os.environ, {"OMR_USE_CNN": "false"}):
            m = sample_all_bubbles_hybrid(img, grid)
        assert m.shape == (75, 5)
        assert m.dtype == np.float32
