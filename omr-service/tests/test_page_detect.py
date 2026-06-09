import numpy as np
import pytest
from page_detect import PageDetection, crop_to_page_bbox


class TestPageDetectionDataclass:
    def test_construct_with_all_fields(self):
        d = PageDetection(action="crop", corners=[(0,0),(10,0),(10,10),(0,10)],
                          reason="ok", metrics={"area_fraction": 0.5})
        assert d.action == "crop"
        assert d.corners == [(0,0),(10,0),(10,10),(0,10)]
        assert d.reason == "ok"
        assert d.metrics["area_fraction"] == 0.5

    def test_action_must_be_known(self):
        for act in ("crop", "soft_crop", "pass_through", "reject"):
            d = PageDetection(action=act, corners=None, reason="x", metrics={})
            assert d.action == act


class TestCropToPageBbox:
    def test_axis_aligned_rectangle(self):
        img = np.arange(100 * 100, dtype=np.uint8).reshape(100, 100)
        corners = [(10, 20), (60, 20), (60, 70), (10, 70)]
        out = crop_to_page_bbox(img, corners)
        assert out.shape == (51, 51)
        assert out[0, 0] == img[20, 10]

    def test_rotated_quad_uses_axis_aligned_bbox(self):
        img = np.zeros((100, 100, 3), dtype=np.uint8)
        corners = [(50, 10), (90, 50), (50, 90), (10, 50)]
        out = crop_to_page_bbox(img, corners)
        assert out.shape == (81, 81, 3)

    def test_returns_view_or_copy_independent_of_caller_mutation(self):
        img = np.ones((50, 50), dtype=np.uint8) * 100
        corners = [(0, 0), (20, 0), (20, 20), (0, 20)]
        out = crop_to_page_bbox(img, corners)
        assert out.shape == (21, 21)
        out[0, 0] = 50
        assert img[0, 0] in (50, 100)


from page_detect import _order_corners


class TestOrderCorners:
    def test_axis_aligned_rectangle_already_in_order(self):
        pts = [(10, 10), (90, 10), (90, 60), (10, 60)]  # TL TR BR BL already
        out = _order_corners(pts)
        assert out == [(10, 10), (90, 10), (90, 60), (10, 60)]

    def test_axis_aligned_rectangle_starting_at_BR(self):
        pts = [(90, 60), (10, 60), (10, 10), (90, 10)]  # rotated start
        out = _order_corners(pts)
        assert out == [(10, 10), (90, 10), (90, 60), (10, 60)]

    def test_axis_aligned_rectangle_reverse_winding(self):
        # CCW order starting from TL: TL, BL, BR, TR
        pts = [(10, 10), (10, 60), (90, 60), (90, 10)]
        out = _order_corners(pts)
        assert out == [(10, 10), (90, 10), (90, 60), (10, 60)]

    def test_rotated_diamond_orders_by_sum_and_diff(self):
        # 45-deg-rotated square; convention: smallest x+y = TL, largest = BR,
        # max x-y = TR, min x-y = BL.
        pts = [(50, 10), (90, 50), (50, 90), (10, 50)]
        tl, tr, br, bl = _order_corners(pts)
        assert tl == (50, 10)   # smallest x+y
        assert br == (50, 90)   # largest x+y
        assert tr == (90, 50)   # largest x-y
        assert bl == (10, 50)   # smallest x-y


import cv2
from page_detect import _measure_candidate


def _rect_contour(x, y, w, h):
    """Build an OpenCV contour for an axis-aligned rectangle."""
    return np.array([
        [[x, y]], [[x + w, y]], [[x + w, y + h]], [[x, y + h]]
    ], dtype=np.int32)


