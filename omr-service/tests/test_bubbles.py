import numpy as np
import cv2
import pytest
from bubbles import compute_fill_ratio, sample_all_bubbles
from constants import (
    CANONICAL_W, CANONICAL_H, GRID_TOP, ROW_PITCH,
    COLUMN_CHOICE_X, BUBBLE_SAMPLE_RADIUS, FILL_THRESHOLD,
)


# ---------------------------------------------------------------------------
# Shared fixtures
# ---------------------------------------------------------------------------

@pytest.fixture(scope="module")
def blank_canonical() -> np.ndarray:
    """White canonical image allocated once per module — never mutate directly."""
    return np.ones((CANONICAL_H, CANONICAL_W, 3), dtype=np.uint8) * 255


def fill_bubble(img: np.ndarray, col: int, row: int, choice: int) -> np.ndarray:
    """Return a copy of *img* with the bubble at (col, row, choice) filled solid black."""
    img = img.copy()
    cx = COLUMN_CHOICE_X[col][choice]
    cy = GRID_TOP + row * ROW_PITCH
    cv2.circle(img, (cx, cy), BUBBLE_SAMPLE_RADIUS + 4, (0, 0, 0), -1)
    return img


# ---------------------------------------------------------------------------
# compute_fill_ratio
# ---------------------------------------------------------------------------

class TestComputeFillRatio:
    def test_blank_cell_is_near_zero(self, blank_canonical):
        cx = COLUMN_CHOICE_X[0][0]
        cy = GRID_TOP
        ratio = compute_fill_ratio(blank_canonical, cx, cy, BUBBLE_SAMPLE_RADIUS)
        assert ratio < 0.10

    def test_filled_cell_exceeds_threshold(self, blank_canonical):
        img = fill_bubble(blank_canonical, col=0, row=0, choice=0)
        cx = COLUMN_CHOICE_X[0][0]
        cy = GRID_TOP
        ratio = compute_fill_ratio(img, cx, cy, BUBBLE_SAMPLE_RADIUS)
        assert ratio > FILL_THRESHOLD

    def test_half_filled_cell_returns_mid_range(self, blank_canonical):
        img = blank_canonical.copy()
        cx = COLUMN_CHOICE_X[0][2]
        cy = GRID_TOP
        # Fill only the top half of the bubble bounding box with black
        img[cy - BUBBLE_SAMPLE_RADIUS:cy, cx - BUBBLE_SAMPLE_RADIUS:cx + BUBBLE_SAMPLE_RADIUS] = 0
        ratio = compute_fill_ratio(img, cx, cy, BUBBLE_SAMPLE_RADIUS)
        assert 0.10 < ratio < 0.90


# ---------------------------------------------------------------------------
# sample_all_bubbles
# ---------------------------------------------------------------------------

class TestSampleAllBubbles:
    def test_blank_sheet_returns_zero_matrix(self, blank_canonical):
        matrix = sample_all_bubbles(blank_canonical)
        assert matrix.shape == (75, 5)
        assert np.all(matrix < FILL_THRESHOLD)

    def test_filled_bubble_shows_in_matrix(self, blank_canonical):
        img = fill_bubble(blank_canonical, col=0, row=0, choice=2)  # Q1, choice C
        matrix = sample_all_bubbles(img)
        assert matrix[0, 2] > FILL_THRESHOLD   # Q1 choice C is shaded
        assert matrix[0, 0] < FILL_THRESHOLD   # Q1 choice A is blank
        assert matrix[0, 1] < FILL_THRESHOLD   # Q1 choice B is blank

    def test_last_question_bubble(self, blank_canonical):
        img = fill_bubble(blank_canonical, col=2, row=24, choice=4)  # Q75, choice E
        matrix = sample_all_bubbles(img)
        assert matrix[74, 4] > FILL_THRESHOLD
        assert matrix[74, 0] < FILL_THRESHOLD
