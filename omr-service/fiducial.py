import cv2
import numpy as np
from dataclasses import dataclass
from typing import Literal
from constants import (
    CANONICAL_W, CANONICAL_H,
    FIDUCIAL_MIN_AREA, FIDUCIAL_MAX_AREA,
    BINARIZE_THRESHOLD,
    FIDUCIAL_INSET_X_CANONICAL, FIDUCIAL_INSET_Y_CANONICAL,
)


def _points_to_corners(pts: list[tuple[int, int]]) -> list[np.ndarray]:
    """Convert a [tl, tr, br, bl] list of (x, y) tuples to float32 arrays."""
    return [np.array(pt, dtype=np.float32) for pt in pts]


@dataclass
class FiducialResult:
    """Result from detect_fiducials_with_fallback.

    corners: [TL, TR, BR, BL] float32 arrays — passed directly to warp_to_canonical.
    source:  'fiducials'    = primary contour detection succeeded.
             'page_corners' = primary failed; positions estimated from page quad.
    """
    corners: list[np.ndarray]
    source: Literal["fiducials", "page_corners"]


# Derived from inset constants — used by _estimate_fiducials_from_page_corners.
_PAGE_W_CAN = CANONICAL_W + 2 * FIDUCIAL_INSET_X_CANONICAL   # 2690
_PAGE_H_CAN = CANONICAL_H + 2 * FIDUCIAL_INSET_Y_CANONICAL   # 3432
_FRAC_X = FIDUCIAL_INSET_X_CANONICAL / _PAGE_W_CAN             # ≈ 0.0260
_FRAC_Y = FIDUCIAL_INSET_Y_CANONICAL / _PAGE_H_CAN             # ≈ 0.0192


def _estimate_fiducials_from_page_corners(
    page_corners: list[tuple[int, int]]
) -> list[np.ndarray]:
    """
    Estimate fiducial centroid positions in input-image space from the page quad.

    Uses a perspective-correct 4-point homography mapping fractional positions
    on the page quad to input-image coordinates.  Exact for a planar surface
    under perspective projection.

    Args:
        page_corners: [TL, TR, BR, BL] page quad corners in input-image space,
                      as returned by detect_page() transformed to the cropped
                      image's coordinate system.

    Returns:
        [TL, TR, BR, BL] float32 arrays in the same format as detect_fiducials().
    """
    src = np.array([[0, 0], [1, 0], [1, 1], [0, 1]], dtype=np.float32)
    dst = np.array(page_corners, dtype=np.float32)
    H = cv2.getPerspectiveTransform(src, dst)
    frac_pts = np.array([
        [_FRAC_X,       _FRAC_Y      ],   # TL
        [1 - _FRAC_X,   _FRAC_Y      ],   # TR
        [1 - _FRAC_X,   1 - _FRAC_Y  ],   # BR
        [_FRAC_X,       1 - _FRAC_Y  ],   # BL
    ], dtype=np.float32).reshape(1, -1, 2)
    pts = cv2.perspectiveTransform(frac_pts, H).reshape(-1, 2)
    return [np.array(p, dtype=np.float32) for p in pts]


def detect_fiducials_with_fallback(
    img: np.ndarray,
    page_corners: list[tuple[int, int]] | None = None,
) -> FiducialResult | None:
    """
    Try primary contour-based fiducial detection; fall back to page-corner
    estimation if primary finds < 4 fiducials and page_corners is provided.

    This is the public entry point for all production callers.
    detect_fiducials() is called internally for the primary path.

    Args:
        img:          Image to detect fiducials in.  Should be the page-cropped
                      image (crop_to_page_bbox output) when detect_page returned
                      action='crop', or the full image for pass_through.
        page_corners: [TL, TR, BR, BL] page quad corners in img's coordinate
                      space, or None.  Only provided when detect_page returned
                      action='crop'.  Ignored if primary detection succeeds.

    Returns:
        FiducialResult(corners, source) or None if no method finds 4 positions.
        source='fiducials'    when the primary contour path succeeded.
        source='page_corners' when primary failed and page_corners was used.
    """
    primary = detect_fiducials(img)
    if primary is not None:
        return FiducialResult(corners=primary, source="fiducials")
    if page_corners is not None:
        estimated = _estimate_fiducials_from_page_corners(page_corners)
        return FiducialResult(corners=estimated, source="page_corners")
    return None


def detect_fiducials(img: np.ndarray) -> list[np.ndarray] | None:
    """
    Detect 4 corner fiducials (black squares) in the image using contour-based
    detection with area/aspect/fill filters.

    Returns a list of 4 corner points [tl, tr, br, bl] (each a 2D float32
    array [x, y]), or None if fewer than 4 candidates are found.

    Uses RETR_LIST so fiducials nested inside a dark-background blob are
    still discoverable. Area thresholds are scaled relative to image size
    vs the canonical 2550x3300 dimensions.
    """
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    _, binary = cv2.threshold(gray, BINARIZE_THRESHOLD, 255, cv2.THRESH_BINARY_INV)

    h, w = img.shape[:2]

    # ── Contour-based detection ──────────────────────────────────────────
    contours, _ = cv2.findContours(binary, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)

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
        corner_targets = [(0, 0), (w, 0), (w, h), (0, h)]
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

    return None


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