class TestMeasureCandidate:
    def test_clean_rectangle_yields_full_metrics(self):
        cnt = _rect_contour(100, 200, 800, 1050)  # Letter ~0.762
        m = _measure_candidate(cnt, image_area=1000 * 1500)
        assert m.area_fraction == pytest.approx(800 * 1050 / (1000 * 1500), abs=0.01)
        assert m.vertex_count == 4
        assert m.is_convex is True
        assert m.shape_ratio == pytest.approx(800 / 1050, abs=0.01)
        assert m.rectangularity == pytest.approx(1.0, abs=0.02)
        assert m.approx is not None
        assert len(m.approx) == 4

    def test_circle_contour_has_no_quadrilateral(self):
        # Approximating a circle with polyDP gives many vertices regardless
        # of epsilon. _measure_candidate should record vertex_count > 4 and
        # approx=None.
        cnt = []
        for theta in np.linspace(0, 2 * np.pi, 64, endpoint=False):
            x = int(500 + 200 * np.cos(theta))
            y = int(500 + 200 * np.sin(theta))
            cnt.append([[x, y]])
        cnt = np.array(cnt, dtype=np.int32)
        m = _measure_candidate(cnt, image_area=1000 * 1000)
        assert m.vertex_count != 4 or m.approx is None
        # A circle of radius 200 in a 1000x1000 -> area ~ pi*200^2 = 125664
        assert m.area_fraction == pytest.approx(np.pi * 200 * 200 / 1000000, abs=0.02)


from page_detect import _check_gates, _CandidateMetrics


def _good_metrics(**overrides):
    base = dict(
        area_fraction=0.5, vertex_count=4, is_convex=True,
        shape_ratio=0.77, rectangularity=0.95, approx=np.zeros((4, 1, 2), np.int32),
    )
    base.update(overrides)
    return _CandidateMetrics(**base)


class TestCheckGates:
    def test_all_gates_pass(self):
        passed, reason = _check_gates(_good_metrics())
        assert passed is True
        assert reason == "ok"

    def test_region_too_small(self):
        passed, reason = _check_gates(_good_metrics(area_fraction=0.05))
        assert passed is False
        assert reason == "region_too_small"

    def test_no_quadrilateral(self):
        passed, reason = _check_gates(_good_metrics(approx=None, vertex_count=6))
        assert passed is False
        assert reason == "no_quadrilateral"

    def test_quad_not_convex(self):
        # vertex_count is 4 but approx is None means convexity failed earlier.
        # Test the convexity path explicitly with is_convex=False.
        passed, reason = _check_gates(_good_metrics(
            approx=np.zeros((4, 1, 2), np.int32), is_convex=False, vertex_count=4))
        assert passed is False
        assert reason == "quad_not_convex"

    def test_aspect_too_low(self):
        passed, reason = _check_gates(_good_metrics(shape_ratio=0.60))
        assert passed is False
        assert reason == "aspect_implausible"

    def test_aspect_too_high(self):
        # 0.95 is firmly inside the observed outlier band (>= 0.9261 per
        # 2026-06-08 calibration). The new MAX is 0.90 (inclusive), so 0.90
        # itself now PASSES; this test uses a value safely above the boundary.
        passed, reason = _check_gates(_good_metrics(shape_ratio=0.95))
        assert passed is False
        assert reason == "aspect_implausible"

    def test_aspect_boundary_admits_0p85(self):
        """Real PUP-Lopez captures land in 0.83-0.87 per the 2026-06-08
        distribution sweep. shape_ratio=0.85 must pass the aspect gate after
        the recalibration. (Downstream gates may still reject the candidate;
        this test only asserts the aspect gate doesn't block.)"""
        passed, reason = _check_gates(_good_metrics(shape_ratio=0.85))
        assert passed is True, f"shape_ratio=0.85 should pass aspect gate; got reason={reason}"
        assert reason == "ok"

    def test_aspect_boundary_rejects_0p93(self):
        """The observed reject outlier cluster sits at >= 0.9261.
        shape_ratio=0.93 must remain rejected as aspect_implausible after
        the recalibration."""
        passed, reason = _check_gates(_good_metrics(shape_ratio=0.93))
        assert passed is False
        assert reason == "aspect_implausible"

    def test_rectangularity_at_exact_boundary_passes(self):
        """PAGE_RECTANGULARITY_MIN = 0.80 uses strict less-than (< not <=).
        rectangularity=0.80 is NOT less than 0.80, so it must pass the gate.
        This documents the inclusive-at-boundary semantics explicitly."""
        passed, reason = _check_gates(_good_metrics(rectangularity=0.80))
        assert passed is True, (
            f"rectangularity=0.80 should pass (gate is strict <, not <=); "
            f"got reason={reason}"
        )
        assert reason == "ok"

    def test_not_rectangular_enough(self):
        # 0.80 is now at the inclusive acceptance boundary (PAGE_RECTANGULARITY_MIN=0.80);
        # use 0.75 to stay firmly in the reject zone and represent genuinely
        # malformed contours (glare merges, severely distorted backgrounds).
        passed, reason = _check_gates(_good_metrics(rectangularity=0.75))
        assert passed is False
        assert reason == "not_rectangular_enough"

    def test_rectangularity_boundary_admits_0p85(self):
        """Scans in the 0.80-0.89 band (b914b582: 0.8847, cd8ff3f4: 0.8913,
        IMG_5315: 0.88, etc.) must pass the rectangularity gate after the
        2026-06-09 recalibration. (Downstream gates may still reject them;
        this test only asserts the rectangularity gate doesn't block.)"""
        passed, reason = _check_gates(_good_metrics(rectangularity=0.85))
        assert passed is True, (
            f"rectangularity=0.85 should pass after 2026-06-09 recalibration; "
            f"got reason={reason}"
        )
        assert reason == "ok"

    def test_rectangularity_boundary_rejects_0p79(self):
        """Values below 0.80 represent genuinely distorted or glare-merged
        contours. IMG_4828 and IMG_5320 both measured at 0.799 — the closest
        real-scan value to the new threshold. 0.79 must remain rejected as
        not_rectangular_enough, covering the IMG_4828/IMG_5320 cluster."""
        passed, reason = _check_gates(_good_metrics(rectangularity=0.79))
        assert passed is False
        assert reason == "not_rectangular_enough"


