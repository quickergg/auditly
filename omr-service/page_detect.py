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

    action: one of 'crop', 'soft_crop', 'pass_through', 'reject'.
    corners: [TL, TR, BR, BL] page corners when action in ('crop', 'soft_crop'); None otherwise.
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
    PAGE_PASS_THROUGH_FRAC_MIN,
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


def _metrics_to_dict(m: _CandidateMetrics) -> dict:
    return {
        "area_fraction": round(m.area_fraction, 4),
        "vertex_count": m.vertex_count,
        "is_convex": m.is_convex,
        "shape_ratio": round(m.shape_ratio, 4),
        "rectangularity": round(m.rectangularity, 4),
    }


def detect_page(img: np.ndarray) -> PageDetection:
    """Locate the answer sheet in `img` and decide crop / pass_through / reject.

    Algorithm (see spec for full rationale):
      1. Convert to grayscale + light Gaussian blur (noise suppression).
      2. Otsu auto-threshold.
      3. External contours, sorted largest to smallest.
      4. For each contour: measure metrics + try epsilon-cascade quad
         approximation; check the five gates; if passed, decide pass_through
         vs crop based on area_fraction.
      5. If no contour passes, return reject with the highest-area
         candidate's specific failure reason.
    """
    h, w = img.shape[:2]
    image_area = float(h * w)

    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY) if img.ndim == 3 else img
    blurred = cv2.GaussianBlur(gray, (5, 5), 0)
    _, binary = cv2.threshold(blurred, 0, 255,
                              cv2.THRESH_BINARY | cv2.THRESH_OTSU)
    contours, _ = cv2.findContours(binary, cv2.RETR_EXTERNAL,
                                   cv2.CHAIN_APPROX_SIMPLE)

    if not contours:
        return PageDetection("reject", None, "no_contours_found", {})

    # Sort largest-first; iterate until a candidate passes all gates.
    sorted_contours = sorted(contours, key=cv2.contourArea, reverse=True)
    best_failed_metrics: Optional[_CandidateMetrics] = None
    best_failed_reason = "no_candidate_above_min_area"

    for c in sorted_contours:
        m = _measure_candidate(c, image_area)
        if m.area_fraction < PAGE_AREA_FRAC_MIN:
            # All remaining contours are even smaller; stop iterating.
            break

        passed, reason = _check_gates(m)
        if passed:
            corners = _order_corners(m.approx.reshape(-1, 2).tolist())
            metrics = _metrics_to_dict(m)
            if m.area_fraction > PAGE_PASS_THROUGH_FRAC_MIN:
                return PageDetection("pass_through", None, "ok", metrics)
            return PageDetection("crop", corners, "ok", metrics)

        # Track the highest-area failure for the reject reason.
        if best_failed_metrics is None:
            best_failed_metrics = m
            best_failed_reason = reason

    metrics = _metrics_to_dict(best_failed_metrics) if best_failed_metrics else {}
    if (best_failed_metrics is not None
            and best_failed_metrics.approx is not None
            and best_failed_reason == "not_rectangular_enough"):
        corners = _order_corners(best_failed_metrics.approx.reshape(-1, 2).tolist())
        return PageDetection("soft_crop", corners, best_failed_reason, metrics)
    return PageDetection("reject", None, best_failed_reason, metrics)


def render_page_overlay(img: np.ndarray, det: PageDetection) -> np.ndarray:
    """Render a debug overlay showing the detected quad + metrics.

    Used by processor.py when DEBUG_OMR=1 is set. Returns a BGR copy
    of `img` with the page polygon drawn (green if action!='reject',
    red otherwise), corners labelled TL/TR/BR/BL, and the metrics dict
    text-overlaid at the top-left so the debug image is self-explanatory
    without needing to consult logs.
    """
    if img.ndim == 2:
        overlay = cv2.cvtColor(img, cv2.COLOR_GRAY2BGR)
    else:
        overlay = img.copy()

    color = (0, 200, 0) if det.action != "reject" else (0, 0, 220)

    if det.corners is not None:
        pts = np.array(det.corners, dtype=np.int32)
        cv2.polylines(overlay, [pts], isClosed=True, color=color, thickness=4)
        labels = ("TL", "TR", "BR", "BL")
        for (x, y), label in zip(det.corners, labels):
            cv2.circle(overlay, (int(x), int(y)), 12, color, -1)
            cv2.putText(overlay, label, (int(x) + 14, int(y) - 8),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.9, color, 2, cv2.LINE_AA)

    # Metrics text block at the top-left
    h = overlay.shape[0]
    text_lines = [f"action={det.action}", f"reason={det.reason}"]
    for k in ("area_fraction", "shape_ratio", "rectangularity", "vertex_count"):
        if k in det.metrics:
            text_lines.append(f"{k}={det.metrics[k]}")
    y0 = max(40, h // 40)
    for i, line in enumerate(text_lines):
        cv2.putText(overlay, line, (20, y0 + i * 32),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0, 0, 0), 4, cv2.LINE_AA)
        cv2.putText(overlay, line, (20, y0 + i * 32),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.8, color, 2, cv2.LINE_AA)
    return overlay
