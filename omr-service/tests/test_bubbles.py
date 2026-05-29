import numpy as np
import cv2
import pytest
from bubbles import compute_fill_ratio, sample_all_bubbles
from constants import CANONICAL_W, CANONICAL_H, BUBBLE_SAMPLE_RADIUS, FILL_THRESHOLD


@pytest.fixture(scope="module")
def blank_canonical() -> np.ndarray:
    return np.ones((CANONICAL_H, CANONICAL_W, 3), dtype=np.uint8) * 255


def simple_grid() -> np.ndarray:
    """A deterministic 75x5x2 grid spread across the canonical image for tests."""
    grid = np.zeros((75, 5, 2), dtype=np.float32)
    for page_col in range(3):
        base_x = 300 + page_col * 800
        for row in range(25):
            q = page_col * 25 + row
            cy = 600 + row * 100
            for choice in range(5):
                grid[q, choice] = (base_x + choice * 70, cy)
    return grid


def fill_at(img, grid, q_idx, choice):
    img = img.copy()
    cx, cy = int(grid[q_idx, choice, 0]), int(grid[q_idx, choice, 1])
    cv2.circle(img, (cx, cy), BUBBLE_SAMPLE_RADIUS + 4, (0, 0, 0), -1)
    return img


class TestComputeFillRatio:
    def test_blank_cell_is_near_zero(self, blank_canonical):
        ratio = compute_fill_ratio(blank_canonical, 300, 600, BUBBLE_SAMPLE_RADIUS)
        assert ratio < 0.10

    def test_filled_cell_exceeds_threshold(self, blank_canonical):
        img = blank_canonical.copy()
        cv2.circle(img, (300, 600), BUBBLE_SAMPLE_RADIUS + 4, (0, 0, 0), -1)
        ratio = compute_fill_ratio(img, 300, 600, BUBBLE_SAMPLE_RADIUS)
        assert ratio > FILL_THRESHOLD


class TestSampleAllBubbles:
    def test_blank_sheet_returns_zero_matrix(self, blank_canonical):
        grid = simple_grid()
        matrix = sample_all_bubbles(blank_canonical, grid)
        assert matrix.shape == (75, 5)
        assert np.all(matrix < FILL_THRESHOLD)

    def test_filled_bubble_shows_in_matrix(self, blank_canonical):
        grid = simple_grid()
        img = fill_at(blank_canonical, grid, q_idx=0, choice=2)  # Q1 choice C
        matrix = sample_all_bubbles(img, grid)
        assert matrix[0, 2] > FILL_THRESHOLD
        assert matrix[0, 0] < FILL_THRESHOLD

    def test_last_question_bubble(self, blank_canonical):
        grid = simple_grid()
        img = fill_at(blank_canonical, grid, q_idx=74, choice=4)  # Q75 choice E
        matrix = sample_all_bubbles(img, grid)
        assert matrix[74, 4] > FILL_THRESHOLD
        assert matrix[74, 0] < FILL_THRESHOLD
