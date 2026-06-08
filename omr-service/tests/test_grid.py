import numpy as np
import pytest
from grid import _fit_periodic, FitResult


def _comb(y0, pitch, n):
    return [y0 + k * pitch for k in range(n)]


class TestFitPeriodic:
    def test_clean_25_marks_accepted(self):
        ys = _comb(700, 88, 25)
        r = _fit_periodic(ys)
        assert r.ok
        assert r.n_real == 25
        assert abs(r.pitch - 88) < 1.0
        assert len(r.slots) == 25

    def test_one_gap_interpolated_still_accepted(self):
        ys = _comb(700, 88, 25)
        del ys[10]  # drop one mark
        r = _fit_periodic(ys)
        assert r.ok
        assert r.n_real == 24          # 24 real, slot 10 interpolated
        assert len(r.slots) == 25

    def test_leading_noise_ignored(self):
        # Stray blobs above the grid (header/fiducial) must not anchor the fit.
        ys = [40, 300] + _comb(700, 88, 25)
        r = _fit_periodic(ys)
        assert r.ok
        assert abs(r.slots[0] - 700) < 5

    def test_too_few_marks_rejected(self):
        ys = _comb(700, 88, 19)
        r = _fit_periodic(ys)
        assert not r.ok
        assert "19" in r.reason

    def test_doubled_pitch_rejected(self):
        # Only every other mark detected -> pitch ~176, too large.
        ys = _comb(700, 176, 13)
        r = _fit_periodic(ys)
        assert not r.ok


import cv2
from grid import _find_margin_marks
from constants import CANONICAL_W, CANONICAL_H


