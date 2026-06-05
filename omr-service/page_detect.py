"""
Paper-first page detection.

See docs/superpowers/specs/2026-06-05-omr-paper-first-detection-design.md
"""
from dataclasses import dataclass, field
from typing import Optional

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
