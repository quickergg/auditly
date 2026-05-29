"""
Confidence gate for the OMR pipeline.

After the grid is detected and bubbles sampled, decide whether the scan is
good enough to grade. Poor captures (curvature, skew, blur) are REJECTED with a
clear reason rather than producing wrong grades. Metrics are geometric +
content-based so a misplaced grid on a curved sheet is caught even when it
samples confident-but-wrong fills.
"""
from dataclasses import dataclass, field

import cv2
import numpy as np

from constants import (
    FILL_THRESHOLD, REL_FILL_FLOOR,
    CONF_MARK_PITCH_DIFF_MAX, CONF_COL_SPACING_DIFF_MAX,
    CONF_COL_PITCH_MIN, CONF_COL_PITCH_MAX,
    CONF_MIN_CLASSIFIABLE, CONF_SHARPNESS_MIN,
    MARK_MIN_REAL, MARK_FIT_TOLERANCE,
)

REJECT_MESSAGE = (
    "Scan quality is too poor for reliable grading. "
    "Please place the answer sheet on a flat surface and retake the photo."
)


@dataclass
class ConfidenceResult:
    ok: bool
    reason: str
    metrics: dict = field(default_factory=dict)


def _rel_diff(a: float, b: float) -> float:
    hi = max(abs(a), abs(b), 1e-6)
    return abs(a - b) / hi


def _classifiable_fraction(matrix: np.ndarray) -> float:
    """Fraction of questions that are confidently a single mark OR clearly blank."""
    good = 0
    for row in matrix:
        order = np.sort(row)[::-1]
        top, second = float(order[0]), float(order[1])
        clear_mark = top > FILL_THRESHOLD and top >= 1.5 * max(second, 1e-6)
        clear_blank = top < REL_FILL_FLOOR
        if clear_mark or clear_blank:
            good += 1
    return good / len(matrix)


def assess_confidence(
    gray: np.ndarray,
    left_fit,
    right_fit,
    column_centers: list[float] | None,
    matrix: np.ndarray | None,
) -> ConfidenceResult:
    """Return ConfidenceResult(ok, reason, metrics). ok=False ⇒ reject the sheet.

    `gray` is the raw warped grayscale (for the sharpness check). `left_fit` /
    `right_fit` are the per-margin comb fits. `column_centers` is the 15 detected
    x-centers (or None if column detection failed). `matrix` is the (75,5) fill
    matrix (or None if not sampled).
    """
    m: dict = {}

    # 1 & 2 — timing marks present and well-aligned
    m["marks_left"] = left_fit.n_real
    m["marks_right"] = right_fit.n_real
    if left_fit.n_real < MARK_MIN_REAL or right_fit.n_real < MARK_MIN_REAL:
        return ConfidenceResult(False, REJECT_MESSAGE, m)
    m["resid_left"] = round(left_fit.max_residual, 1)
    m["resid_right"] = round(right_fit.max_residual, 1)
    if left_fit.max_residual > MARK_FIT_TOLERANCE or right_fit.max_residual > MARK_FIT_TOLERANCE:
        return ConfidenceResult(False, REJECT_MESSAGE, m)

    # 3 — left vs right mark pitch agreement (skew / curvature)
    pitch_diff = _rel_diff(left_fit.pitch, right_fit.pitch)
    m["pitch_diff"] = round(pitch_diff, 4)
    if pitch_diff > CONF_MARK_PITCH_DIFF_MAX:
        return ConfidenceResult(False, REJECT_MESSAGE, m)

    # 4 — column bands found
    if column_centers is None or len(column_centers) != 15:
        m["columns"] = 0 if column_centers is None else len(column_centers)
        return ConfidenceResult(False, REJECT_MESSAGE, m)

    # 5 — page-column center spacing uniformity (curvature / misplacement)
    pc = [float(np.mean(column_centers[i * 5:(i + 1) * 5])) for i in range(3)]
    gap1, gap2 = pc[1] - pc[0], pc[2] - pc[1]
    spacing_diff = _rel_diff(gap1, gap2)
    m["col_spacing_diff"] = round(spacing_diff, 4)
    if spacing_diff > CONF_COL_SPACING_DIFF_MAX:
        return ConfidenceResult(False, REJECT_MESSAGE, m)

    # 6 — intra-band choice pitch within range
    pitches = [(column_centers[i * 5 + 4] - column_centers[i * 5]) / 4.0 for i in range(3)]
    m["col_pitch"] = [round(p, 1) for p in pitches]
    if any(p < CONF_COL_PITCH_MIN or p > CONF_COL_PITCH_MAX for p in pitches):
        return ConfidenceResult(False, REJECT_MESSAGE, m)

    # 7 — fill separation: enough questions confidently classifiable
    if matrix is not None:
        frac = _classifiable_fraction(matrix)
        m["classifiable"] = round(frac, 3)
        if frac < CONF_MIN_CLASSIFIABLE:
            return ConfidenceResult(False, REJECT_MESSAGE, m)

    # 8 — sharpness (blur guard)
    sharpness = float(cv2.Laplacian(gray, cv2.CV_64F).var())
    m["sharpness"] = round(sharpness, 1)
    if sharpness < CONF_SHARPNESS_MIN:
        return ConfidenceResult(False, REJECT_MESSAGE, m)

    return ConfidenceResult(True, "ok", m)
