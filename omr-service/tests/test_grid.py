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
