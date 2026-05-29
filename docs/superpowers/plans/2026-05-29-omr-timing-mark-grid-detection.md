# OMR Timing-Mark-Anchored Grid Detection Implementation Plan

> **REVISION 2026-05-29 — superseded column half.** Validation against real
> scans showed bubble-to-mark fractions are NOT scan-invariant under paper
> curvature. The approach pivoted to a **Normalize → OMR → Confidence-gate →
> Accept/Reject** pipeline (read flat scans, reject curved ones). See
> `docs/superpowers/specs/2026-05-29-omr-normalize-confidence-pipeline-design.md`.
>
> **Status of tasks below:**
> - Tasks 1–3 (timing-mark ROWS): DONE and retained — rows were never the problem.
> - Task 4 (COLUMN_FRACTIONS) and Task 5 (fraction-based build_bubble_grid): REPLACED.
> - Tasks 6–11 (sample/synthetic/processor/diag/UI/acceptance): retained, with
>   processor integration expanded (normalize + columns + confidence gate).
>
> **REVISED remaining task list (replaces Tasks 4–5, augments 8 & 11):**
> - **R1 — Normalization:** `normalize.py::flat_field(warped)` (divide by Gaussian
>   blur). Unit test: a shadow-gradient image flattens to near-uniform.
> - **R2 — Column detection:** `grid.py::detect_column_centers(flat, anchors)`
>   (3-band split by wide gaps + merge small dips; A=x_lo+r, E=x_hi-r; 5 even).
>   `grid.py::build_bubble_grid(anchors, column_centers)` (x from columns, y
>   interpolated along each row). Unit tests on synthetic bands.
> - **R3 — Confidence gate:** `confidence.py::assess_confidence(...) ->
>   ConfidenceResult(ok, reason, metrics)` implementing the 8 metrics in the spec.
>   Threshold constants in `constants.py`. Unit tests per metric.
> - **R4 — Processor integration:** warp → flat_field → rows → columns → grid →
>   sample → assess_confidence → (reject `failed_stage="confidence_gate"` | extract).
> - **R5 — diag + constants cleanup** (Task 9), **UI mapping** for
>   `confidence_gate` (Task 10), **acceptance** (Task 11): all-A ACCEPT ≥70/75,
>   all-B REJECT.
>
> **Empirically validated already (controller prototype):** flat-field + rows +
> band columns read all-A 70/75; confidence metrics give all-A pitch-diff 0.0% /
> spacing-diff 0.2% (accept) vs all-B 8.0% / 11.5% (reject).

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace fragile fixed bubble coordinates with a per-scan grid anchored to the sheet's left/right timing marks, so the OMR reader survives uncontrolled phone-photo skew/curvature and cleanly rejects sheets it can't read.

**Architecture:** A new `grid.py` module detects 25 left + 25 right timing marks on the warped image via periodicity fitting, pairs them into per-row `(left_pt, right_pt)` anchors, and interpolates 15 bubble centers along each row using dimensionless template fractions. `processor.py` gains a grid-detection stage that rejects (ERROR) on low confidence; `sample_all_bubbles` samples at the per-scan positions.

**Tech Stack:** Python 3.12, OpenCV (`cv2`), NumPy, pytest. Reference spec: `docs/superpowers/specs/2026-05-29-omr-timing-mark-grid-detection-design.md`.

**Working directory for all commands:** `K:\Capstone-Project\auditly-project\omr-service` unless stated otherwise.

---

## File Structure

- **Create `omr-service/grid.py`** — timing-mark detection + grid building. Public: `detect_row_anchors(warped) -> GridDetection`, `build_bubble_grid(anchors) -> np.ndarray`. Private: `_fit_periodic`, `_find_margin_marks`.
- **Create `omr-service/tests/test_grid.py`** — unit tests for the fitter, mark finder, anchors, grid building.
- **Modify `omr-service/constants.py`** — add `COLUMN_FRACTIONS`, `EXPECTED_ROWS`, mark-detection params; remove `GRID_TOP`/`ROW_PITCH`/`COLUMN_CHOICE_X`.
- **Modify `omr-service/bubbles.py`** — `sample_all_bubbles(img, grid)` consumes a `(75,5,2)` positions array.
- **Modify `omr-service/processor.py`** — new grid stage + reject path; drop obsolete imports/warning.
- **Modify `omr-service/measure.py`** — add fraction-calibration output.
- **Modify `omr-service/diag.py`** — overlay/matrix use the detected grid.
- **Modify `omr-service/tests/test_bubbles.py`** — new `sample_all_bubbles` signature.
- **Modify `omr-service/test_helpers.py`** — `make_synthetic_sheet_bytes` must emit timing marks so the synthetic sheet passes grid detection (otherwise every `test_processor.py` test breaks).
- **Modify `src/app/(faculty)/faculty/exams/[examId]/roster/OmrUploadModal.tsx`** — `humanizeError` mapping for `grid_detection_failed`.

