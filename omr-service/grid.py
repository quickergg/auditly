"""
Per-scan bubble-grid detection anchored to the sheet's timing marks.

Replaces fixed canonical coordinates. See
docs/superpowers/specs/2026-05-29-omr-timing-mark-grid-detection-design.md
"""
from dataclasses import dataclass, field

import cv2
import numpy as np

from constants import (
    CANONICAL_W, CANONICAL_H, EXPECTED_ROWS,
    MARK_PITCH_MIN, MARK_PITCH_MAX, MARK_FIT_TOLERANCE, MARK_MIN_REAL,
    MARK_MARGIN_FRAC, MARK_AREA_MIN, MARK_AREA_MAX,
    COLUMN_FRACTIONS,
)


@dataclass
class FitResult:
    ok: bool
    slots: list[float] = field(default_factory=list)  # EXPECTED_ROWS fitted y-positions
    n_real: int = 0                                    # slots matched to a real candidate
    pitch: float = 0.0
    max_residual: float = 0.0
    reason: str = ""


def _fit_periodic(
    y_centers: list[float],
    expected_n: int = EXPECTED_ROWS,
    pitch_lo: float = MARK_PITCH_MIN,
    pitch_hi: float = MARK_PITCH_MAX,
    tol: float = MARK_FIT_TOLERANCE,
    min_real: int = MARK_MIN_REAL,
) -> FitResult:
    """Fit a regular comb of `expected_n` marks to candidate y-centers.

    Robust to leading/trailing noise: tries each candidate as the comb anchor
    and keeps the phase with the most inliers. Returns ok=False with a reason
    when the grid cannot be located confidently.
    """
    ys = sorted(float(y) for y in y_centers)
    if len(ys) < min_real:
        return FitResult(False, reason=f"only {len(ys)} marks found, need >= {min_real}")

    diffs = [b - a for a, b in zip(ys, ys[1:])]
    plausible = [d for d in diffs if pitch_lo <= d <= pitch_hi]
    if not plausible:
        return FitResult(False, reason="no consistent mark spacing")
    pitch = float(np.median(plausible))

    # Phase search: try each candidate as slot-0, count inliers.
    best_anchor, best_inliers = ys[0], -1
    for anchor in ys:
        slots = [anchor + k * pitch for k in range(expected_n)]
        inliers = sum(
            1 for s in slots if any(abs(y - s) <= tol for y in ys)
        )
        if inliers > best_inliers:
            best_inliers, best_anchor = inliers, anchor

    slots = [best_anchor + k * pitch for k in range(expected_n)]

    # Match each slot to the nearest unused candidate within tolerance.
    used = [False] * len(ys)
    n_real, residuals = 0, []
    for s in slots:
        best_i, best_d = -1, tol + 1
        for i, y in enumerate(ys):
            if used[i]:
                continue
            d = abs(y - s)
            if d < best_d:
                best_d, best_i = d, i
        if best_i >= 0:
            used[best_i] = True
            n_real += 1
            residuals.append(best_d)

    max_res = max(residuals) if residuals else 999.0
    if n_real < min_real:
        return FitResult(False, n_real=n_real, pitch=pitch, max_residual=max_res,
                         reason=f"only {n_real}/{expected_n} marks aligned to grid")
    return FitResult(True, slots=slots, n_real=n_real, pitch=pitch,
                     max_residual=max_res, reason="ok")


def _find_margin_marks(gray: np.ndarray, x_start: int, x_end: int) -> list[tuple[int, int]]:
    """Return (x_center, y_center) of timing-mark-shaped blobs in a vertical band.

    Filters by area and solidity so the page-edge shadow (large, irregular)
    and stray text are rejected.
    """
    band = gray[:, x_start:x_end]
    _, binary = cv2.threshold(band, 100, 255, cv2.THRESH_BINARY_INV)
    contours, _ = cv2.findContours(binary, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    marks: list[tuple[int, int]] = []
    for c in contours:
        x, y, w, h = cv2.boundingRect(c)
        area = w * h
        if not (MARK_AREA_MIN <= area <= MARK_AREA_MAX):
            continue
        aspect = w / h if h else 0
        if not (0.3 <= aspect <= 3.5):
            continue
        fill = cv2.contourArea(c) / area if area else 0
        if fill < 0.6:
            continue
        marks.append((x_start + x + w // 2, y + h // 2))
    return marks


Point = tuple[float, float]


@dataclass
class GridDetection:
    anchors: list[tuple[Point, Point]] | None  # 25 (left_pt, right_pt) pairs, or None
    reason: str


def detect_row_anchors(warped: np.ndarray) -> GridDetection:
    """Locate 25 per-row (left_mark, right_mark) anchors on the warped image.

    Returns GridDetection(anchors=None, reason=...) when either margin cannot be
    fit to a confident 25-mark comb.
    """
    gray = cv2.cvtColor(warped, cv2.COLOR_BGR2GRAY) if warped.ndim == 3 else warped
    w = gray.shape[1]
    band = int(w * MARK_MARGIN_FRAC)

    left_marks = _find_margin_marks(gray, 0, band)
    right_marks = _find_margin_marks(gray, w - band, w)

    left_fit = _fit_periodic([m[1] for m in left_marks])
    if not left_fit.ok:
        return GridDetection(None, f"left timing marks: {left_fit.reason}")
    right_fit = _fit_periodic([m[1] for m in right_marks])
    if not right_fit.ok:
        return GridDetection(None, f"right timing marks: {right_fit.reason}")

    # Representative x per margin (median of detected mark x's).
    left_x = float(np.median([m[0] for m in left_marks])) if left_marks else 0.0
    right_x = float(np.median([m[0] for m in right_marks])) if right_marks else float(w)

    anchors: list[tuple[Point, Point]] = []
    for ly, ry in zip(left_fit.slots, right_fit.slots):
        anchors.append(((left_x, ly), (right_x, ry)))
    return GridDetection(anchors, "ok")
