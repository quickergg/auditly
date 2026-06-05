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
