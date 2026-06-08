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

    def test_low_whole_image_sharpness_alone_does_not_reject(self):
        """Regression guard: locks in the 2026-06-08 sharpness-gate removal.

        A confidence-gate input that passes every other metric must accept
        even when whole-image Laplacian variance is very low. If a future
        change re-introduces a sharpness rejection (whether against the
        whole image, the bubble region, or a different metric), this test
        will FAIL — making the reintroduction visible to reviewers.
        """
        # Start with the sharp baseline that other tests use.
        gray = _sharp_gray()
        # Heavy Gaussian blur drops Laplacian variance well below any
        # plausible historical threshold. Verify it really is low.
        blurred = cv2.GaussianBlur(gray, (31, 31), 10)
        sharpness = float(cv2.Laplacian(blurred, cv2.CV_64F).var())
        assert sharpness < 50, (
            f"Test setup failure: expected blurred sharpness < 50, got {sharpness}. "
            f"Adjust the Gaussian blur kernel/sigma."
        )

        r = assess_confidence(blurred, _good_fit(), _good_fit(),
                              _even_centers(), _clear_matrix())
        assert r.ok, (
            f"Sharpness alone must not reject. "
            f"r.ok={r.ok!r} r.reason={r.reason!r} metrics={r.metrics}"
        )
        # Diagnostic preservation: sharpness must still appear in metrics
        # even though it no longer gates.
        assert "sharpness" in r.metrics, (
            f"sharpness key missing from metrics dict (diagnostic should be "
            f"preserved). Got keys: {sorted(r.metrics.keys())}"
        )
        assert r.metrics["sharpness"] < 50, (
            f"Reported sharpness should match the blurred image. "
            f"Got metrics['sharpness']={r.metrics['sharpness']}"
        )