**Pipeline entry point:** `process_image(image_bytes, sheet_id="") -> SheetResult` in `processor.py:138`. Existing processor tests build a synthetic sheet via `make_synthetic_sheet_bytes()` and run it end-to-end, so that helper and the grid stage must stay in sync.

**Index convention (used throughout):** question `q_idx = page_col*25 + row` (0-based), `page_col ∈ {0,1,2}`, `row ∈ 0..24`, `choice ∈ 0..4`. `COLUMN_FRACTIONS` is a flat 15-element list; the fraction for `(page_col, choice)` is `COLUMN_FRACTIONS[page_col*5 + choice]`.

---

## Task 1: Periodicity fitter (`_fit_periodic`)

Pure function — the robustness core. No image input, fully unit-testable.

**Files:**
- Create: `omr-service/grid.py`
- Test: `omr-service/tests/test_grid.py`

- [ ] **Step 1: Write failing tests**

Create `omr-service/tests/test_grid.py`:

```python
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `python -m pytest tests/test_grid.py -q`
Expected: FAIL with `ImportError: cannot import name '_fit_periodic' from 'grid'` (module doesn't exist yet).

- [ ] **Step 3: Implement `grid.py` with the fitter**

Create `omr-service/grid.py`:

```python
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
```

Append the timing-mark detection params to `omr-service/constants.py` (place after `BINARIZE_THRESHOLD`):

```python
# ── Timing-mark grid detection ───────────────────────────────────────
EXPECTED_ROWS = 25          # bubble rows per page-column = timing marks per margin
MARK_PITCH_MIN = 70.0       # px, plausible inter-mark spacing on a full warp
MARK_PITCH_MAX = 110.0
MARK_FIT_TOLERANCE = 18.0   # px, max offset of a real mark from its grid slot
MARK_MIN_REAL = 23          # require >= 23/25 real marks per margin to accept
MARK_MARGIN_FRAC = 0.15     # search the outer 15% of width on each side
MARK_AREA_MIN = 200         # px^2, smallest accepted timing-mark blob (canonical)
MARK_AREA_MAX = 6000        # px^2, largest
```

> NOTE: `COLUMN_FRACTIONS` is added in Task 4; `_fit_periodic` does not use it, but `grid.py`'s import block lists it. To keep this task self-contained and importable, temporarily add a placeholder to `constants.py` now and replace it with measured values in Task 4:
> ```python
> COLUMN_FRACTIONS = [0.0] * 15  # PLACEHOLDER — calibrated in Task 4
> ```

- [ ] **Step 4: Run tests to verify they pass**

Run: `python -m pytest tests/test_grid.py -q`
Expected: PASS (5 passed).

- [ ] **Step 5: Commit**

```bash
git add omr-service/grid.py omr-service/tests/test_grid.py omr-service/constants.py
git commit -m "feat(omr): periodicity fitter for timing-mark detection"
```

---

## Task 2: Margin mark finder (`_find_margin_marks`)

Detects candidate timing-mark blobs in a margin region of the binarized warp.

**Files:**
- Modify: `omr-service/grid.py`
- Test: `omr-service/tests/test_grid.py`

- [ ] **Step 1: Write failing test**

Append to `omr-service/tests/test_grid.py`:

```python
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python -m pytest tests/test_grid.py::TestFindMarginMarks -q`
Expected: FAIL with `ImportError: cannot import name '_find_margin_marks'`.

- [ ] **Step 3: Implement `_find_margin_marks`**

Add to `omr-service/grid.py`:

```python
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `python -m pytest tests/test_grid.py::TestFindMarginMarks -q`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add omr-service/grid.py omr-service/tests/test_grid.py
git commit -m "feat(omr): margin timing-mark blob finder"
```

---

## Task 3: Row-anchor detection (`detect_row_anchors`)

Orchestrates left+right detection, fitting, gating, and pairing.

**Files:**
- Modify: `omr-service/grid.py`
- Test: `omr-service/tests/test_grid.py`

- [ ] **Step 1: Write failing tests**

Append to `omr-service/tests/test_grid.py`:

```python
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `python -m pytest tests/test_grid.py::TestDetectRowAnchors -q`
Expected: FAIL with `ImportError: cannot import name 'detect_row_anchors'`.

- [ ] **Step 3: Implement `detect_row_anchors` + `GridDetection`**

Add to `omr-service/grid.py`:

```python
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
```

> NOTE on the synthetic-test x-medians: in `_sheet_with_both_margins` the right marks sit at `x = CANONICAL_W - 30`, inside the right band, so `right_x ≈ 2520`. Real scans use the same logic; the adaptive band (outer 15%) is wide enough to contain marks that landed ~200px in from the edge (observed on the tilted all-B scan).

- [ ] **Step 4: Run tests to verify they pass**