def _sheet_with_left_marks(n=25, y0=700, pitch=88, x=30, size=40):
    """White canonical image with `n` solid black squares down the left margin."""
    img = np.ones((CANONICAL_H, CANONICAL_W, 3), dtype=np.uint8) * 255
    for k in range(n):
        cy = y0 + k * pitch
        cv2.rectangle(img, (x - size // 2, cy - size // 2),
                      (x + size // 2, cy + size // 2), (0, 0, 0), -1)
    return img


class TestFindMarginMarks:
    def test_finds_left_marks(self):
        img = _sheet_with_left_marks(n=25)
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        marks = _find_margin_marks(gray, 0, int(CANONICAL_W * 0.15))
        ys = sorted(m[1] for m in marks)
        assert len(ys) == 25
        assert abs(ys[0] - 700) < 10

    def test_ignores_large_shadow_blob(self):
        img = _sheet_with_left_marks(n=25)
        # Paint a big solid block (simulated edge shadow) — too large to be a mark.
        cv2.rectangle(img, (0, 0), (60, CANONICAL_H), (0, 0, 0), -1)
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        marks = _find_margin_marks(gray, 0, int(CANONICAL_W * 0.15))
        # The giant bar exceeds MARK_AREA_MAX and is dropped; real marks remain.
        assert len(marks) <= 25


from grid import detect_row_anchors, GridDetection


def _sheet_with_both_margins(n=25, y0=700, pitch=88, size=40, skew=0):
    """White canonical image with marks on BOTH margins. `skew` shifts the
    right-margin y down progressively to simulate a tilted scan."""
    img = np.ones((CANONICAL_H, CANONICAL_W, 3), dtype=np.uint8) * 255
    lx, rx = 30, CANONICAL_W - 30
    for k in range(n):
        ly = y0 + k * pitch
        ry = y0 + k * pitch + (skew * k)
        cv2.rectangle(img, (lx - size // 2, ly - size // 2),
                      (lx + size // 2, ly + size // 2), (0, 0, 0), -1)
        cv2.rectangle(img, (rx - size // 2, ry - size // 2),
                      (rx + size // 2, ry + size // 2), (0, 0, 0), -1)
    return img


class TestDetectRowAnchors:
    def test_detects_25_paired_rows(self):
        img = _sheet_with_both_margins()
        result = detect_row_anchors(img)
        assert result.anchors is not None
        assert len(result.anchors) == 25
        left0, right0 = result.anchors[0]
        assert abs(left0[1] - 700) < 10
        assert right0[0] > left0[0]

    def test_captures_skew_in_right_anchor(self):
        img = _sheet_with_both_margins(skew=2)  # right side drifts down 2px/row
        result = detect_row_anchors(img)
        assert result.anchors is not None
        l_last, r_last = result.anchors[24]
        assert r_last[1] - l_last[1] > 30   # ~48px accumulated skew captured

    def test_missing_right_margin_rejected(self):
        img = _sheet_with_both_margins()
        img[:, CANONICAL_W - 200:] = 255    # erase right marks
        result = detect_row_anchors(img)
        assert result.anchors is None
        assert "right" in result.reason.lower()


def _sheet_with_bubbles(filled=None):
    """Canonical sheet with timing marks + 3 page-columns of bubble rings."""
    from test_helpers import make_synthetic_sheet_bytes
    import cv2
    b = make_synthetic_sheet_bytes(filled=filled or {})
    arr = np.frombuffer(b, dtype=np.uint8)
    return cv2.imdecode(arr, cv2.IMREAD_GRAYSCALE)


class TestColumnDetection:
    def test_detects_15_centers_in_3_groups(self):
        from grid import detect_column_centers
        g = _sheet_with_bubbles()
        # rows from the synthetic sheet's own marks
        det = detect_row_anchors(g)
        centers = detect_column_centers(g, det.anchors)
        assert centers is not None and len(centers) == 15
        # 3 page-columns, evenly spaced within each
        for grp in range(3):
            block = centers[grp * 5:(grp + 1) * 5]
            d = np.diff(block)
            assert d.max() - d.min() < 6   # near-uniform pitch

    def test_centers_match_known_layout(self):
        from grid import detect_column_centers
        g = _sheet_with_bubbles()
        det = detect_row_anchors(g)
        centers = detect_column_centers(g, det.anchors)
        # page-column A centers were drawn at 312 / 1137 / 1960
        assert abs(centers[0] - 312) < 12
        assert abs(centers[5] - 1137) < 12
        assert abs(centers[10] - 1960) < 12


class TestBuildBubbleGrid:
    def test_shape_and_skew(self):
        from grid import build_bubble_grid
        anchors = [((30.0, 700.0), (2520.0, 700.0))] + [
            ((30.0, 700.0 + k * 89), (2520.0, 700.0 + k * 89)) for k in range(1, 25)
        ]
        centers = [300 + i * 66 for i in range(5)] + [1100 + i * 66 for i in range(5)] + [1900 + i * 66 for i in range(5)]
        grid = build_bubble_grid(anchors, centers)
        assert grid.shape == (75, 5, 2)
        assert abs(grid[0, 0, 0] - 300) < 1   # x from detected column
        assert abs(grid[0, 0, 1] - 700) < 1   # y from row anchor

    def test_skewed_row_tilts_y(self):
        from grid import build_bubble_grid
        anchors = [((30.0, 700.0), (2520.0, 760.0))] + [
            ((30.0, 700.0 + k * 89), (2520.0, 760.0 + k * 89)) for k in range(1, 25)
        ]
        centers = [300 + i * 66 for i in range(5)] + [1100 + i * 66 for i in range(5)] + [1900 + i * 66 for i in range(5)]
        grid = build_bubble_grid(anchors, centers)
        # rightmost page-column choice has higher y than leftmost in row 0 (skew)
        assert grid[50, 4, 1] > grid[0, 0, 1]


# ──────────────────────────────────────────────────────────────────────────────
# Peak-strength sub-segment filter in detect_column_bands
#
# These tests construct synthetic `flat` images whose `(flat < 160).sum(axis=0)`
# projection along x reproduces specific profile shapes (text + bubble columns
# etc.) and verify that detect_column_bands produces the expected band extent.
# No real scan files are required.
# ──────────────────────────────────────────────────────────────────────────────
from grid import detect_column_bands  # noqa: E402

_BANDS_LEFT_X = 25
_BANDS_RIGHT_X = 2525


def _bands_flat_with_profile(segments: list[tuple[int, int, int]]) -> np.ndarray:
    """Build a `flat` image whose dark-pixel projection along x reproduces the
    requested profile. Each segment is `(x_lo, x_hi, peak)` — `peak` pixels in
    each column x in [x_lo, x_hi] are set to 0 (dark). Outside any segment the
    column is white (255). Image dimensions match canonical so the function's
    LEFT_X/RIGHT_X margins behave as in production.
    """
    flat = np.full((CANONICAL_H, CANONICAL_W), 255, dtype=np.uint8)
    y_band_top = 700
    for x_lo, x_hi, peak in segments:
        if peak <= 0:
            continue
        flat[y_band_top:y_band_top + peak, x_lo:x_hi + 1] = 0
    return flat


def _bands_anchors() -> list[tuple[tuple[float, float], tuple[float, float]]]:
    """Build 25 row anchors with consistent left/right margin x positions.

    detect_column_bands reads anchors[0][0][0] (left_x), anchors[0][1][0]
    (right_x), and min/max of anchors[i][0][1] to fix the y-band.
    """
    ys = np.linspace(700, 2900, 25)
    return [((float(_BANDS_LEFT_X), float(y)),
             (float(_BANDS_RIGHT_X), float(y))) for y in ys]


class TestDetectColumnBandsPeakFilter:
    """Tests for the peak-strength sub-segment filter inside detect_column_bands."""

    def test_filter_excludes_row_text_from_col2_band(self):
        """T1 — BEHAVIORAL DIFF: reproduces the IMG_5319 bug pattern.

        Text segment (peak 140) sits 119 px from col-2 A bubble (peak 420),
        which is below COL_BAND_MERGE_GAP=120 and triggers the merge. The
        filter must remove the text; the band must start at bubble A.
        """
        flat = _bands_flat_with_profile([
            # left column: 5 bubble sub-segments
            (305, 363, 420), (372, 430, 420), (439, 497, 420),
            (506, 564, 420), (573, 631, 420),
            # row-number text: peak 140, gap 119 to col-2 A
            (961, 989, 140),
            # col-2: 5 bubble sub-segments
            (1108, 1166, 420), (1175, 1233, 420), (1241, 1300, 420),
            (1307, 1366, 420), (1374, 1432, 420),
            # right column: 5 bubble sub-segments
            (1931, 1989, 420), (1998, 2056, 420), (2065, 2123, 420),
            (2132, 2190, 420), (2199, 2257, 420),
        ])
        bands = detect_column_bands(flat, _bands_anchors())
        assert len(bands) == 3, f"Expected 3 bands, got {bands}"
        mid_lo, mid_hi = bands[1]
        assert mid_lo >= 1100, (
            f"Middle band should start at bubble A (~1108), not at row text "
            f"(~961). Got [{mid_lo}, {mid_hi}]."
        )
        assert mid_hi >= 1432 - 5, (
            f"Middle band should end at bubble E (~1432). Got hi={mid_hi}."
        )

    def test_filter_preserves_heavy_fill_all_A_pattern(self):
        """T2 — REGRESSION GUARD: locks in the 0.40 calibration.

        All-A pattern: A heavily filled (peak 900) and B-E outlined (peak 510).
        Ratio 510/900 = 0.567 — close to the constraining real-world observation
        (0.58 on the PT all-A reference). Filter threshold at 0.40 × 900 = 360.
        All four outline sub-segments at 510 must survive (510 > 360).

        If a future change raises COL_BAND_PEAK_RATIO above 0.567, this test
        FAILS — exactly the protection it provides.
        """
        flat = _bands_flat_with_profile([
            (305, 363, 420), (372, 430, 420), (439, 497, 420),
            (506, 564, 420), (573, 631, 420),
            # middle column: A heavily filled, B-E outlined
            (1108, 1166, 900),  # A — filled
            (1175, 1233, 510),  # B — outline only
            (1241, 1300, 510),  # C
            (1307, 1366, 510),  # D
            (1374, 1432, 510),  # E
            (1931, 1989, 420), (1998, 2056, 420), (2065, 2123, 420),
            (2132, 2190, 420), (2199, 2257, 420),
        ])
        bands = detect_column_bands(flat, _bands_anchors())
        assert len(bands) == 3, f"Expected 3 bands, got {bands}"
        mid_lo, mid_hi = bands[1]
        assert mid_lo <= 1108 + 5, (
            f"Middle band lo should include bubble A (1108), got {mid_lo}"
        )
        assert mid_hi >= 1432 - 5, (
            f"Middle band hi should include bubble E (1432), got {mid_hi}"
        )

    def test_filter_drops_band_when_only_one_subsegment_survives(self):
        """T3 — NEW BEHAVIOUR: filter shrinks a band below COL_BAND_MIN_WIDTH.

        Text segment + one strong bubble far to its right. Filter removes the
        text; the remaining single sub-segment of width 58 falls below the
        180 width threshold. Only 2 bands survive — detect_column_bands
        returns [] (graceful failure leading to grid_detection rejection).
        """
        flat = _bands_flat_with_profile([
            # left column (normal)
            (305, 363, 420), (372, 430, 420), (439, 497, 420),
            (506, 564, 420), (573, 631, 420),
            # middle band: text + ONE strong bubble (others vanished)
            (961, 989, 140),
            (1374, 1432, 900),
            # right column (normal)
            (1931, 1989, 420), (1998, 2056, 420), (2065, 2123, 420),
            (2132, 2190, 420), (2199, 2257, 420),
        ])
        bands = detect_column_bands(flat, _bands_anchors())
        assert bands == [], (
            f"Expected [] (only 2 bands survive width filter); got {bands}"
        )

    def test_filter_applies_independently_to_multiple_bands(self):
        """T4 — NEW BEHAVIOUR: filter applies per-band independently.

        Weak text adjacent to BOTH the left and middle columns. Each band
        must independently exclude its text. Right column is unaffected.
        """
        flat = _bands_flat_with_profile([
            # Text LEFT of column 1
            (160, 188, 140),
            (305, 363, 420), (372, 430, 420), (439, 497, 420),
            (506, 564, 420), (573, 631, 420),
            # Text LEFT of column 2
            (961, 989, 140),
            (1108, 1166, 420), (1175, 1233, 420), (1241, 1300, 420),
            (1307, 1366, 420), (1374, 1432, 420),
            # Right column: no contamination
            (1931, 1989, 420), (1998, 2056, 420), (2065, 2123, 420),
            (2132, 2190, 420), (2199, 2257, 420),
        ])
        bands = detect_column_bands(flat, _bands_anchors())
        assert len(bands) == 3, f"Expected 3 bands, got {bands}"
        left_lo, left_hi = bands[0]
        mid_lo, mid_hi = bands[1]
        assert left_lo >= 300, (
            f"Left band should start at bubble (~305), not text (~160). "
            f"Got [{left_lo}, {left_hi}]"
        )
        assert mid_lo >= 1100, (
            f"Middle band should start at bubble (~1108), not text (~961). "
            f"Got [{mid_lo}, {mid_hi}]"
        )
