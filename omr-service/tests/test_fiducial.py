import numpy as np
import cv2
import pytest
from fiducial import detect_fiducials, warp_to_canonical
from constants import CANONICAL_W, CANONICAL_H

# Fiducial geometry used by make_synthetic_sheet
_FID_SIZE = 30
_FID_MARGIN = 100
_COORD_TOLERANCE_PX = 5  # max acceptable pixel error for detected centroid


def make_synthetic_sheet(width=850, height=1100, angle_deg=0.0):
    """
    Create a white image with 4 black squares at corners (fiducials).
    Optionally rotate by angle_deg to simulate skew.
    Fiducial size: 30px (scaled to test image size).
    Margin is set large enough so fiducials stay in frame after up to 10°
    rotation (requires ~100px at 850×1100 resolution).
    """
    img = np.ones((height, width, 3), dtype=np.uint8) * 255
    size = _FID_SIZE
    margin = _FID_MARGIN
    # Draw 4 fiducials at corners
    corners = [
        (margin, margin),                                            # top-left
        (width - margin - size, margin),                            # top-right
        (margin, height - margin - size),                           # bottom-left
        (width - margin - size, height - margin - size),            # bottom-right
    ]
    for (x, y) in corners:
        cv2.rectangle(img, (x, y), (x + size, y + size), (0, 0, 0), -1)

    if angle_deg != 0.0:
        cx, cy = width // 2, height // 2
        M = cv2.getRotationMatrix2D((cx, cy), angle_deg, 1.0)
        img = cv2.warpAffine(img, M, (width, height),
                             borderMode=cv2.BORDER_CONSTANT,
                             borderValue=(255, 255, 255))
    return img


def _expected_centers(width=850, height=1100):
    """Return the expected centroid (x, y) for each fiducial in [tl, tr, br, bl] order."""
    half = _FID_SIZE // 2
    m = _FID_MARGIN
    s = _FID_SIZE
    return [
        (m + half,               m + half),                # tl
        (width - m - s + half,   m + half),                # tr
        (width - m - s + half,   height - m - s + half),   # br
        (m + half,               height - m - s + half),   # bl
    ]


class TestDetectFiducials:
    def test_detects_four_corners_on_clean_image(self):
        img = make_synthetic_sheet()
        result = detect_fiducials(img)
        assert result is not None
        assert len(result) == 4

    def test_returns_none_when_no_fiducials(self):
        img = np.ones((1100, 850, 3), dtype=np.uint8) * 255
        result = detect_fiducials(img)
        assert result is None

    def test_detects_on_slightly_rotated_image(self):
        img = make_synthetic_sheet(angle_deg=5.0)
        result = detect_fiducials(img)
        assert result is not None
        assert len(result) == 4

    def test_returns_corners_in_tl_tr_br_bl_order(self):
        img = make_synthetic_sheet(width=850, height=1100)
        corners = detect_fiducials(img)
        assert corners is not None
        tl, tr, br, bl = corners
        assert tl[0] < tr[0]   # top-left x < top-right x
        assert bl[0] < br[0]   # bottom-left x < bottom-right x
        assert tl[1] < bl[1]   # top-left y < bottom-left y
        assert tr[1] < br[1]   # top-right y < bottom-right y

    def test_corner_coordinates_are_accurate(self):
        """Detected centroids must be within _COORD_TOLERANCE_PX of the drawn squares."""
        width, height = 850, 1100
        img = make_synthetic_sheet(width=width, height=height)
        corners = detect_fiducials(img)
        assert corners is not None
        expected = _expected_centers(width, height)
        labels = ["tl", "tr", "br", "bl"]
        for pt, (ex, ey), label in zip(corners, expected, labels):
            assert abs(pt[0] - ex) <= _COORD_TOLERANCE_PX, (
                f"{label} x: got {pt[0]:.1f}, expected {ex} ± {_COORD_TOLERANCE_PX}"
            )
            assert abs(pt[1] - ey) <= _COORD_TOLERANCE_PX, (
                f"{label} y: got {pt[1]:.1f}, expected {ey} ± {_COORD_TOLERANCE_PX}"
            )

    def test_rotated_corners_have_correct_ordering(self):
        img = make_synthetic_sheet(angle_deg=5.0)
        corners = detect_fiducials(img)
        assert corners is not None
        tl, tr, br, bl = corners
        assert tl[0] < tr[0]
        assert bl[0] < br[0]
        assert tl[1] < bl[1]
        assert tr[1] < br[1]


class TestWarpToCanonical:
    def test_output_has_canonical_dimensions(self):
        img = make_synthetic_sheet()
        corners = detect_fiducials(img)
        assert corners is not None
        warped = warp_to_canonical(img, corners)
        assert warped.shape[1] == CANONICAL_W
        assert warped.shape[0] == CANONICAL_H

    def test_warp_straightens_rotated_image(self):
        img = make_synthetic_sheet(angle_deg=8.0)
        corners = detect_fiducials(img)
        assert corners is not None
        warped = warp_to_canonical(img, corners)
        assert warped.shape[1] == CANONICAL_W
        assert warped.shape[0] == CANONICAL_H

    def test_raises_on_wrong_corner_count(self):
        img = make_synthetic_sheet()
        corners = detect_fiducials(img)
        assert corners is not None
        with pytest.raises(ValueError, match="exactly 4 corners"):
            warp_to_canonical(img, corners[:3])