Run: `python -m pytest tests/test_grid.py::TestDetectRowAnchors -q`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add omr-service/grid.py omr-service/tests/test_grid.py
git commit -m "feat(omr): detect per-row timing-mark anchors"
```

---

## Task 4: Calibrate `COLUMN_FRACTIONS`

Measure the 15 dimensionless column fractions once, from a clean reference scan, and bake them into `constants.py`. This is a dev-time measurement, not runtime.

**Files:**
- Modify: `omr-service/measure.py`
- Modify: `omr-service/constants.py`
- Test: `omr-service/tests/test_grid.py`

- [ ] **Step 1: Add a fraction-calibration routine to `measure.py`**

Append to `omr-service/measure.py`:

```python
def calibrate_fractions(path="diag_warped.jpg"):
    """Print the 15 COLUMN_FRACTIONS measured from a clean warped reference.

    fraction[c] = (bubble_x[c] - left_mark_x) / (right_mark_x - left_mark_x)
    averaged across rows. Run on the flattest available reference scan.
    """
    import numpy as np
    from grid import detect_row_anchors
    img = cv2.imread(path)
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)

    det = detect_row_anchors(img)
    if det.anchors is None:
        print("anchor detection failed:", det.reason)
        return
    left_x = det.anchors[0][0][0]
    right_x = det.anchors[0][1][0]
    span = right_x - left_x

    col_centers, _, _ = measure_columns(gray)
    if len(col_centers) != 15:
        print(f"need 15 bubble columns, got {len(col_centers)} — adjust scan/params")
        print(col_centers)
        return
    fractions = [round((x - left_x) / span, 4) for x in sorted(col_centers)]
    print("COLUMN_FRACTIONS =", fractions)
    # Regularity sanity check: even spacing within each group of 5.
    for g in range(3):
        grp = fractions[g*5:(g+1)*5]
        d = np.diff(grp)
        print(f"  group {g+1}: {grp}  spacing min/max={d.min():.4f}/{d.max():.4f}")
```

And add a CLI hook at the bottom of `measure.py` (replace the existing `__main__` block):

```python
if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "fractions":
        calibrate_fractions(sys.argv[2] if len(sys.argv) > 2 else "diag_warped.jpg")
    else:
        main(sys.argv[1] if len(sys.argv) > 1 else "diag_warped.jpg")
```

- [ ] **Step 2: Run calibration on the flattest reference scan**

```bash
# Generate a warp from the all-A reference (flattest), then measure fractions.
python diag.py "<path-to-all-A-scan>"     # writes diag_warped.jpg
python measure.py fractions
```
Expected: a printed `COLUMN_FRACTIONS = [...]` with 15 values, and three groups whose intra-group spacing min/max are nearly equal (regular). Approximate expected shape: group 1 ≈ 0.11–0.21, group 2 ≈ 0.44–0.55, group 3 ≈ 0.76–0.87. If the sanity spacing is irregular or column count ≠ 15, try the other reference scan or re-tune `measure_columns` Hough params before proceeding.

- [ ] **Step 3: Write the measured values into `constants.py`**

Replace the Task-1 placeholder in `omr-service/constants.py`:

```python
# 15 dimensionless bubble x-positions as fractions of the left→right timing-mark
# span. MEASURED via `python measure.py fractions` on a clean reference warp.
# Order: page-col 1 (A–E), page-col 2 (A–E), page-col 3 (A–E).
# Replace the list below with the values printed by the calibration step.
COLUMN_FRACTIONS = [
    # <-- paste the 15 measured floats here, e.g.:
    # 0.119, 0.148, 0.176, 0.205, 0.234,
    # 0.447, 0.476, 0.505, 0.533, 0.562,
    # 0.766, 0.795, 0.823, 0.852, 0.881,
]
```

- [ ] **Step 4: Add a regularity self-test**

Append to `omr-service/tests/test_grid.py`:

```python
from constants import COLUMN_FRACTIONS


class TestColumnFractions:
    def test_has_15_increasing_fractions(self):
        assert len(COLUMN_FRACTIONS) == 15
        assert COLUMN_FRACTIONS == sorted(COLUMN_FRACTIONS)
        assert all(0.0 < f < 1.0 for f in COLUMN_FRACTIONS)

    def test_even_spacing_within_each_page_column(self):
        for g in range(3):
            grp = COLUMN_FRACTIONS[g*5:(g+1)*5]
            d = np.diff(grp)
            assert d.max() - d.min() < 0.02   # roughly even within a page-column
```

- [ ] **Step 5: Run tests, then commit**

Run: `python -m pytest tests/test_grid.py -q`
Expected: PASS (all grid tests including the two new fraction tests).

```bash
git add omr-service/measure.py omr-service/constants.py omr-service/tests/test_grid.py
git commit -m "feat(omr): calibrate COLUMN_FRACTIONS from reference warp"
```

---

## Task 5: Grid building (`build_bubble_grid`)

Pure geometry: anchors + fractions → `(75,5,2)` positions.

**Files:**
- Modify: `omr-service/grid.py`
- Test: `omr-service/tests/test_grid.py`

- [ ] **Step 1: Write failing tests**

Append to `omr-service/tests/test_grid.py`:

```python
from grid import build_bubble_grid


