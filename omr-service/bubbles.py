import cv2
import numpy as np
from constants import (
    CANONICAL_H, CANONICAL_W,
    BUBBLE_SAMPLE_RADIUS, BUBBLE_DARK_THRESHOLD,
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

    Dark pixels: those with grayscale value < BUBBLE_DARK_THRESHOLD (170).
    The cutoff is set above pencil graphite (~140) so pencil-shaded bubbles
    register, while still rejecting paper/printed-outline noise (~190+).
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

    dark = int(((roi < BUBBLE_DARK_THRESHOLD) & mask).sum())
    return dark / total


def sample_all_bubbles(img: np.ndarray, grid: np.ndarray) -> np.ndarray:
    """
    Sample all 75 bubble cells at the per-scan positions in `grid`.

    Args:
        img:  warped (normalized) canonical image, BGR or gray.
        grid: (75, 5, 2) array of (x, y) bubble centers from
              grid.build_bubble_grid().

    Returns a (75, 5) NumPy array of fill ratios.
    Row index = question number - 1; column index = choice (0=A … 4=E).
    """
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY) if img.ndim == 3 else img

    matrix = np.zeros((75, 5), dtype=np.float32)
    for q_idx in range(75):
        for choice_idx in range(5):
            cx = int(round(grid[q_idx, choice_idx, 0]))
            cy = int(round(grid[q_idx, choice_idx, 1]))
            matrix[q_idx, choice_idx] = compute_fill_ratio(
                gray, cx, cy, BUBBLE_SAMPLE_RADIUS
            )
    return matrix


import logging as _logging
import os as _os

_cnn_logger = _logging.getLogger("omr.cnn")


def sample_all_bubbles_hybrid(img: np.ndarray, grid: np.ndarray) -> np.ndarray:
    """Hybrid sampler: heuristic for clear cases, CNN for gray zone only.

    When OMR_USE_CNN=false (default), identical to sample_all_bubbles().
    When OMR_USE_CNN=true, bubbles with fill_ratio in [GRAY_ZONE_LOW,
    GRAY_ZONE_HIGH] are classified by the CNN (P(filled) replaces
    fill_ratio in the returned matrix). fill_ratio and cnn_prob are
    kept as separate variables — fill_ratio is never overwritten.

    Set OMR_DEBUG_CNN=true (with OMR_USE_CNN=true) to log per-bubble
    fill_ratio / cnn_prob / zone for calibration and results analysis.
    """
    from constants import GRAY_ZONE_LOW, GRAY_ZONE_HIGH

    use_cnn = _os.getenv("OMR_USE_CNN", "false").lower() == "true"
    debug   = use_cnn and _os.getenv("OMR_DEBUG_CNN", "false").lower() == "true"
    gray    = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY) if img.ndim == 3 else img
    matrix  = np.zeros((75, 5), dtype=np.float32)

    for q in range(75):
        for c in range(5):
            cx = int(round(grid[q, c, 0]))
            cy = int(round(grid[q, c, 1]))
            fill_ratio = compute_fill_ratio(gray, cx, cy, BUBBLE_SAMPLE_RADIUS)

            if use_cnn and GRAY_ZONE_LOW <= fill_ratio <= GRAY_ZONE_HIGH:
                roi = gray[
                    max(0, cy - 18):min(gray.shape[0], cy + 18),
                    max(0, cx - 18):min(gray.shape[1], cx + 18),
                ]
                if roi.shape != (36, 36):
                    padded = np.zeros((36, 36), dtype=np.uint8)
                    y_off = (36 - roi.shape[0]) // 2
                    x_off = (36 - roi.shape[1]) // 2
                    padded[y_off:y_off + roi.shape[0], x_off:x_off + roi.shape[1]] = roi
                    roi = padded
                from cnn.inference import classify_gray_zone
                cnn_prob    = classify_gray_zone(roi)
                final_score = cnn_prob
                zone        = "gray"
            else:
                cnn_prob    = None
                final_score = fill_ratio
                zone        = "low" if fill_ratio < GRAY_ZONE_LOW else "high"

            if debug:
                _cnn_logger.debug(
                    "q%d c%d zone=%-4s fill_ratio=%.3f cnn_prob=%-5s final=%.3f",
                    q + 1, c, zone, fill_ratio,
                    f"{cnn_prob:.3f}" if cnn_prob is not None else "N/A",
                    final_score,
                )

            matrix[q, c] = final_score

    return matrix
