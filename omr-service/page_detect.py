"""
Paper-first page detection.

See docs/superpowers/specs/2026-06-05-omr-paper-first-detection-design.md
"""
from dataclasses import dataclass, field
from typing import Optional

import cv2
import numpy as np


@dataclass
class PageDetection:
    """Result of detect_page().

    action: one of 'crop', 'pass_through', 'reject'.
    corners: [TL, TR, BR, BL] page corners when action='crop'; None otherwise.
    reason: 'ok' on success, or a specific reject reason
            ('no_quadrilateral', 'quad_not_convex', 'region_too_small',
             'aspect_implausible', 'not_rectangular_enough', etc.).
    metrics: observed values for the chosen / best-rejected candidate
             (area_fraction, vertex_count, shape_ratio, rectangularity).
    """
    action: str
    corners: Optional[list]
    reason: str
    metrics: dict = field(default_factory=dict)


def crop_to_page_bbox(img: np.ndarray, corners: list) -> np.ndarray:
    """Slice the image to the axis-aligned bounding box of the 4 corners.

    Pure NumPy slice — no warping, no interpolation. The cropped image's
    dimensions correspond to the page's pixel dimensions, restoring the
    image-is-page assumption that detect_fiducials() depends on.
    """
    xs = [c[0] for c in corners]
    ys = [c[1] for c in corners]
    x_min, x_max = min(xs), max(xs)
    y_min, y_max = min(ys), max(ys)
    return img[y_min:y_max + 1, x_min:x_max + 1]


def _order_corners(pts) -> list[tuple[int, int]]:
    """Reorder 4 vertices into canonical [TL, TR, BR, BL].

    TL = argmin(x+y) ; BR = argmax(x+y)
    TR = argmax(x-y) ; BL = argmin(x-y)

    Ties in sum are broken by y (TL has smaller y; BR has larger y).
    Ties in diff are broken by x (TR has larger x; BL has smaller x).

    Robust for any rotation up to ~45 degrees. `pts` may be a list of
    (x, y) tuples or an iterable of length-2 sequences.
    """
    pts = [(int(p[0]), int(p[1])) for p in pts]
    tl = min(pts, key=lambda p: (p[0] + p[1],  p[1]))   # min sum, break ties by y (smaller y = higher = TL)
    br = max(pts, key=lambda p: (p[0] + p[1],  p[1]))   # max sum, break ties by y (larger y = lower = BR)
    tr = max(pts, key=lambda p: (p[0] - p[1],  p[0]))   # max diff, break ties by x (larger x = righter = TR)
    bl = min(pts, key=lambda p: (p[0] - p[1],  p[0]))   # min diff, break ties by x (smaller x = lefter = BL)
    return [tl, tr, br, bl]


@dataclass
class _CandidateMetrics:
    """Internal: computed properties of a single candidate contour."""
    area_fraction: float
    vertex_count: int
    is_convex: bool
    shape_ratio: float        # minAreaRect short/long side ratio
    rectangularity: float     # contour_area / minAreaRect_area
    approx: Optional[np.ndarray]  # 4-vertex polygon if found, else None


_EPSILON_CASCADE = (0.02, 0.03, 0.04)


def _measure_candidate(contour, image_area: float) -> _CandidateMetrics:
    """Compute the full metrics dict for one contour. Pure function.

    The epsilon cascade tries successively looser polyDP approximations
    so real scans whose edges have small kinks still yield a 4-vertex
    polygon. Vertex_count records the FIRST attempt (eps=0.02) result for
    diagnostic logging even when no eps produces 4 vertices.
    """
    area = cv2.contourArea(contour)
    perimeter = cv2.arcLength(contour, True)

    # First attempt for vertex_count reporting
    first_approx = cv2.approxPolyDP(contour, _EPSILON_CASCADE[0] * perimeter, True)
    vertex_count = len(first_approx)

    # Epsilon cascade: pick the loosest eps that yields exactly 4 convex vertices
    approx: Optional[np.ndarray] = None
    is_convex = False
    for eps_frac in _EPSILON_CASCADE:
        cand = cv2.approxPolyDP(contour, eps_frac * perimeter, True)
        if len(cand) == 4 and cv2.isContourConvex(cand):
            approx = cand
            is_convex = True
            break

    # minAreaRect: rotation-invariant tightest bounding rectangle
    rect = cv2.minAreaRect(contour)
    (_, _), (rw, rh), _ = rect
    if min(rw, rh) > 0:
        shape_ratio = float(min(rw, rh) / max(rw, rh))
        rect_area = float(rw * rh)
        rectangularity = float(area / rect_area) if rect_area > 0 else 0.0
    else:
        shape_ratio = 0.0
        rectangularity = 0.0

    return _CandidateMetrics(
        area_fraction=float(area / image_area) if image_area > 0 else 0.0,
        vertex_count=vertex_count,
        is_convex=is_convex,
        shape_ratio=shape_ratio,
        rectangularity=rectangularity,
        approx=approx,
    )


from constants import (
    PAGE_AREA_FRAC_MIN,
    PAGE_SHAPE_RATIO_MIN, PAGE_SHAPE_RATIO_MAX,
    PAGE_RECTANGULARITY_MIN,
)


def _check_gates(m: _CandidateMetrics) -> tuple[bool, str]:
    """Apply all five page-detection gates to a candidate's metrics.

    Returns (True, 'ok') if every gate passes; otherwise (False, reason)
    where reason is one of the specific gate-failure codes. Gates are
    evaluated in a stable order so the same failing input always reports
    the same reason.
    """
    if m.area_fraction < PAGE_AREA_FRAC_MIN:
        return False, "region_too_small"
    if m.approx is None:
        return False, "no_quadrilateral"
    if not m.is_convex:
        return False, "quad_not_convex"
    if not (PAGE_SHAPE_RATIO_MIN <= m.shape_ratio <= PAGE_SHAPE_RATIO_MAX):
        return False, "aspect_implausible"
    if m.rectangularity < PAGE_RECTANGULARITY_MIN:
        return False, "not_rectangular_enough"
    return True, "ok"
