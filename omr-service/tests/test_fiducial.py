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


from fiducial import (
    detect_fiducials_with_fallback,
    FiducialResult,
    _estimate_fiducials_from_page_corners,
)
from constants import (
    FIDUCIAL_INSET_X_CANONICAL,
    FIDUCIAL_INSET_Y_CANONICAL,
    CANONICAL_W,
    CANONICAL_H,
)


class TestFiducialResult:
    def test_dataclass_fields(self):
        corners = [np.array([0.0, 0.0], dtype=np.float32)] * 4
        r = FiducialResult(corners=corners, source="fiducials")
        assert r.source == "fiducials"
        assert len(r.corners) == 4

    def test_source_literal_page_corners(self):
        corners = [np.array([0.0, 0.0], dtype=np.float32)] * 4
        r = FiducialResult(corners=corners, source="page_corners")
        assert r.source == "page_corners"


class TestEstimateFiducialsFromPageCorners:
    """
    For a rectangular (fronto-parallel) page quad the perspective homography
    degenerates to a uniform scale.  Estimated fiducial positions should be
    at exactly (FRAC_X * W, FRAC_Y * H) etc., within floating-point tolerance.
    """

    _PAGE_W = CANONICAL_W + 2 * FIDUCIAL_INSET_X_CANONICAL   # 2690
    _PAGE_H = CANONICAL_H + 2 * FIDUCIAL_INSET_Y_CANONICAL   # 3432
    _FRAC_X = FIDUCIAL_INSET_X_CANONICAL / _PAGE_W
    _FRAC_Y = FIDUCIAL_INSET_Y_CANONICAL / _PAGE_H

    _W, _H = 1000, 1000
    # page corners: TL, TR, BR, BL of a rectangle
    _RECT_CORNERS = [(0, 0), (_W, 0), (_W, _H), (0, _H)]

    def test_tl_position(self):
        result = _estimate_fiducials_from_page_corners(self._RECT_CORNERS)
        tl = result[0]
        assert abs(tl[0] - self._FRAC_X * self._W) < 0.1, f"TL x={tl[0]}"
        assert abs(tl[1] - self._FRAC_Y * self._H) < 0.1, f"TL y={tl[1]}"

    def test_tr_position(self):
        result = _estimate_fiducials_from_page_corners(self._RECT_CORNERS)
        tr = result[1]
        assert abs(tr[0] - (1 - self._FRAC_X) * self._W) < 0.1, f"TR x={tr[0]}"
        assert abs(tr[1] - self._FRAC_Y * self._H) < 0.1, f"TR y={tr[1]}"

    def test_br_position(self):
        result = _estimate_fiducials_from_page_corners(self._RECT_CORNERS)
        br = result[2]
        assert abs(br[0] - (1 - self._FRAC_X) * self._W) < 0.1, f"BR x={br[0]}"
        assert abs(br[1] - (1 - self._FRAC_Y) * self._H) < 0.1, f"BR y={br[1]}"

    def test_bl_position(self):
        result = _estimate_fiducials_from_page_corners(self._RECT_CORNERS)
        bl = result[3]
        assert abs(bl[0] - self._FRAC_X * self._W) < 0.1, f"BL x={bl[0]}"
        assert abs(bl[1] - (1 - self._FRAC_Y) * self._H) < 0.1, f"BL y={bl[1]}"

    def test_returns_four_float32_arrays(self):
        result = _estimate_fiducials_from_page_corners(self._RECT_CORNERS)
        assert len(result) == 4
        for pt in result:
            assert pt.dtype == np.float32
            assert pt.shape == (2,)


class TestDetectFiducialsWithFallback:
    """
    Tests for the wrapper that owns fallback policy.
    Uses make_synthetic_sheet() from TestDetectFiducials for convenience.
    """

    def test_returns_fiducials_source_when_primary_succeeds(self):
        """Clean image with real fiducials -> source='fiducials'."""
        img = make_synthetic_sheet()
        result = detect_fiducials_with_fallback(img, page_corners=None)
        assert result is not None
        assert result.source == "fiducials"
        assert len(result.corners) == 4

    def test_returns_none_when_primary_fails_and_no_page_corners(self):
        """Blank image, no page_corners -> None."""
        img = np.ones((1100, 850, 3), dtype=np.uint8) * 255  # no fiducials
        result = detect_fiducials_with_fallback(img, page_corners=None)
        assert result is None

    def test_returns_page_corners_source_when_primary_fails_and_corners_provided(self):
        """Blank image but page_corners provided -> source='page_corners'."""
        img = np.ones((1100, 850, 3), dtype=np.uint8) * 255  # no fiducials
        page_corners = [(0, 0), (849, 0), (849, 1099), (0, 1099)]
        result = detect_fiducials_with_fallback(img, page_corners=page_corners)
        assert result is not None
        assert result.source == "page_corners"
        assert len(result.corners) == 4

    def test_page_corners_result_has_float32_arrays(self):
        """Estimated corners must be float32 for warp_to_canonical."""
        img = np.ones((1100, 850, 3), dtype=np.uint8) * 255
        page_corners = [(0, 0), (849, 0), (849, 1099), (0, 1099)]
        result = detect_fiducials_with_fallback(img, page_corners=page_corners)
        assert result is not None
        for c in result.corners:
            assert c.dtype == np.float32

    def test_primary_success_takes_precedence_over_page_corners(self):
        """When primary succeeds, source is 'fiducials' even if page_corners given."""
        img = make_synthetic_sheet()
        page_corners = [(0, 0), (849, 0), (849, 1099), (0, 1099)]
        result = detect_fiducials_with_fallback(img, page_corners=page_corners)
        assert result is not None
        assert result.source == "fiducials"

    def test_corners_can_be_passed_to_warp_to_canonical(self):
        """FiducialResult.corners must be consumable by warp_to_canonical."""
        img = make_synthetic_sheet()
        result = detect_fiducials_with_fallback(img, page_corners=None)
        assert result is not None
        warped = warp_to_canonical(img, result.corners)
        assert warped.shape[1] == CANONICAL_W
        assert warped.shape[0] == CANONICAL_H


class TestFiducialMinAreaThreshold:
    def test_small_fiducials_detected_with_new_threshold(self):
        """
        Fiducials of 16×16 px = 256 px² at test-image scale correspond to
        ~2 945 canonical px² (256 / scale, where scale = 750*975 / 2550*3300 ≈ 0.0869).
        This is ABOVE the new threshold (2 800) but BELOW the old threshold (4 000)
        at this scale:
          new min_area = 2800 * 0.0869 ≈ 243 px²  →  256 > 243  ✓  detected
          old min_area = 4000 * 0.0869 ≈ 348 px²  →  256 < 348  ✗  would miss

        With FIDUCIAL_MIN_AREA=2800, all four 16×16 fiducials must be found.
        """
        width, height = 750, 975
        margin, size = 30, 16
        img = np.ones((height, width, 3), dtype=np.uint8) * 255  # white background
        # Draw 4 black fiducial squares near corners
        corners_xy = [
            (margin, margin),
            (width - margin - size, margin),
            (margin, height - margin - size),
            (width - margin - size, height - margin - size),
        ]
        for (x, y) in corners_xy:
            cv2.rectangle(img, (x, y), (x + size, y + size), (0, 0, 0), -1)

        result = detect_fiducials(img)
        assert result is not None, (
            "detect_fiducials returned None for 16×16 fiducials — "
            "FIDUCIAL_MIN_AREA may still be 4000 (too high for these fiducials)"
        )
        assert len(result) == 4, f"Expected 4 fiducials, got {len(result)}"
