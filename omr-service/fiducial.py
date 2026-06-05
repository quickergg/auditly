import cv2
import numpy as np
from constants import (
    CANONICAL_W, CANONICAL_H,
    FIDUCIAL_MIN_AREA, FIDUCIAL_MAX_AREA,
    BINARIZE_THRESHOLD,
)


def _corner_centroid(binary: np.ndarray, x1: int, y1: int, x2: int, y2: int):
    """Return centroid of dark pixels in a corner patch, or None if too few.

    The 50-pixel floor is a sanity check: even a tiny clipped fiducial should
    contribute at least a small dark blob. Contours that pass the area filter
    will have orders of magnitude more dark pixels.
    """
    roi = binary[y1:y2, x1:x2]
    ys, xs = np.where(roi > 0)
    if len(xs) < 50:
        return None
    cx = int(np.mean(xs)) + x1
    cy = int(np.mean(ys)) + y1
    return (cx, cy)


def _points_to_corners(pts: list[tuple[int, int]]) -> list[np.ndarray]:
    """Convert a [tl, tr, br, bl] list of (x, y) tuples to float32 arrays."""
    return [np.array(pt, dtype=np.float32) for pt in pts]


def detect_fiducials(img: np.ndarray) -> list[np.ndarray] | None:
    """
    Detect 4 corner fiducials (black squares) in the image.

    Returns a list of 4 corner points [tl, tr, br, bl] (each a 2D point
    [x, y] in float32), or None if fewer than 4 are found.

    Strategy:
      1. Primary: contour-based detection with area/aspect/fill filters,
         scaled relative to image size vs canonical 2550x3300.
      2. Fallback: corner-patch centroid search — looks for dark pixels
         in 15% corner regions, to handle fiducials clipped at the edge.

    Uses RETR_LIST (not RETR_EXTERNAL) so that fiducials nested inside a
    dark-background blob are still discoverable. On a dark surface (gray <
    BINARIZE_THRESHOLD), the inverted binary makes the whole surrounding
    background one giant "ink" region with the page as a hole and the
    fiducials as ink islands inside that hole — RETR_EXTERNAL would miss
    them entirely. The area/aspect/fill filters narrow the contour list to
    the 4 real fiducials regardless of nesting.
    """
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    _, binary = cv2.threshold(gray, BINARIZE_THRESHOLD, 255, cv2.THRESH_BINARY_INV)

    h, w = img.shape[:2]

    # ── Primary: contour-based detection ────────────────────────────────
    contours, _ = cv2.findContours(binary, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)

    # Scale area thresholds relative to input image size vs canonical dimensions
    scale = (h * w) / (CANONICAL_W * CANONICAL_H)
    min_area = FIDUCIAL_MIN_AREA * scale
    max_area = FIDUCIAL_MAX_AREA * scale

    candidates = []
    for cnt in contours:
        area = cv2.contourArea(cnt)
        if not (min_area <= area <= max_area):
            continue
        bx, by, bw, bh = cv2.boundingRect(cnt)
        aspect = bw / bh if bh > 0 else 0
        # Fiducials are square (aspect ratio close to 1)
        if not (0.6 <= aspect <= 1.4):
            continue
        # Fiducials must be solid black (high fill ratio)
        roi = binary[by:by+bh, bx:bx+bw]
        fill = np.sum(roi > 0) / (bw * bh)
        if fill < 0.75:
            continue
        cx, cy = bx + bw // 2, by + bh // 2
        candidates.append((cx, cy))

    if len(candidates) >= 4:
        # Pick the 4 candidates closest to the 4 corners
        corner_targets = [(0, 0), (w, 0), (w, h), (0, h)]  # tl, tr, br, bl
        chosen = []
        used = set()
        for tx, ty in corner_targets:
            best_idx = min(
                (i for i in range(len(candidates)) if i not in used),
                key=lambda i: (candidates[i][0] - tx)**2 + (candidates[i][1] - ty)**2
            )
            chosen.append(candidates[best_idx])
            used.add(best_idx)

        return _points_to_corners(chosen)

    # ── Fallback: corner-patch centroid search ───────────────────────────
    # Look for dark pixels in each 15% corner region. This handles fiducials
    # that are partially clipped at the image edges after rotation/cropping.
    margin_w = max(1, int(w * 0.15))
    margin_h = max(1, int(h * 0.15))

    corner_patches = [
        (0,       0,       margin_w, margin_h),   # TL
        (w - margin_w, 0, w,        margin_h),    # TR
        (w - margin_w, h - margin_h, w, h),       # BR
        (0,       h - margin_h, margin_w, h),     # BL
    ]

    chosen = []
    for x1, y1, x2, y2 in corner_patches:
        pt = _corner_centroid(binary, x1, y1, x2, y2)
        if pt is None:
            return None
        chosen.append(pt)

    return _points_to_corners(chosen)


def warp_to_canonical(img: np.ndarray, corners: list[np.ndarray]) -> np.ndarray:
    """
    Apply perspective transform so the 4 fiducial corners map to the
    4 corners of a CANONICAL_W x CANONICAL_H canvas.

    Raises ValueError if corners does not contain exactly 4 points.
    """
    if len(corners) != 4:
        raise ValueError(f"warp_to_canonical requires exactly 4 corners, got {len(corners)}")
    tl, tr, br, bl = corners
    src = np.array([tl, tr, br, bl], dtype=np.float32)
    dst = np.array([
        [0, 0],
        [CANONICAL_W - 1, 0],
        [CANONICAL_W - 1, CANONICAL_H - 1],
        [0, CANONICAL_H - 1],
    ], dtype=np.float32)
    M = cv2.getPerspectiveTransform(src, dst)
    warped = cv2.warpPerspective(img, M, (CANONICAL_W, CANONICAL_H),
                                  flags=cv2.INTER_LINEAR,
                                  borderMode=cv2.BORDER_CONSTANT,
                                  borderValue=(255, 255, 255))
    return warped
