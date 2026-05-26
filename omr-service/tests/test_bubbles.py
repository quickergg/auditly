import numpy as np
import cv2
import pytest
from bubbles import compute_fill_ratio, sample_all_bubbles
from constants import (
    CANONICAL_W, CANONICAL_H, GRID_TOP, ROW_PITCH,
    COLUMN_CHOICE_X, BUBBLE_SAMPLE_RADIUS, FILL_THRESHOLD,
)


def make_canonical_blank() -> np.ndarray:
    """White canonical image — no bubbles filled."""
    return np.ones((CANONICAL_H, CANONICAL_W, 3), dtype=np.uint8) * 255


def fill_bubble(img: np.ndarray, col: int, row: int, choice: int) -> np.ndarray:
    """Fill the bubble at (col, row, choice) with solid black."""
    img = img.copy()
    cx = COLUMN_CHOICE_X[col][choice]
    cy = GRID_TOP + row * ROW_PITCH
    cv2.circle(img, (cx, cy), BUBBLE_SAMPLE_RADIUS + 4, (0, 0, 0), -1)
    return img


class TestComputeFillRatio:
    def test_blank_cell_is_near_zero(self):
        img = make_canonical_blank()
        cx = COLUMN_CHOICE_X[0][0]
        cy = GRID_TOP
        ratio = compute_fill_ratio(img, cx, cy, BUBBLE_SAMPLE_RADIUS)
        assert ratio < 0.10

    def test_filled_cell_exceeds_threshold(self):
        img = make_canonical_blank()
        img = fill_bubble(img, col=0, row=0, choice=0)
        cx = COLUMN_CHOICE_X[0][0]
        cy = GRID_TOP
        ratio = compute_fill_ratio(img, cx, cy, BUBBLE_SAMPLE_RADIUS)
        assert ratio > FILL_THRESHOLD

    def test_half_filled_cell_returns_mid_range(self):
        img = make_canonical_blank()
        cx = COLUMN_CHOICE_X[0][2]
        cy = GRID_TOP
        # Draw a half-filled rectangle at the bubble position
        img[cy - BUBBLE_SAMPLE_RADIUS:cy, cx - BUBBLE_SAMPLE_RADIUS:cx + BUBBLE_SAMPLE_RADIUS] = 0
        ratio = compute_fill_ratio(img, cx, cy, BUBBLE_SAMPLE_RADIUS)
        assert 0.10 < ratio < 0.90


class TestSampleAllBubbles:
    def test_blank_sheet_returns_zero_matrix(self):
        img = make_canonical_blank()
        matrix = sample_all_bubbles(img)
        assert matrix.shape == (75, 5)
        assert np.all(matrix < FILL_THRESHOLD)

    def test_filled_bubble_shows_in_matrix(self):
        img = make_canonical_blank()
        img = fill_bubble(img, col=0, row=0, choice=2)  # Q1, choice C
        matrix = sample_all_bubbles(img)
        assert matrix[0, 2] > FILL_THRESHOLD   # Q1 choice C is shaded
        assert matrix[0, 0] < FILL_THRESHOLD   # Q1 choice A is blank
        assert matrix[0, 1] < FILL_THRESHOLD   # Q1 choice B is blank

    def test_last_question_bubble(self):
        img = make_canonical_blank()
        img = fill_bubble(img, col=2, row=24, choice=4)  # Q75, choice E
        matrix = sample_all_bubbles(img)
        assert matrix[74, 4] > FILL_THRESHOLD
        assert matrix[74, 0] < FILL_THRESHOLD