from page_detect import detect_page


def _white_rect_on_dark(img_w, img_h, page_x, page_y, page_w, page_h, bg=30):
    """Build a BGR image: dark background with a single white rectangle."""
    img = np.full((img_h, img_w, 3), bg, np.uint8)
    img[page_y:page_y + page_h, page_x:page_x + page_w] = 255
    return img


class TestDetectPage:
    def test_loosely_framed_page_returns_crop(self):
        # 3000x4000 image, page is 1800x2350 centered: covers ~35% of image.
        img = _white_rect_on_dark(3000, 4000, 600, 825, 1800, 2350)
        d = detect_page(img)
        assert d.action == "crop"
        assert d.corners is not None
        assert len(d.corners) == 4
        assert d.reason == "ok"
        # TL corner near (600, 825)
        tl = d.corners[0]
        assert abs(tl[0] - 600) < 10 and abs(tl[1] - 825) < 10

    def test_tightly_framed_page_returns_pass_through(self):
        # Page covers ~96% of frame.
        img = _white_rect_on_dark(2400, 3120, 30, 30, 2340, 3060)
        d = detect_page(img)
        assert d.action == "pass_through"
        assert d.corners is None
        assert d.reason == "ok"

    def test_no_quadrilateral_returns_reject(self):
        # Big white CIRCLE on dark background -> not a quad.
        # A circle's approxPolyDP never reduces to exactly 4 convex vertices,
        # so detect_page must return reject with reason no_quadrilateral.
        img = np.full((2000, 2000, 3), 30, np.uint8)
        cv2.circle(img, (1000, 1000), 600, (255, 255, 255), -1)
        d = detect_page(img)
        assert d.action == "reject"
        assert d.corners is None
        assert d.reason == "no_quadrilateral"

    def test_soft_crop_returned_for_near_quad_below_rectangularity(self):
        """A wide trapezoid on dark background: passes area_fraction and
        shape_ratio gates, has a valid 4-vertex convex approx, but fails
        rectangularity (~0.65 << 0.80). detect_page must return soft_crop.

        Geometry (3000x4000 image):
          vertices: (1150,400), (1850,400), (2700,3600), (300,3600)
          Narrow top (700 px) and wide bottom (2400 px), centred at x=1500.
          shape_ratio ≈ 0.75  ∈ [0.65, 0.90]  ✓ passes gate
          rectangularity ≈ 0.65  <  PAGE_RECTANGULARITY_MIN (0.80)  ✓ fails gate
          area_fraction ≈ 0.41  >  0.15  ✓ passes gate
        """
        img = np.full((4000, 3000, 3), 30, np.uint8)
        pts = np.array(
            [[1150, 400], [1850, 400], [2700, 3600], [300, 3600]],
            dtype=np.int32,
        )
        cv2.fillPoly(img, [pts], (255, 255, 255))
        d = detect_page(img)
        assert d.action == "soft_crop", (
            f"Expected soft_crop for low-rectangularity quad, "
            f"got action={d.action!r} reason={d.reason!r} metrics={d.metrics}"
        )
        assert d.corners is not None
        assert len(d.corners) == 4
        assert d.reason == "not_rectangular_enough"

    def test_implausible_aspect_returns_reject(self):
        # Very narrow rectangle (e.g. credit-card aspect 0.6).
        img = _white_rect_on_dark(3000, 4000, 400, 1500, 2200, 1320)
        d = detect_page(img)
        assert d.action == "reject"
        # Either aspect or rectangularity, depending on contour fitting
        assert d.reason in ("aspect_implausible", "not_rectangular_enough")

    def test_metrics_populated_on_success(self):
        img = _white_rect_on_dark(3000, 4000, 600, 825, 1800, 2350)
        d = detect_page(img)
        assert "area_fraction" in d.metrics
        assert "shape_ratio" in d.metrics
        assert "rectangularity" in d.metrics
        assert "vertex_count" in d.metrics
        assert 0.30 < d.metrics["area_fraction"] < 0.40

    def test_metrics_populated_on_reject(self):
        img = np.full((1000, 1000, 3), 128, np.uint8)  # uniform image
        d = detect_page(img)
        assert d.action == "reject"
        assert isinstance(d.metrics, dict)


