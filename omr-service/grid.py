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
    BUBBLE_RING_RADIUS, COL_BAND_MERGE_GAP, COL_BAND_MIN_WIDTH, COL_DARK_FRAC,
    COL_BAND_PEAK_RATIO,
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


def _edge_column_marks(
    marks: list[tuple[int, int]], side: str, tol: int = 45
) -> list[tuple[int, int]]:
    """Keep only the vertical line of marks nearest the page edge.

    A margin band wide enough to catch skewed timing marks also catches the
    adjacent bubble column (filled bubbles look mark-shaped). Both form tight
    x-clusters; the timing marks are the cluster closest to the edge. Cluster
    candidates by x and pick the edge-most cluster that has enough members.
    """
    if not marks:
        return []
    by_x = sorted(marks, key=lambda m: m[0])
    clusters: list[list[tuple[int, int]]] = [[by_x[0]]]
    for m in by_x[1:]:
        if m[0] - clusters[-1][-1][0] <= tol:
            clusters[-1].append(m)
        else:
            clusters.append([m])
    populated = [c for c in clusters if len(c) >= 15]
    pool = populated if populated else clusters
    return pool[0] if side == "left" else pool[-1]


@dataclass
class GridDetection:
    anchors: list[tuple[Point, Point]] | None  # 25 (left_pt, right_pt) pairs, or None
    reason: str
    left_fit: "FitResult | None" = None        # per-margin comb fits (for confidence)
    right_fit: "FitResult | None" = None


def detect_row_anchors(warped: np.ndarray) -> GridDetection:
    """Locate 25 per-row (left_mark, right_mark) anchors on the warped image.

    Returns GridDetection(anchors=None, reason=...) when either margin cannot be
    fit to a confident 25-mark comb.
    """
    gray = cv2.cvtColor(warped, cv2.COLOR_BGR2GRAY) if warped.ndim == 3 else warped
    w = gray.shape[1]
    band = int(w * MARK_MARGIN_FRAC)

    left_marks = _edge_column_marks(_find_margin_marks(gray, 0, band), "left")
    right_marks = _edge_column_marks(_find_margin_marks(gray, w - band, w), "right")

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
    return GridDetection(anchors, "ok", left_fit=left_fit, right_fit=right_fit)


def detect_column_bands(flat: np.ndarray, anchors: list[tuple[Point, Point]]) -> list[tuple[int, int]]:
    """Find the 3 page-column x-extents [(x_lo, x_hi), ...] on the normalized image.

    Projects dark pixels over the timing-mark row band onto x, merges activity
    across small internal dips (a filled column makes a tall narrow spike that
    would otherwise fragment its page-column), and keeps bands wide enough to be
    a real 5-choice column. Returns [] if the result is not exactly 3 bands.
    """
    ys = [a[0][1] for a in anchors]
    y0, y1 = int(min(ys)) - 30, int(max(ys)) + 30
    left_x = int(anchors[0][0][0])
    right_x = int(anchors[0][1][0])

    profile = (flat[y0:y1, :] < 160).sum(axis=0).astype(float)
    profile = np.convolve(profile, np.ones(9) / 9, mode="same")
    profile[: left_x + 10] = 0
    profile[right_x - 10 :] = 0
    if profile.max() <= 0:
        return []

    active = profile > profile.max() * COL_DARK_FRAC
    segments: list[list[int]] = []
    start = None
    for x in range(len(active)):
        if active[x] and start is None:
            start = x
        elif not active[x] and start is not None:
            segments.append([start, x - 1])
            start = None
    if start is not None:
        segments.append([start, len(active) - 1])
    if not segments:
        return []

    # Copy segments[0] into a new list so the subsequent
    # `merged[-1][1] = b` mutation does not alias into the `segments` list.
    # Latent bug: original code shared the reference, so the merge step
    # silently mutated segments[0]'s `hi` boundary. Harmless to existing
    # callers (nothing else reads `segments` after the merge), but it would
    # corrupt any post-merge consumer that expects original sub-segment
    # extents.
    merged = [list(segments[0])]
    for a, b in segments[1:]:
        if a - merged[-1][1] < COL_BAND_MERGE_GAP:
            merged[-1][1] = b
        else:
            merged.append([a, b])

    # ── Peak-strength sub-segment filter ───────────────────────────────────
    # Each sub-segment was created where profile crossed the activity threshold
    # (strictly positive). Therefore peaks[i] > 0 for every i, and the strongest
    # sub-segment always satisfies (strongest >= strongest * COL_BAND_PEAK_RATIO),
    # so `strong` is never empty. The merge step extends `hi` only — sub-segments
    # are never split — so every segment is fully contained in exactly one merged
    # band, validating the `a >= band_lo and b <= band_hi` predicate.
    #
    # Limitation: reconstruction `[strong[0][0], strong[-1][1]]` assumes filtered
    # sub-segments are at band edges. On the PUP-Lopez BSA template, row-text
    # annotations only appear at column edges, never between bubble sub-segments
    # of the same column. If applied to a template with mid-column annotations,
    # the reconstruction would erroneously include the gap region.
    refined: list[list[int]] = []
    for band_lo, band_hi in merged:
        subs = [(a, b) for (a, b) in segments if a >= band_lo and b <= band_hi]
        if len(subs) <= 1:
            refined.append([band_lo, band_hi])
            continue
        peaks = [float(profile[a:b+1].max()) for a, b in subs]
        strongest = max(peaks)
        strong = [sub for sub, p in zip(subs, peaks)
                  if p >= strongest * COL_BAND_PEAK_RATIO]
        refined.append([strong[0][0], strong[-1][1]])
    merged = refined

    bands = [(a, b) for a, b in merged if b - a > COL_BAND_MIN_WIDTH]
    return bands if len(bands) == 3 else []


def detect_column_centers(flat: np.ndarray, anchors: list[tuple[Point, Point]]) -> list[float] | None:
    """Return 15 column x-centers (3 page-columns × 5 choices) or None.

    Within each detected band [x_lo, x_hi], the dark extent runs from choice A's
    left ring-edge to choice E's right ring-edge, so A_center = x_lo + ring_r,
    E_center = x_hi - ring_r, with the 5 choices evenly spaced between.
    """
    bands = detect_column_bands(flat, anchors)
    if len(bands) != 3:
        return None
    r = BUBBLE_RING_RADIUS
    centers: list[float] = []
    for x_lo, x_hi in bands:
        a = x_lo + r
        e = x_hi - r
        pitch = (e - a) / 4.0
        centers.extend(a + i * pitch for i in range(5))
    return centers


def build_bubble_grid(
    anchors: list[tuple[Point, Point]], column_centers: list[float]
) -> np.ndarray:
    """Interpolate 75×5 bubble centers from row anchors + per-scan column centers.

    x comes from the detected column center; y is interpolated along the row's
    left→right line at that x, so per-row skew is preserved. grid[q_idx, choice]
    = (x, y), q_idx = page_col*25 + row, column index = page_col*5 + choice.
    """
    grid = np.zeros((75, 5, 2), dtype=np.float32)
    for row, (left_pt, right_pt) in enumerate(anchors):
        lx, ly = left_pt
        rx, ry = right_pt
        span = (rx - lx) or 1.0
        for page_col in range(3):
            q_idx = page_col * 25 + row
            for choice in range(5):
                cx = column_centers[page_col * 5 + choice]
                frac = (cx - lx) / span
                grid[q_idx, choice, 0] = cx
                grid[q_idx, choice, 1] = ly + frac * (ry - ly)
    return grid
