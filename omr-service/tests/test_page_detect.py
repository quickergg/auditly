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
        for act in ("crop", "pass_through", "reject"):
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