def _flat_anchors(y0=700, pitch=88, left_x=30, right_x=2520):
    return [((float(left_x), float(y0 + k*pitch)),
             (float(right_x), float(y0 + k*pitch))) for k in range(25)]


class TestBuildBubbleGrid:
    def test_shape_is_75x5x2(self):
        grid = build_bubble_grid(_flat_anchors())
        assert grid.shape == (75, 5, 2)

    def test_positions_match_fraction_interpolation(self):
        anchors = _flat_anchors(left_x=30, right_x=2530)  # span = 2500
        grid = build_bubble_grid(anchors)
        # Q1 (page_col 0, row 0), choice 0 -> fraction COLUMN_FRACTIONS[0]
        from constants import COLUMN_FRACTIONS
        expected_x = 30 + COLUMN_FRACTIONS[0] * 2500
        assert abs(grid[0, 0, 0] - expected_x) < 1.0
        assert abs(grid[0, 0, 1] - 700) < 1.0     # row 0 y

    def test_skewed_row_tilts(self):
        anchors = [((30.0, 700.0), (2520.0, 760.0))]  # right 60px lower
        anchors += _flat_anchors()[1:]
        grid = build_bubble_grid(anchors)
        # Within row 0, the rightmost choice of page-col 3 has higher y than col-1 choice A
        assert grid[50, 4, 1] > grid[0, 0, 1]
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `python -m pytest tests/test_grid.py::TestBuildBubbleGrid -q`
Expected: FAIL with `ImportError: cannot import name 'build_bubble_grid'`.

- [ ] **Step 3: Implement `build_bubble_grid`**

Add to `omr-service/grid.py`:

```python
def build_bubble_grid(anchors: list[tuple[Point, Point]]) -> np.ndarray:
    """Interpolate 75x5 bubble centers from per-row anchors + COLUMN_FRACTIONS.

    grid[q_idx, choice] = (x, y), where q_idx = page_col*25 + row and the
    bubble lies at fraction COLUMN_FRACTIONS[page_col*5 + choice] along the
    segment from the row's left mark to its right mark.
    """
    grid = np.zeros((75, 5, 2), dtype=np.float32)
    for row, (left_pt, right_pt) in enumerate(anchors):
        lx, ly = left_pt
        rx, ry = right_pt
        for page_col in range(3):
            q_idx = page_col * 25 + row
            for choice in range(5):
                f = COLUMN_FRACTIONS[page_col * 5 + choice]
                grid[q_idx, choice, 0] = lx + f * (rx - lx)
                grid[q_idx, choice, 1] = ly + f * (ry - ly)
    return grid
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `python -m pytest tests/test_grid.py::TestBuildBubbleGrid -q`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add omr-service/grid.py omr-service/tests/test_grid.py
git commit -m "feat(omr): build per-scan bubble grid from anchors + fractions"
```

---

## Task 6: `sample_all_bubbles(img, grid)` signature change

**Files:**
- Modify: `omr-service/bubbles.py:58-78`
- Modify: `omr-service/tests/test_bubbles.py`

- [ ] **Step 1: Update the tests to the new signature**

Replace the body of `omr-service/tests/test_bubbles.py` with:

