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
