import numpy as np
import cv2
import pytest

from confidence import assess_confidence
from grid import FitResult
from constants import CANONICAL_W, CANONICAL_H


def _good_fit(pitch=89.0):
    return FitResult(True, slots=[722 + k * pitch for k in range(25)],
                     n_real=25, pitch=pitch, max_residual=4.0, reason="ok")


def _sharp_gray():
    # A textured image so the Laplacian-variance sharpness check passes.
    g = np.full((CANONICAL_H, CANONICAL_W), 255, np.uint8)
    for x in range(200, 2400, 80):
        cv2.line(g, (x, 600), (x, 2900), 0, 3)
    return g


def _even_centers():
    return ([312 + i * 66 for i in range(5)]
            + [1137 + i * 66 for i in range(5)]
            + [1960 + i * 66 for i in range(5)])


def _clear_matrix():
    m = np.full((75, 5), 0.02, dtype=np.float32)
    m[:, 0] = 0.8   # every question clearly marks choice A
    return m


class TestAssessConfidence:
    def test_accepts_clean_scan(self):
        r = assess_confidence(_sharp_gray(), _good_fit(), _good_fit(),
                              _even_centers(), _clear_matrix())
        assert r.ok, r.metrics

    def test_rejects_pitch_mismatch(self):
        # Left pitch 89 vs right 78 -> ~12% diff > 6%
        r = assess_confidence(_sharp_gray(), _good_fit(89.0), _good_fit(78.0),
                              _even_centers(), _clear_matrix())
        assert not r.ok
        assert "poor" in r.reason.lower()

    def test_rejects_nonuniform_column_spacing(self):
        # Page-column centers 312 / 1137 / 1700 -> gaps 825 vs 563 (~32%)
        centers = ([312 + i * 66 for i in range(5)]
                   + [1137 + i * 66 for i in range(5)]
                   + [1700 + i * 66 for i in range(5)])
        r = assess_confidence(_sharp_gray(), _good_fit(), _good_fit(),
                              centers, _clear_matrix())
        assert not r.ok

    def test_rejects_missing_columns(self):
        r = assess_confidence(_sharp_gray(), _good_fit(), _good_fit(),
                              None, _clear_matrix())
        assert not r.ok

    def test_rejects_too_few_marks(self):
        bad = FitResult(True, slots=[0] * 25, n_real=18, pitch=89.0,
                        max_residual=4.0, reason="ok")
        r = assess_confidence(_sharp_gray(), bad, _good_fit(),
                              _even_centers(), _clear_matrix())
        assert not r.ok

    def test_rejects_ambiguous_fills(self):
        # All bubbles mid-range -> nothing clearly mark-or-blank
        m = np.full((75, 5), 0.22, dtype=np.float32)
        r = assess_confidence(_sharp_gray(), _good_fit(), _good_fit(),
                              _even_centers(), m)
        assert not r.ok