```python
import numpy as np
import cv2
import pytest
from bubbles import compute_fill_ratio, sample_all_bubbles
from constants import CANONICAL_W, CANONICAL_H, BUBBLE_SAMPLE_RADIUS, FILL_THRESHOLD


@pytest.fixture(scope="module")
def blank_canonical() -> np.ndarray:
    return np.ones((CANONICAL_H, CANONICAL_W, 3), dtype=np.uint8) * 255


def simple_grid() -> np.ndarray:
    """A deterministic 75x5x2 grid spread across the canonical image for tests."""
    grid = np.zeros((75, 5, 2), dtype=np.float32)
    for page_col in range(3):
        base_x = 300 + page_col * 800
        for row in range(25):
            q = page_col * 25 + row
            cy = 600 + row * 100
            for choice in range(5):
                grid[q, choice] = (base_x + choice * 70, cy)
    return grid


def fill_at(img, grid, q_idx, choice):
    img = img.copy()
    cx, cy = int(grid[q_idx, choice, 0]), int(grid[q_idx, choice, 1])
    cv2.circle(img, (cx, cy), BUBBLE_SAMPLE_RADIUS + 4, (0, 0, 0), -1)
    return img


class TestComputeFillRatio:
    def test_blank_cell_is_near_zero(self, blank_canonical):
        ratio = compute_fill_ratio(blank_canonical, 300, 600, BUBBLE_SAMPLE_RADIUS)
        assert ratio < 0.10

    def test_filled_cell_exceeds_threshold(self, blank_canonical):
        img = blank_canonical.copy()
        cv2.circle(img, (300, 600), BUBBLE_SAMPLE_RADIUS + 4, (0, 0, 0), -1)
        ratio = compute_fill_ratio(img, 300, 600, BUBBLE_SAMPLE_RADIUS)
        assert ratio > FILL_THRESHOLD


class TestSampleAllBubbles:
    def test_blank_sheet_returns_zero_matrix(self, blank_canonical):
        grid = simple_grid()
        matrix = sample_all_bubbles(blank_canonical, grid)
        assert matrix.shape == (75, 5)
        assert np.all(matrix < FILL_THRESHOLD)

    def test_filled_bubble_shows_in_matrix(self, blank_canonical):
        grid = simple_grid()
        img = fill_at(blank_canonical, grid, q_idx=0, choice=2)  # Q1 choice C
        matrix = sample_all_bubbles(img, grid)
        assert matrix[0, 2] > FILL_THRESHOLD
        assert matrix[0, 0] < FILL_THRESHOLD

    def test_last_question_bubble(self, blank_canonical):
        grid = simple_grid()
        img = fill_at(blank_canonical, grid, q_idx=74, choice=4)  # Q75 choice E
        matrix = sample_all_bubbles(img, grid)
        assert matrix[74, 4] > FILL_THRESHOLD
        assert matrix[74, 0] < FILL_THRESHOLD
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `python -m pytest tests/test_bubbles.py -q`
Expected: FAIL — `sample_all_bubbles()` takes 1 positional arg but 2 were given.

- [ ] **Step 3: Update `sample_all_bubbles`**

Replace `sample_all_bubbles` in `omr-service/bubbles.py` (lines 58–78) with:

```python
def sample_all_bubbles(img: np.ndarray, grid: np.ndarray) -> np.ndarray:
    """
    Sample all 75 bubble cells at the per-scan positions in `grid`.

    Args:
        img:  warped canonical image (BGR or gray).
        grid: (75, 5, 2) float array of (x, y) bubble centers from
              grid.build_bubble_grid().

    Returns a (75, 5) NumPy array of fill ratios.
    """
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY) if img.ndim == 3 else img
    matrix = np.zeros((75, 5), dtype=np.float32)
    for q_idx in range(75):
        for choice_idx in range(5):
            cx = int(round(grid[q_idx, choice_idx, 0]))
            cy = int(round(grid[q_idx, choice_idx, 1]))
            matrix[q_idx, choice_idx] = compute_fill_ratio(
                gray, cx, cy, BUBBLE_SAMPLE_RADIUS
            )
    return matrix
```

Update the imports at the top of `omr-service/bubbles.py` — remove `GRID_TOP, ROW_PITCH, COLUMN_CHOICE_X`:

```python
from constants import CANONICAL_H, CANONICAL_W, BUBBLE_SAMPLE_RADIUS
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `python -m pytest tests/test_bubbles.py -q`
Expected: PASS.

> EXPECTED transient breakage: this signature change breaks `processor.py`'s
> existing 1-arg `sample_all_bubbles(warped)` call site, so `tests/test_processor.py`
> is red until Task 8 wires the new stage. Run only `tests/test_bubbles.py` here;
> the full suite returns green at Task 8 Step 5. This is normal for an incremental
> refactor — do not "fix" processor.py early in an ad-hoc way; Task 8 handles it.

- [ ] **Step 5: Commit**

```bash
git add omr-service/bubbles.py omr-service/tests/test_bubbles.py
git commit -m "refactor(omr): sample_all_bubbles takes per-scan grid positions"
```

---

## Task 7: Give the synthetic test sheet timing marks

The existing `test_processor.py` runs `process_image` end-to-end on
`make_synthetic_sheet_bytes()`. Once Task 8 adds the grid stage, that sheet
must contain detectable timing marks or every processor test fails with an
empty answers dict. Build the synthetic sheet at canonical size so the warp is
near-identity and marks land where the detector expects.

**Files:**
- Modify: `omr-service/test_helpers.py`

- [ ] **Step 1: Rewrite `make_synthetic_sheet_bytes` to emit fiducials + timing marks**

Replace the body of `omr-service/test_helpers.py` with:

