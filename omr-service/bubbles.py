import cv2
import numpy as np
from constants import (
    CANONICAL_H, CANONICAL_W,
    GRID_TOP, ROW_PITCH, COLUMN_CHOICE_X,
    BUBBLE_SAMPLE_RADIUS,
)

# Precomputed circular mask for interior bubbles (full-radius ROI, no edge clamping).
# Avoids rebuilding the ogrid on every compute_fill_ratio call for the common case.
_r = BUBBLE_SAMPLE_RADIUS
_D = 2 * _r
_Y, _X = np.ogrid[:_D, :_D]
_FULL_CIRCLE_MASK: np.ndarray = (_X - _r) ** 2 + (_Y - _r) ** 2 <= _r ** 2
_FULL_CIRCLE_TOTAL: int = int(_FULL_CIRCLE_MASK.sum())


def compute_fill_ratio(img: np.ndarray, cx: int, cy: int, radius: int) -> float:
    """
    Compute the fraction of dark pixels within a circular region
    centered at (cx, cy) with the given radius.

    Dark pixels: those with grayscale value < 128.
    Returns a float in [0.0, 1.0].
    """
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY) if img.ndim == 3 else img

    # Clamp ROI to image bounds
    y1 = max(0, cy - radius)
    y2 = min(img.shape[0], cy + radius)
    x1 = max(0, cx - radius)
    x2 = min(img.shape[1], cx + radius)

    roi = gray[y1:y2, x1:x2]
    if roi.size == 0:
        return 0.0

    # Use the precomputed mask when the ROI has the expected full-radius shape;
    # rebuild it only for edge-clamped bubbles (rare in practice).
    h, w = roi.shape
    if radius == BUBBLE_SAMPLE_RADIUS and h == _D and w == _D:
        mask = _FULL_CIRCLE_MASK
        total = _FULL_CIRCLE_TOTAL
    else:
        Y, X = np.ogrid[:h, :w]
        lcy = cy - y1
        lcx = cx - x1
        mask = (X - lcx) ** 2 + (Y - lcy) ** 2 <= radius ** 2
        total = int(mask.sum())

    if total == 0:
        return 0.0

    dark = int(((roi < 128) & mask).sum())
    return dark / total


def sample_all_bubbles(img: np.ndarray) -> np.ndarray:
    """
    Sample all 75 bubble cells in the canonical warped image.

    Returns a (75, 5) NumPy array of fill ratios.
    Row index = question number - 1 (0-based).
    Column index = choice index (0=A, 1=B, 2=C, 3=D, 4=E).
    """
    # Convert once so compute_fill_ratio receives a grayscale array every call.
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY) if img.ndim == 3 else img

    matrix = np.zeros((75, 5), dtype=np.float32)
    for col_idx, col_xs in enumerate(COLUMN_CHOICE_X):
        for row_idx in range(25):
            q_idx = col_idx * 25 + row_idx
            cy = GRID_TOP + row_idx * ROW_PITCH
            for choice_idx, cx in enumerate(col_xs):
                matrix[q_idx, choice_idx] = compute_fill_ratio(
                    gray, cx, cy, BUBBLE_SAMPLE_RADIUS
                )
    return matrix