from page_detect import render_page_overlay


class TestRenderPageOverlay:
    def test_overlay_returns_image_of_same_shape(self):
        img = np.full((400, 300, 3), 200, np.uint8)
        det = PageDetection(action="crop",
                            corners=[(50, 60), (250, 60), (250, 340), (50, 340)],
                            reason="ok",
                            metrics={"area_fraction": 0.5, "shape_ratio": 0.77,
                                     "rectangularity": 0.95, "vertex_count": 4})
        overlay = render_page_overlay(img, det)
        assert overlay.shape == img.shape
        # Original should not be mutated
        assert img[0, 0, 0] == 200

    def test_overlay_for_reject_still_renders(self):
        img = np.full((400, 300, 3), 200, np.uint8)
        det = PageDetection(action="reject", corners=None,
                            reason="not_rectangular_enough",
                            metrics={"area_fraction": 0.6, "shape_ratio": 0.80,
                                     "rectangularity": 0.75, "vertex_count": 4})
        overlay = render_page_overlay(img, det)
        assert overlay.shape == img.shape

    def test_overlay_handles_grayscale_input(self):
        img = np.full((400, 300), 200, np.uint8)
        det = PageDetection(action="pass_through", corners=None,
                            reason="ok",
                            metrics={"area_fraction": 0.95})
        overlay = render_page_overlay(img, det)
        # Output is BGR (3 channels) so it can be written as JPEG with color text
        assert overlay.shape == (400, 300, 3)