```python
"""
Shared test helpers for omr-service tests.
"""
import numpy as np
import cv2

from constants import CANONICAL_W, CANONICAL_H, EXPECTED_ROWS, COLUMN_FRACTIONS


def make_synthetic_sheet_bytes(*, filled: dict[int, int] | None = None) -> bytes:
    """
    Build a synthetic canonical-size answer sheet: 4 corner fiducials plus
    25 left + 25 right timing marks, so it passes fiducial detection, warp,
    AND timing-mark grid detection.

    `filled` optionally maps a 0-based question index to a 0-based choice to
    paint that bubble solid (positions derived like the runtime grid:
    COLUMN_FRACTIONS along each row's mark span). Default: all blank.

    Returns raw JPEG bytes for process_image() / the /process endpoint.
    """
    img = np.ones((CANONICAL_H, CANONICAL_W, 3), dtype=np.uint8) * 255

    # Corner fiducials: ~90px solid squares (area ~8100, within fiducial range).
    fid = 90
    for (x, y) in [
        (10, 10),
        (CANONICAL_W - 10 - fid, 10),
        (10, CANONICAL_H - 10 - fid),
        (CANONICAL_W - 10 - fid, CANONICAL_H - 10 - fid),
    ]:
        cv2.rectangle(img, (x, y), (x + fid, y + fid), (0, 0, 0), -1)

    # Timing marks: 40px squares (area 1600 < FIDUCIAL_MIN_AREA, > MARK_AREA_MIN),
    # 25 rows from y=722 at pitch 89, left x=70 and right x=2480 (inside 15% bands).
    msz, y0, pitch = 40, 722, 89
    left_x, right_x = 70, 2480
    for k in range(EXPECTED_ROWS):
        cy = y0 + k * pitch
        for mx in (left_x, right_x):
            cv2.rectangle(img, (mx - msz // 2, cy - msz // 2),
                          (mx + msz // 2, cy + msz // 2), (0, 0, 0), -1)

    # Optional filled bubbles, positioned like the runtime grid.
    if filled:
        span = right_x - left_x
        for q_idx, choice in filled.items():
            row = q_idx % 25
            page_col = q_idx // 25
            cy = y0 + row * pitch
            f = COLUMN_FRACTIONS[page_col * 5 + choice]
            cx = int(left_x + f * span)
            cv2.circle(img, (cx, cy), 22, (0, 0, 0), -1)

    _, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 95])
    return buf.tobytes()
```

- [ ] **Step 2: Smoke-check the helper imports and runs**

Run: `python -c "from test_helpers import make_synthetic_sheet_bytes; print('bytes:', len(make_synthetic_sheet_bytes()))"`
Expected: prints a byte count, no import error.

> The full `test_processor.py` suite goes green only after Task 8 wires the grid stage. Until then it still exercises the old pipeline and passes. Task 7 and Task 8 are committed separately but belong together.

- [ ] **Step 3: Commit**

```bash
git add omr-service/test_helpers.py
git commit -m "test(omr): synthetic sheet emits timing marks for grid detection"
```

---

## Task 8: Wire grid detection into `processor.py`

**Files:**
- Modify: `omr-service/processor.py:16-29` (imports), `:216-235` (bubble stage)
- Modify: `omr-service/constants.py` (remove now-dead `GRID_TOP`/`ROW_PITCH`/`COLUMN_CHOICE_X`)
- Test: `omr-service/tests/test_processor.py` (add reject test)

- [ ] **Step 1: Write a failing reject test**

Append to `omr-service/tests/test_processor.py` (it already imports `process_image, SheetResult` and `make_synthetic_sheet_bytes`):

```python
import cv2
import numpy as np
from test_helpers import make_synthetic_sheet_bytes


def test_grid_detection_failure_returns_error():
    """A sheet whose right timing marks are erased is rejected with a reason."""
    img_bytes = make_synthetic_sheet_bytes()
    arr = np.frombuffer(img_bytes, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    img[:, img.shape[1] - 300:] = 255          # erase right margin marks
    _, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 95])

    result = process_image(buf.tobytes())
    assert result.failed_stage == "grid_detection"
    assert result.processing_error.startswith("grid_detection_failed")
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python -m pytest tests/test_processor.py::test_grid_detection_failure_returns_error -q`
Expected: FAIL — the old pipeline has no grid stage, so `failed_stage` is `None`.

- [ ] **Step 3: Edit `processor.py`**

Update imports (lines 16–29). Replace the bubble/constants imports:

```python
from fiducial import detect_fiducials, warp_to_canonical
from grid import detect_row_anchors, build_bubble_grid
from bubbles import sample_all_bubbles
from answers import extract_answers, BubbleIssue
from ocr import extract_student_number, extract_name
from constants import (
    CONFIDENCE_ERROR_THRESHOLD,
    CANONICAL_W, CANONICAL_H,
    BINARIZE_THRESHOLD,
    BUBBLE_SAMPLE_RADIUS, FILL_THRESHOLD, CHOICES,
    MIN_IMAGE_DIM, MAX_IMAGE_DIM,
    EXPECTED_ASPECT, MAX_ASPECT_DEVIATION,
    MIN_DPI, MAX_DPI,
)
```

Insert a new stage between Stage 4 (warp) and Stage 5 (OCR), right after `_save_artifact("04_warped", warped, tag)`:

```python
        # ── Stage 4.5: Timing-mark grid detection ────────────────────────
        det = detect_row_anchors(warped)
        if det.anchors is None:
            logger.error("[%s] grid detection FAILED — %s", tag, det.reason)
            return SheetResult(
                processing_error=f"grid_detection_failed: {det.reason}",
                failed_stage="grid_detection",
            )
        grid = build_bubble_grid(det.anchors)
        logger.info("[%s] grid OK — 25 row anchors, 75x5 positions", tag)
```

Replace the Stage 6 bubble block (lines ~216–235) with:

```python
        # ── Stage 6: Bubble sampling ─────────────────────────────────────
        matrix = sample_all_bubbles(warped, grid)
        max_fill = float(matrix.max())
        above_thresh = int(np.sum(matrix > FILL_THRESHOLD))
        logger.info(
            "[%s] bubbles — max_fill=%.3f  above_thresh(%.2f)=%d",
            tag, max_fill, FILL_THRESHOLD, above_thresh,
        )

        if DEBUG_OMR:
            overlay = _draw_bubble_overlay(warped, matrix, grid)
            _save_artifact("05_bubble_overlay", overlay, tag)
```

> The obsolete "no bubbles detected above threshold / run calibrate.py" warning and the `above_10` line are removed (grid is per-scan now).

- [ ] **Step 4: Update `_draw_bubble_overlay` to take the grid**

Find `_draw_bubble_overlay` in `processor.py` and change its signature to `(warped, matrix, grid)`, drawing circles at `grid[q,choice]` instead of computing positions from `GRID_TOP/ROW_PITCH/COLUMN_CHOICE_X`:

```python
def _draw_bubble_overlay(warped: np.ndarray, matrix: np.ndarray, grid: np.ndarray) -> np.ndarray:
    overlay = warped.copy()
    for q_idx in range(75):
        for choice in range(5):
            cx = int(round(grid[q_idx, choice, 0]))
            cy = int(round(grid[q_idx, choice, 1]))
            filled = matrix[q_idx, choice] > FILL_THRESHOLD
            color = (0, 200, 0) if filled else (0, 0, 255)
            cv2.circle(overlay, (cx, cy), BUBBLE_SAMPLE_RADIUS, color, 2)
    return overlay
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `python -m pytest tests/test_processor.py tests/test_grid.py tests/test_bubbles.py -q`
Expected: PASS. (`diag.py` still imports the old constants at this point — that's fine; it's updated in Task 9, and the dead constants are deleted there.)

- [ ] **Step 6: Commit**

```bash
git add omr-service/processor.py omr-service/tests/test_processor.py
git commit -m "feat(omr): grid-detection stage with reject-on-failure"
```

---

## Task 9: Update `diag.py` to use the detected grid

**Files:**
- Modify: `omr-service/diag.py`

- [ ] **Step 1: Replace the fixed-coordinate sampling/overlay in `diag.py`**

In `omr-service/diag.py`, replace the `sample_all_bubbles(warped)` call and the overlay loop. Update imports to drop `GRID_TOP, ROW_PITCH, COLUMN_CHOICE_X` and add the grid module. The matrix section becomes:

```python
from grid import detect_row_anchors, build_bubble_grid

# ... after warped is created and saved ...
det = detect_row_anchors(warped)
if det.anchors is None:
    print(f"GRID DETECTION FAILED: {det.reason}")
    return
grid = build_bubble_grid(det.anchors)
matrix = sample_all_bubbles(warped, grid)
```

And the overlay loop becomes:

```python
    overlay = warped.copy()
    font = cv2.FONT_HERSHEY_SIMPLEX
    for q_idx in range(75):
        for choice_idx in range(5):
            cx = int(round(grid[q_idx, choice_idx, 0]))
            cy = int(round(grid[q_idx, choice_idx, 1]))
            fill = matrix[q_idx, choice_idx]
            color = (0, 200, 0) if fill > FILL_THRESHOLD else (0, 0, 255)
            cv2.circle(overlay, (cx, cy), BUBBLE_SAMPLE_RADIUS, color, 2)
            cv2.putText(overlay, CHOICES[choice_idx], (cx - 7, cy + 5),
                        font, 0.35, color, 1, cv2.LINE_AA)
    cv2.imwrite("diag_overlay.jpg", overlay)
```

Remove the now-unused coarse vertical/horizontal dark-profile sections that referenced `GRID_TOP`/`ROW_PITCH` (or update them to use `det.anchors` y-range). Keep the per-question fill-matrix print and `diag_fills.txt` output unchanged.

- [ ] **Step 2: Delete the now-dead fixed-coordinate constants**

`diag.py` was the last consumer of `GRID_TOP`/`ROW_PITCH`/`COLUMN_CHOICE_X`. Confirm zero remaining references, then delete their definitions from `omr-service/constants.py`:

Run: `grep -rn "GRID_TOP\|ROW_PITCH\|COLUMN_CHOICE_X" omr-service --include=*.py`
Expected: matches ONLY inside `constants.py` (the definitions). If any other file matches, fix that file first.

Delete the `GRID_TOP`, `ROW_PITCH`, and `COLUMN_CHOICE_X` definition blocks and their comments from `constants.py`. Keep `BUBBLE_SAMPLE_RADIUS`, `FILL_THRESHOLD`, `CHOICES`, the timing-mark params, and `COLUMN_FRACTIONS`.

- [ ] **Step 3: Verify diag runs on a reference scan + suite still green**

```bash
python diag.py "<path-to-all-B-scan>"
python -m pytest tests/ -q
```
Expected: diag prints the fill matrix and "overlay saved" with no `ImportError`/`NameError`; full suite passes. (Correctness of the *values* is asserted in Task 11.)

- [ ] **Step 4: Commit**

```bash
git add omr-service/diag.py omr-service/constants.py
git commit -m "refactor(omr): diag.py uses per-scan grid; drop fixed coords"
```

---

## Task 10: UI error mapping for `grid_detection_failed`

**Files:**
- Modify: `src/app/(faculty)/faculty/exams/[examId]/roster/OmrUploadModal.tsx:36-47`

- [ ] **Step 1: Add the mapping in `humanizeError`**

In `OmrUploadModal.tsx`, after the `no_fiducials` line (line 36), add:

```tsx
  if (code.startsWith("grid_detection_failed")) return "Couldn't locate the answer grid — re-scan flatter and fully in frame";
```

- [ ] **Step 2: Type-check**

Run (from repo root `K:\Capstone-Project\auditly-project`): `npx tsc --noEmit`
Expected: no new errors.

- [ ] **Step 3: Commit**

```bash
git add "src/app/(faculty)/faculty/exams/[examId]/roster/OmrUploadModal.tsx"
git commit -m "feat(omr): humanize grid_detection_failed error in upload modal"
```

---

## Task 11: Integration acceptance + faint re-confirm

**Files:**
- Modify: `omr-service/answers.py`, `omr-service/constants.py` (commit the already-implemented faint recovery if not yet committed)
- Verification only otherwise.

- [ ] **Step 1: Run the full unit suite**

Run: `python -m pytest tests/ -q`
Expected: ALL pass (grid, bubbles, answers, processor, ocr, api, fiducial).

- [ ] **Step 2: Acceptance — all-A reference scan**

```bash
python diag.py "<path-to-all-A-scan>"
python -c "import cv2; from bubbles import sample_all_bubbles; from grid import detect_row_anchors, build_bubble_grid; from answers import extract_answers; w=cv2.imread('diag_warped.jpg'); d=detect_row_anchors(w); g=build_bubble_grid(d.anchors); m=sample_all_bubbles(w,g); a,i=extract_answers(m); print('A count:', sum(1 for q in range(1,76) if a[str(q)]=='A'), '/75'); print('non-A:', {q:a[str(q)] for q in range(1,76) if a[str(q)] not in (None,'A')})"
```
Expected: **A count: 75/75** (or ≥70 with the rest faint-flagged as A, zero non-A). Inspect `diag_overlay.jpg`: every circle on its bubble across all 3 columns.

- [ ] **Step 3: Acceptance — all-B reference scan**

```bash
python diag.py "<path-to-all-B-scan>"
python -c "import cv2; from bubbles import sample_all_bubbles; from grid import detect_row_anchors, build_bubble_grid; from answers import extract_answers; w=cv2.imread('diag_warped.jpg'); d=detect_row_anchors(w); g=build_bubble_grid(d.anchors); m=sample_all_bubbles(w,g); a,i=extract_answers(m); print('B count:', sum(1 for q in range(1,76) if a[str(q)]=='B'), '/75'); print('non-B:', {q:a[str(q)] for q in range(1,76) if a[str(q)] not in (None,'B')})"
```
Expected: **B count: 75/75**, zero non-B, zero column drift. This is the bar the old code failed (25/75). If columns 2/3 still drift, the fault is `COLUMN_FRACTIONS` (Task 4) or right-mark detection (Task 3) — debug there, do not hand-tune coordinates.

- [ ] **Step 4: Commit the faint-recovery change (if still uncommitted)**

```bash
git status --short omr-service/answers.py omr-service/constants.py
# If answers.py / constants.py show the faint-recovery edits uncommitted:
git add omr-service/answers.py omr-service/constants.py
git commit -m "feat(omr): relative faint-mark recovery with verify flag"
```

- [ ] **Step 5: Final full-suite run**

Run: `python -m pytest tests/ -q`
Expected: ALL pass. Pipeline now reads both reference sheets correctly and rejects unreadable scans.

---

## Notes for the implementer

- **Reference scan paths:** the all-A and all-B scans live under `uploads/omr/<exam-id>/*.JPG` and/or `C:\Users\kendr\Downloads\IMG_5086.JPG` (all-B). Pick the newest by mtime; confirm visually (all-A = "Chaba Mac", all-B = "Juan Dela Cruz").
- **`measure.py` already exists** with `measure_rows`, `measure_columns`, `_cluster_1d`, and `main`. Task 4 only *adds* `calibrate_fractions` and a CLI branch — do not rewrite the file.
- **Do not reintroduce a fixed-coordinate fallback.** The agreed policy is reject-on-low-confidence.
- **If `COLUMN_FRACTIONS` calibration is irregular** on both reference scans, that signals the reference warps are too distorted; flag it — a deliberately flat capture of the blank template may be needed (out of scope, but blocks Task 4).
