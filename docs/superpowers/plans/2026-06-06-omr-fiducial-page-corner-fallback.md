# OMR Fiducial Page-Corner Fallback Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When `detect_page()` crops a loosely-framed scan but primary fiducial contour detection finds fewer than 4 fiducials, fall back to estimated fiducial positions derived from the detected page quad, record which source was used (`"fiducials"` or `"page_corners"`), and ensure `benchmark.py` exercises the same pipeline as production.

**Architecture:** `detect_fiducials()` is refactored into a pure contour detector (corner-patch fallback removed). A new wrapper `detect_fiducials_with_fallback(img, page_corners)` owns the fallback policy: try primary first, then estimate fiducials from the page quad using a perspective-correct homography with measured inset constants. Provenance (`source`) is logged and carried through the benchmark harness; `SheetResult` and the API response are unchanged this slice.

**Tech Stack:** Python 3.12, OpenCV (`cv2.getPerspectiveTransform`, `cv2.perspectiveTransform`), NumPy, pytest.

**Spec:** `docs/superpowers/specs/2026-06-06-omr-fiducial-page-corner-fallback-design.md`

---

## File map

| File | Action | What changes |
|---|---|---|
| `omr-service/constants.py` | Modify | Add `FIDUCIAL_INSET_X_CANONICAL`, `FIDUCIAL_INSET_Y_CANONICAL` |
| `omr-service/fiducial.py` | Modify | Remove `_corner_centroid` + corner-patch block; add `FiducialResult`; add `_estimate_fiducials_from_page_corners`; add `detect_fiducials_with_fallback` |
| `omr-service/processor.py` | Modify | Add `local_page_corners` in Stage 2.5 crop branch; replace Stage 3 call; update log message; update import |
| `omr-service/benchmark.py` | Modify | Insert page-detection block in `_run_one_sheet`; add `warp_source` to return dicts; add `warp_source` to `SheetReportEntry`; add to failure-index Markdown; update import |
| `omr-service/diag.py` | Modify | Update import + call |
| `omr-service/main.py` | Modify | Update import + call |
| `omr-service/tests/test_fiducial.py` | Modify | Add `TestDetectFiducialsWithFallback` class |
| `omr-service/tests/test_integration_fallback.py` | Create | Smoke tests asserting IMG_5319 + IMG_4828CROP reach `confidence_gate` |

---

## Task 1: Add fiducial inset constants

**Files:**
- Modify: `omr-service/constants.py`

- [ ] **Step 1: Add the two new constants to constants.py**

Open `omr-service/constants.py`. After the `FIDUCIAL_MAX_AREA` line (currently around line 42), add the following block:

```python
# ── Fiducial-to-page-edge inset (page-corner fallback) ───────────────
# Canonical-pixel distance from the physical paper edge to the fiducial
# centroid, measured from reference scan 721a1abe (3024×4032, page=crop,
# 4 real fiducials). X mean = 70 px (std 10), Y mean = 66 px (std 23).
# These are empirical defaults — see spec §7.4 for re-measurement criteria.
FIDUCIAL_INSET_X_CANONICAL = 70   # canonical px, x-axis
FIDUCIAL_INSET_Y_CANONICAL = 66   # canonical px, y-axis
```

- [ ] **Step 2: Verify import works**

```bash
cd omr-service
python -c "from constants import FIDUCIAL_INSET_X_CANONICAL, FIDUCIAL_INSET_Y_CANONICAL; print(FIDUCIAL_INSET_X_CANONICAL, FIDUCIAL_INSET_Y_CANONICAL)"
```

Expected output: `70 66`

- [ ] **Step 3: Commit**

```bash
git add omr-service/constants.py
git commit -m "feat(omr): add FIDUCIAL_INSET_X/Y_CANONICAL constants for page-corner fallback"
```

---

## Task 2: Strip corner-patch from detect_fiducials

**Files:**
- Modify: `omr-service/fiducial.py`

The goal is to make `detect_fiducials()` a pure contour detector. The existing tests already exercise only the contour path (synthetic images have clean fiducials), so they will continue to pass.

- [ ] **Step 1: Run the existing fiducial tests to establish baseline green**

```bash
cd omr-service
pytest tests/test_fiducial.py -v
```

Expected: all 9 tests pass. Note the exact count so you can confirm nothing regresses.

- [ ] **Step 2: Remove `_corner_centroid` and the corner-patch fallback block**

Open `omr-service/fiducial.py`. Delete the entire `_corner_centroid` function (lines 10–23 in the current file):

```python
def _corner_centroid(binary: np.ndarray, x1: int, y1: int, x2: int, y2: int):
    """Return centroid of dark pixels in a corner patch, or None if too few.
    ...
    """
    roi = binary[y1:y2, x1:x2]
    ys, xs = np.where(roi > 0)
    if len(xs) < 50:
        return None
    cx = int(np.mean(xs)) + x1
    cy = int(np.mean(ys)) + y1
    return (cx, cy)
```

Then delete the corner-patch fallback block at the end of `detect_fiducials` (currently lines 98–118):

```python
    # ── Fallback: corner-patch centroid search ───────────────────────────
    # Look for dark pixels in each 15% corner region. This handles fiducials
    # that are partially clipped at the image edges after rotation/cropping.
    margin_w = max(1, int(w * 0.15))
    margin_h = max(1, int(h * 0.15))

    corner_patches = [
        (0,       0,       margin_w, margin_h),   # TL
        (w - margin_w, 0, w,        margin_h),    # TR
        (w - margin_w, h - margin_h, w, h),       # BR
        (0,       h - margin_h, margin_w, h),     # BL
    ]

    chosen = []
    for x1, y1, x2, y2 in corner_patches:
        pt = _corner_centroid(binary, x1, y1, x2, y2)
        if pt is None:
            return None
        chosen.append(pt)

    return _points_to_corners(chosen)
```

After the deletion, `detect_fiducials` ends at the `return _points_to_corners(chosen)` inside the `if len(candidates) >= 4:` block. The function should look like this in its entirety:

```python
def detect_fiducials(img: np.ndarray) -> list[np.ndarray] | None:
    """
    Detect 4 corner fiducials (black squares) in the image using contour-based
    detection with area/aspect/fill filters.

    Returns a list of 4 corner points [tl, tr, br, bl] (each a 2D float32
    array [x, y]), or None if fewer than 4 candidates are found.

    Uses RETR_LIST so fiducials nested inside a dark-background blob are
    still discoverable. Area thresholds are scaled relative to image size
    vs the canonical 2550x3300 dimensions.
    """
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    _, binary = cv2.threshold(gray, BINARIZE_THRESHOLD, 255, cv2.THRESH_BINARY_INV)

    h, w = img.shape[:2]

    # ── Contour-based detection ──────────────────────────────────────────
    contours, _ = cv2.findContours(binary, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)

    scale = (h * w) / (CANONICAL_W * CANONICAL_H)
    min_area = FIDUCIAL_MIN_AREA * scale
    max_area = FIDUCIAL_MAX_AREA * scale

    candidates = []
    for cnt in contours:
        area = cv2.contourArea(cnt)
        if not (min_area <= area <= max_area):
            continue
        bx, by, bw, bh = cv2.boundingRect(cnt)
        aspect = bw / bh if bh > 0 else 0
        if not (0.6 <= aspect <= 1.4):
            continue
        roi = binary[by:by+bh, bx:bx+bw]
        fill = np.sum(roi > 0) / (bw * bh)
        if fill < 0.75:
            continue
        cx, cy = bx + bw // 2, by + bh // 2
        candidates.append((cx, cy))

    if len(candidates) >= 4:
        corner_targets = [(0, 0), (w, 0), (w, h), (0, h)]
        chosen = []
        used = set()
        for tx, ty in corner_targets:
            best_idx = min(
                (i for i in range(len(candidates)) if i not in used),
                key=lambda i: (candidates[i][0] - tx)**2 + (candidates[i][1] - ty)**2
            )
            chosen.append(candidates[best_idx])
            used.add(best_idx)
        return _points_to_corners(chosen)

    return None
```

- [ ] **Step 3: Run the existing tests again to confirm nothing regressed**

```bash
cd omr-service
pytest tests/test_fiducial.py -v
```

Expected: same count pass as Step 1. All green.

- [ ] **Step 4: Commit**

```bash
git add omr-service/fiducial.py
git commit -m "refactor(omr): make detect_fiducials a pure contour detector, remove corner-patch fallback"
```

---

## Task 3: Add FiducialResult dataclass and estimation helper

**Files:**
- Modify: `omr-service/fiducial.py`
- Modify: `omr-service/tests/test_fiducial.py`

- [ ] **Step 1: Write the failing tests for the new symbols**

Add this class at the bottom of `omr-service/tests/test_fiducial.py`:

```python
from fiducial import (
    detect_fiducials_with_fallback,  # will not exist yet — import will fail
    FiducialResult,
    _estimate_fiducials_from_page_corners,
)
from constants import (
    FIDUCIAL_INSET_X_CANONICAL,
    FIDUCIAL_INSET_Y_CANONICAL,
    CANONICAL_W,
    CANONICAL_H,
)


class TestFiducialResult:
    def test_dataclass_fields(self):
        corners = [np.array([0.0, 0.0], dtype=np.float32)] * 4
        r = FiducialResult(corners=corners, source="fiducials")
        assert r.source == "fiducials"
        assert len(r.corners) == 4

    def test_source_literal_page_corners(self):
        corners = [np.array([0.0, 0.0], dtype=np.float32)] * 4
        r = FiducialResult(corners=corners, source="page_corners")
        assert r.source == "page_corners"


class TestEstimateFiducialsFromPageCorners:
    """
    For a rectangular (fronto-parallel) page quad the perspective homography
    degenerates to a uniform scale.  Estimated fiducial positions should be
    at exactly (FRAC_X * W, FRAC_Y * H) etc., within floating-point tolerance.
    """

    _PAGE_W = CANONICAL_W + 2 * FIDUCIAL_INSET_X_CANONICAL   # 2690
    _PAGE_H = CANONICAL_H + 2 * FIDUCIAL_INSET_Y_CANONICAL   # 3432
    _FRAC_X = FIDUCIAL_INSET_X_CANONICAL / _PAGE_W
    _FRAC_Y = FIDUCIAL_INSET_Y_CANONICAL / _PAGE_H

    _W, _H = 1000, 1000
    # page corners: TL, TR, BR, BL of a rectangle
    _RECT_CORNERS = [(0, 0), (_W, 0), (_W, _H), (0, _H)]

    def test_tl_position(self):
        result = _estimate_fiducials_from_page_corners(self._RECT_CORNERS)
        tl = result[0]
        assert abs(tl[0] - self._FRAC_X * self._W) < 0.1, f"TL x={tl[0]}"
        assert abs(tl[1] - self._FRAC_Y * self._H) < 0.1, f"TL y={tl[1]}"

    def test_tr_position(self):
        result = _estimate_fiducials_from_page_corners(self._RECT_CORNERS)
        tr = result[1]
        assert abs(tr[0] - (1 - self._FRAC_X) * self._W) < 0.1, f"TR x={tr[0]}"
        assert abs(tr[1] - self._FRAC_Y * self._H) < 0.1, f"TR y={tr[1]}"

    def test_br_position(self):
        result = _estimate_fiducials_from_page_corners(self._RECT_CORNERS)
        br = result[2]
        assert abs(br[0] - (1 - self._FRAC_X) * self._W) < 0.1, f"BR x={br[0]}"
        assert abs(br[1] - (1 - self._FRAC_Y) * self._H) < 0.1, f"BR y={br[1]}"

    def test_bl_position(self):
        result = _estimate_fiducials_from_page_corners(self._RECT_CORNERS)
        bl = result[3]
        assert abs(bl[0] - self._FRAC_X * self._W) < 0.1, f"BL x={bl[0]}"
        assert abs(bl[1] - (1 - self._FRAC_Y) * self._H) < 0.1, f"BL y={bl[1]}"

    def test_returns_four_float32_arrays(self):
        result = _estimate_fiducials_from_page_corners(self._RECT_CORNERS)
        assert len(result) == 4
        for pt in result:
            assert pt.dtype == np.float32
            assert pt.shape == (2,)
```

- [ ] **Step 2: Run the tests to confirm they fail at import**

```bash
cd omr-service
pytest tests/test_fiducial.py::TestFiducialResult tests/test_fiducial.py::TestEstimateFiducialsFromPageCorners -v
```

Expected: `ImportError` — `cannot import name 'FiducialResult' from 'fiducial'`.

- [ ] **Step 3: Add FiducialResult and _estimate_fiducials_from_page_corners to fiducial.py**

At the top of `omr-service/fiducial.py`, add the import:

```python
from dataclasses import dataclass
from typing import Literal
```

Add the `FiducialResult` dataclass after the existing `_points_to_corners` helper:

```python
@dataclass
class FiducialResult:
    """Result from detect_fiducials_with_fallback.

    corners: [TL, TR, BR, BL] float32 arrays — passed directly to warp_to_canonical.
    source:  'fiducials'    = primary contour detection succeeded.
             'page_corners' = primary failed; positions estimated from page quad.
    """
    corners: list[np.ndarray]
    source: Literal["fiducials", "page_corners"]
```

Update the import at the top of `fiducial.py` to include the new constants:

```python
from constants import (
    CANONICAL_W, CANONICAL_H,
    FIDUCIAL_MIN_AREA, FIDUCIAL_MAX_AREA,
    BINARIZE_THRESHOLD,
    FIDUCIAL_INSET_X_CANONICAL, FIDUCIAL_INSET_Y_CANONICAL,
)
```

Add the module-level derived constants and the estimation helper after `FiducialResult`:

```python
# Derived from inset constants — used by _estimate_fiducials_from_page_corners.
_PAGE_W_CAN = CANONICAL_W + 2 * FIDUCIAL_INSET_X_CANONICAL   # 2690
_PAGE_H_CAN = CANONICAL_H + 2 * FIDUCIAL_INSET_Y_CANONICAL   # 3432
_FRAC_X = FIDUCIAL_INSET_X_CANONICAL / _PAGE_W_CAN             # ≈ 0.0260
_FRAC_Y = FIDUCIAL_INSET_Y_CANONICAL / _PAGE_H_CAN             # ≈ 0.0192


def _estimate_fiducials_from_page_corners(
    page_corners: list[tuple[int, int]]
) -> list[np.ndarray]:
    """
    Estimate fiducial centroid positions in input-image space from the page quad.

    Uses a perspective-correct 4-point homography mapping fractional positions
    on the page quad to input-image coordinates.  Exact for a planar surface
    under perspective projection.

    Args:
        page_corners: [TL, TR, BR, BL] page quad corners in input-image space,
                      as returned by detect_page() transformed to the cropped
                      image's coordinate system.

    Returns:
        [TL, TR, BR, BL] float32 arrays in the same format as detect_fiducials().
    """
    src = np.array([[0, 0], [1, 0], [1, 1], [0, 1]], dtype=np.float32)
    dst = np.array(page_corners, dtype=np.float32)
    H = cv2.getPerspectiveTransform(src, dst)
    frac_pts = np.array([
        [_FRAC_X,   _FRAC_Y  ],   # TL
        [1 - _FRAC_X, _FRAC_Y  ],   # TR
        [1 - _FRAC_X, 1 - _FRAC_Y],   # BR
        [_FRAC_X,   1 - _FRAC_Y],   # BL
    ], dtype=np.float32).reshape(1, -1, 2)
    pts = cv2.perspectiveTransform(frac_pts, H).reshape(-1, 2)
    return [np.array(p, dtype=np.float32) for p in pts]
```

- [ ] **Step 4: Run the new tests (they will still partially fail — wrapper not yet defined)**

```bash
cd omr-service
pytest tests/test_fiducial.py::TestFiducialResult tests/test_fiducial.py::TestEstimateFiducialsFromPageCorners -v
```

Expected: `TestFiducialResult` and `TestEstimateFiducialsFromPageCorners` pass.
`TestDetectFiducialsWithFallback` will fail at import — that's fine; it comes in Task 4.

- [ ] **Step 5: Run all existing fiducial tests to confirm no regression**

```bash
cd omr-service
pytest tests/test_fiducial.py -v --ignore-glob="*fallback*"
```

Expected: all original tests still pass.

- [ ] **Step 6: Commit**

```bash
git add omr-service/fiducial.py omr-service/tests/test_fiducial.py
git commit -m "feat(omr): add FiducialResult dataclass and perspective-correct fiducial estimation helper"
```

---

## Task 4: Add detect_fiducials_with_fallback wrapper

**Files:**
- Modify: `omr-service/fiducial.py`
- Modify: `omr-service/tests/test_fiducial.py`

- [ ] **Step 1: Write failing tests for the wrapper**

Add this class to `omr-service/tests/test_fiducial.py` (after `TestEstimateFiducialsFromPageCorners`):

```python
class TestDetectFiducialsWithFallback:
    """
    Tests for the wrapper that owns fallback policy.
    Uses make_synthetic_sheet() from TestDetectFiducials for convenience.
    """

    def test_returns_fiducials_source_when_primary_succeeds(self):
        """Clean image with real fiducials → source='fiducials'."""
        img = make_synthetic_sheet()
        result = detect_fiducials_with_fallback(img, page_corners=None)
        assert result is not None
        assert result.source == "fiducials"
        assert len(result.corners) == 4

    def test_returns_none_when_primary_fails_and_no_page_corners(self):
        """Blank image, no page_corners → None."""
        img = np.ones((1100, 850, 3), dtype=np.uint8) * 255  # no fiducials
        result = detect_fiducials_with_fallback(img, page_corners=None)
        assert result is None

    def test_returns_page_corners_source_when_primary_fails_and_corners_provided(self):
        """Blank image but page_corners provided → source='page_corners'."""
        img = np.ones((1100, 850, 3), dtype=np.uint8) * 255  # no fiducials
        page_corners = [(0, 0), (849, 0), (849, 1099), (0, 1099)]
        result = detect_fiducials_with_fallback(img, page_corners=page_corners)
        assert result is not None
        assert result.source == "page_corners"
        assert len(result.corners) == 4

    def test_page_corners_result_has_float32_arrays(self):
        """Estimated corners must be float32 for warp_to_canonical."""
        img = np.ones((1100, 850, 3), dtype=np.uint8) * 255
        page_corners = [(0, 0), (849, 0), (849, 1099), (0, 1099)]
        result = detect_fiducials_with_fallback(img, page_corners=page_corners)
        assert result is not None
        for c in result.corners:
            assert c.dtype == np.float32

    def test_primary_success_takes_precedence_over_page_corners(self):
        """When primary succeeds, source is 'fiducials' even if page_corners given."""
        img = make_synthetic_sheet()
        page_corners = [(0, 0), (849, 0), (849, 1099), (0, 1099)]
        result = detect_fiducials_with_fallback(img, page_corners=page_corners)
        assert result is not None
        assert result.source == "fiducials"

    def test_corners_can_be_passed_to_warp_to_canonical(self):
        """FiducialResult.corners must be consumable by warp_to_canonical."""
        img = make_synthetic_sheet()
        result = detect_fiducials_with_fallback(img, page_corners=None)
        assert result is not None
        warped = warp_to_canonical(img, result.corners)
        assert warped.shape[1] == CANONICAL_W
        assert warped.shape[0] == CANONICAL_H
```

- [ ] **Step 2: Run tests to confirm they fail**

```bash
cd omr-service
pytest tests/test_fiducial.py::TestDetectFiducialsWithFallback -v
```

Expected: `ImportError` — `detect_fiducials_with_fallback` not yet defined.

- [ ] **Step 3: Add detect_fiducials_with_fallback to fiducial.py**

Add this function after `_estimate_fiducials_from_page_corners`:

```python
def detect_fiducials_with_fallback(
    img: np.ndarray,
    page_corners: list[tuple[int, int]] | None = None,
) -> FiducialResult | None:
    """
    Try primary contour-based fiducial detection; fall back to page-corner
    estimation if primary finds < 4 fiducials and page_corners is provided.

    This is the public entry point for all production callers.
    detect_fiducials() is called internally for the primary path.

    Args:
        img:          Image to detect fiducials in.  Should be the page-cropped
                      image (crop_to_page_bbox output) when detect_page returned
                      action='crop', or the full image for pass_through.
        page_corners: [TL, TR, BR, BL] page quad corners in img's coordinate
                      space, or None.  Only provided when detect_page returned
                      action='crop'.  Ignored if primary detection succeeds.

    Returns:
        FiducialResult(corners, source) or None if no method finds 4 positions.
        source='fiducials'    when the primary contour path succeeded.
        source='page_corners' when primary failed and page_corners was used.
    """
    primary = detect_fiducials(img)
    if primary is not None:
        return FiducialResult(corners=primary, source="fiducials")
    if page_corners is not None:
        estimated = _estimate_fiducials_from_page_corners(page_corners)
        return FiducialResult(corners=estimated, source="page_corners")
    return None
```

- [ ] **Step 4: Run the wrapper tests**

```bash
cd omr-service
pytest tests/test_fiducial.py::TestDetectFiducialsWithFallback -v
```

Expected: all 6 tests pass.

- [ ] **Step 5: Run the full fiducial test file**

```bash
cd omr-service
pytest tests/test_fiducial.py -v
```

Expected: all tests pass (original 9 + new FiducialResult/estimate/wrapper tests).

- [ ] **Step 6: Commit**

```bash
git add omr-service/fiducial.py omr-service/tests/test_fiducial.py
git commit -m "feat(omr): add detect_fiducials_with_fallback wrapper with page-corner fallback policy"
```

---

## Task 5: Write integration smoke tests

**Files:**
- Create: `omr-service/tests/test_integration_fallback.py`

These tests validate the primary acceptance criteria. They skip automatically when benchmark files are absent (they are gitignored).

- [ ] **Step 1: Create the smoke test file**

Create `omr-service/tests/test_integration_fallback.py`:

```python
"""
Integration smoke tests for the fiducial page-corner fallback.

These tests require physical scan files from benchmark_dataset/ (gitignored).
They are automatically skipped if the files are not present.

Acceptance criteria tested:
  - IMG_5319 reaches confidence_gate (was fiducial_detection before this fix)
  - IMG_4828CROP reaches confidence_gate (was fiducial_detection before this fix)
  - IMG_4828 fails at page_detection (page=reject — out of scope, no regression)
"""
import os
import sys
import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

_DATASET = os.path.join(os.path.dirname(__file__), "..", "benchmark_dataset")


def _path(fname: str) -> str:
    return os.path.join(_DATASET, fname)


def _skip_if_missing(fname: str) -> str:
    p = _path(fname)
    if not os.path.exists(p):
        pytest.skip(f"Benchmark image not present (gitignored): {p}")
    return p


class TestPageCornerFallbackSmoke:

    def test_img5319_reaches_confidence_gate_not_fiducial_detection(self):
        """
        IMG_5319 is a loosely-framed scan where:
          - detect_page returns crop
          - primary fiducial detection finds only the 2 bottom fiducials
          - page-corner fallback provides the 2 estimated top positions

        After this fix, the pipeline must reach the confidence gate rather than
        failing at fiducial_detection.
        """
        path = _skip_if_missing("IMG_5319.JPG")
        from processor import process_image
        with open(path, "rb") as f:
            result = process_image(f.read(), sheet_id="smoke_5319")

        assert result.failed_stage != "fiducial_detection", (
            "IMG_5319 still failing at fiducial_detection — "
            "page-corner fallback did not engage"
        )
        assert result.failed_stage == "confidence_gate", (
            f"Expected confidence_gate, got failed_stage={result.failed_stage!r}  "
            f"error={result.processing_error!r}"
        )

    def test_img4828crop_reaches_confidence_gate_not_fiducial_detection(self):
        """
        IMG_4828CROP is a manually cropped version of IMG_4828 where:
          - detect_page returns crop
          - 0 real fiducials are detected
          - page-corner fallback provides all 4 estimated positions

        After this fix, the pipeline must reach the confidence gate.
        """
        path = _skip_if_missing("IMG_4828CROP.JPG")
        from processor import process_image
        with open(path, "rb") as f:
            result = process_image(f.read(), sheet_id="smoke_4828crop")

        assert result.failed_stage != "fiducial_detection", (
            "IMG_4828CROP still failing at fiducial_detection — "
            "page-corner fallback did not engage"
        )
        assert result.failed_stage == "confidence_gate", (
            f"Expected confidence_gate, got failed_stage={result.failed_stage!r}  "
            f"error={result.processing_error!r}"
        )

    def test_img4828_fails_at_page_detection(self):
        """
        IMG_4828 (original, not cropped): detect_page returns reject due to
        rectangularity < 0.90.  No fiducial fallback is possible; the pipeline
        must fail at page_detection.  This is the correct, expected behaviour
        for this scan — it is explicitly out of scope for this fix.
        """
        path = _skip_if_missing("IMG_4828.JPG")
        from processor import process_image
        with open(path, "rb") as f:
            result = process_image(f.read(), sheet_id="smoke_4828")

        assert result.failed_stage == "page_detection", (
            f"Expected page_detection, got failed_stage={result.failed_stage!r}  "
            f"error={result.processing_error!r}"
        )
```

- [ ] **Step 2: Run the smoke tests (they will fail — processor.py not yet updated)**

```bash
cd omr-service
pytest tests/test_integration_fallback.py -v
```

Expected: `test_img5319_reaches_confidence_gate` and `test_img4828crop_reaches_confidence_gate` fail with `AssertionError: still failing at fiducial_detection`. `test_img4828_fails_at_page_detection` may or may not pass depending on current processor state.

These failing tests are the target for Tasks 6 and 7.

- [ ] **Step 3: Commit the test file**

```bash
git add omr-service/tests/test_integration_fallback.py
git commit -m "test(omr): add integration smoke tests for page-corner fallback (expected red)"
```

---

## Task 6: Update processor.py

**Files:**
- Modify: `omr-service/processor.py`

- [ ] **Step 1: Update the import line**

In `omr-service/processor.py`, find line 16:

```python
from fiducial import detect_fiducials, warp_to_canonical
```

Replace with:

```python
from fiducial import detect_fiducials_with_fallback, warp_to_canonical
```

- [ ] **Step 2: Add local_page_corners computation in Stage 2.5**

Find the crop branch in Stage 2.5 (currently around line 205):

```python
        if page.action == "crop":
            img_for_fiducial = crop_to_page_bbox(img, page.corners)
            if DEBUG_OMR:
                _save_artifact("02c_page_cropped", img_for_fiducial, tag)
        else:
            img_for_fiducial = img
```

Replace it with:

```python
        if page.action == "crop":
            img_for_fiducial = crop_to_page_bbox(img, page.corners)
            if DEBUG_OMR:
                _save_artifact("02c_page_cropped", img_for_fiducial, tag)
            xs = [c[0] for c in page.corners]
            ys = [c[1] for c in page.corners]
            x_min, y_min = min(xs), min(ys)
            local_page_corners = [
                (c[0] - x_min, c[1] - y_min) for c in page.corners
            ]
        else:
            img_for_fiducial = img
            local_page_corners = None
```

- [ ] **Step 3: Replace Stage 3 detect_fiducials call**

Find Stage 3 (currently around line 212):

```python
        # ── Stage 3: Fiducial detection ──────────────────────────────────────────────
        corners = detect_fiducials(img_for_fiducial)
        if corners is None:
            logger.error("[%s] fiducial FAILED — could not detect 4 corner markers", tag)
            gray = cv2.cvtColor(img_for_fiducial, cv2.COLOR_BGR2GRAY)
            _, binary = cv2.threshold(gray, BINARIZE_THRESHOLD, 255, cv2.THRESH_BINARY_INV)
            _save_artifact("03_binary_no_fiducials", binary, tag)
            return SheetResult(
                processing_error="no_fiducials: could not detect 4 corner markers",
                failed_stage="fiducial_detection",
            )
        pts = [(round(float(c[0]), 1), round(float(c[1]), 1)) for c in corners]
        logger.info(
            "[%s] fiducial OK — TL=%s TR=%s BR=%s BL=%s",
            tag, pts[0], pts[1], pts[2], pts[3],
        )
```

Replace with:

```python
        # ── Stage 3: Fiducial detection ──────────────────────────────────────────────
        fid_result = detect_fiducials_with_fallback(img_for_fiducial, local_page_corners)
        if fid_result is None:
            logger.error("[%s] fiducial FAILED — could not detect 4 corner markers", tag)
            gray = cv2.cvtColor(img_for_fiducial, cv2.COLOR_BGR2GRAY)
            _, binary = cv2.threshold(gray, BINARIZE_THRESHOLD, 255, cv2.THRESH_BINARY_INV)
            _save_artifact("03_binary_no_fiducials", binary, tag)
            return SheetResult(
                processing_error="no_fiducials: could not detect 4 corner markers",
                failed_stage="fiducial_detection",
            )
        pts = [(round(float(c[0]), 1), round(float(c[1]), 1)) for c in fid_result.corners]
        logger.info(
            "[%s] fiducial OK — source=%s TL=%s TR=%s BR=%s BL=%s",
            tag, fid_result.source, pts[0], pts[1], pts[2], pts[3],
        )
```

- [ ] **Step 4: Update Stage 4 to use fid_result.corners**

Find the Stage 4 warp call (immediately after Stage 3):

```python
        # ── Stage 4: Perspective warp ────────────────────────────────────────
        warped = warp_to_canonical(img_for_fiducial, corners)
```

Replace `corners` with `fid_result.corners`:

```python
        # ── Stage 4: Perspective warp ────────────────────────────────────────
        warped = warp_to_canonical(img_for_fiducial, fid_result.corners)
```

- [ ] **Step 5: Run the integration smoke tests**

```bash
cd omr-service
pytest tests/test_integration_fallback.py -v
```

Expected: all 3 tests pass. If `test_img5319` or `test_img4828crop` still fail, check:
- The `local_page_corners` variable is defined in both the `crop` and `else` branch.
- The `detect_fiducials_with_fallback` import replaced `detect_fiducials` on the same line.
- Stage 4 uses `fid_result.corners`, not the old `corners` variable.

- [ ] **Step 6: Run all fiducial unit tests to confirm no regression**

```bash
cd omr-service
pytest tests/test_fiducial.py -v
```

Expected: all pass.

- [ ] **Step 7: Commit**

```bash
git add omr-service/processor.py
git commit -m "feat(omr): wire detect_fiducials_with_fallback into processor Stage 3 with local_page_corners from Stage 2.5"
```

---

## Task 7: Update benchmark.py

**Files:**
- Modify: `omr-service/benchmark.py`

- [ ] **Step 1: Update the import at the bottom of benchmark.py**

Find (around line 438):

```python
from fiducial import detect_fiducials, warp_to_canonical
```

Replace with:

```python
from fiducial import detect_fiducials_with_fallback, warp_to_canonical
```

- [ ] **Step 2: Replace _run_one_sheet to mirror processor.py Stage 2.5**

Find `_run_one_sheet` (around line 446). The current function starts:

```python
def _run_one_sheet(image_bytes: bytes):
    """Run the OMR pipeline on a single image. Returns a dict with the
    SheetResult-like fields plus the intermediates needed for artifacts.
    Mirrors processor.process_image but exposes warp/grid/matrix."""
    arr = _np.frombuffer(image_bytes, dtype=_np.uint8)
    img = _cv2.imdecode(arr, _cv2.IMREAD_COLOR)
    if img is None:
        return {"accepted": False, "reason": "decode_failed", "answers": {},
                "issues": [], "metrics": {}}

    corners = detect_fiducials(img)
    if corners is None:
        return {"accepted": False, "reason": "no_fiducials", "answers": {},
                "issues": [], "metrics": {}}

    warped = warp_to_canonical(img, corners)
```

Replace this opening block with:

```python
def _run_one_sheet(image_bytes: bytes):
    """Run the OMR pipeline on a single image. Returns a dict with the
    SheetResult-like fields plus the intermediates needed for artifacts.
    Mirrors processor.process_image (Stages 2.5–6c) including page detection."""
    from page_detect import detect_page as _detect_page
    from page_detect import crop_to_page_bbox as _crop_to_page_bbox

    arr = _np.frombuffer(image_bytes, dtype=_np.uint8)
    img = _cv2.imdecode(arr, _cv2.IMREAD_COLOR)
    if img is None:
        return {"accepted": False, "reason": "decode_failed", "answers": {},
                "issues": [], "metrics": {}, "warp_source": None}

    # ── Mirror processor.py Stage 2.5 ────────────────────────────────────────
    page = _detect_page(img)
    if page.action == "crop":
        xs = [c[0] for c in page.corners]
        ys = [c[1] for c in page.corners]
        x_min, y_min = min(xs), min(ys)
        img_for_fid = _crop_to_page_bbox(img, page.corners)
        local_page_corners = [
            (c[0] - x_min, c[1] - y_min) for c in page.corners
        ]
    elif page.action == "pass_through":
        img_for_fid = img
        local_page_corners = None
    else:  # reject
        return {"accepted": False, "reason": f"page_not_detected:{page.reason}",
                "answers": {}, "issues": [], "metrics": {}, "warp_source": None}
    # ─────────────────────────────────────────────────────────────────────────

    fid_result = detect_fiducials_with_fallback(img_for_fid, local_page_corners)
    if fid_result is None:
        return {"accepted": False, "reason": "no_fiducials", "answers": {},
                "issues": [], "metrics": {}, "warp_source": None}

    warp_source = fid_result.source
    warped = warp_to_canonical(img_for_fid, fid_result.corners)
```

- [ ] **Step 3: Add warp_source to the remaining return statements in _run_one_sheet**

Find the three remaining `return` statements inside `_run_one_sheet` (after the opening block). Add `"warp_source": warp_source` to each one.

The grid-fail return (around line 468 in the original):

```python
    det = detect_row_anchors(flat)
    if det.anchors is None:
        return {"accepted": False, "reason": f"grid: {det.reason}", "answers": {},
                "issues": [], "metrics": {}, "warped": warped}
```

Becomes:

```python
    det = detect_row_anchors(flat)
    if det.anchors is None:
        return {"accepted": False, "reason": f"grid: {det.reason}", "answers": {},
                "issues": [], "metrics": {}, "warped": warped,
                "warp_source": warp_source}
```

The confidence-fail return:

```python
    conf = assess_confidence(gray, det.left_fit, det.right_fit, column_centers, matrix)
    if not conf.ok:
        return {"accepted": False, "reason": "confidence_gate",
                "answers": {}, "issues": [], "metrics": conf.metrics,
                "warped": warped, "matrix": matrix, "grid": grid}
```

Becomes:

```python
    conf = assess_confidence(gray, det.left_fit, det.right_fit, column_centers, matrix)
    if not conf.ok:
        return {"accepted": False, "reason": "confidence_gate",
                "answers": {}, "issues": [], "metrics": conf.metrics,
                "warped": warped, "matrix": matrix, "grid": grid,
                "warp_source": warp_source}
```

The success return:

```python
    answers, issues = extract_answers(matrix)
    return {"accepted": True, "reason": "ok", "answers": answers,
            "issues": issues, "metrics": conf.metrics,
            "warped": warped, "matrix": matrix, "grid": grid}
```

Becomes:

```python
    answers, issues = extract_answers(matrix)
    return {"accepted": True, "reason": "ok", "answers": answers,
            "issues": issues, "metrics": conf.metrics,
            "warped": warped, "matrix": matrix, "grid": grid,
            "warp_source": warp_source}
```

- [ ] **Step 4: Add warp_source field to SheetReportEntry**

Find the `SheetReportEntry` dataclass (around line 158):

```python
@dataclass
class SheetReportEntry:
    filename: str
    outcome: str
    conditions: list[str]
    num_correct: int                    # questions matching expected
    num_questions_classified: int       # 75 if accepted, 0 if rejected
    faint_count: int                    # questions answered via faint recovery
    confidence_metrics: dict
    verdict_counts: dict[str, int] = field(default_factory=dict)
    artifact_dir: str | None = None     # set when failure artifacts were written
```

Add the new field at the end:

```python
@dataclass
class SheetReportEntry:
    filename: str
    outcome: str
    conditions: list[str]
    num_correct: int
    num_questions_classified: int
    faint_count: int
    confidence_metrics: dict
    verdict_counts: dict[str, int] = field(default_factory=dict)
    artifact_dir: str | None = None
    warp_source: str | None = None      # "fiducials" | "page_corners" | None
```

- [ ] **Step 5: Set warp_source when building SheetReportEntry in run_benchmark**

Find the `SheetReportEntry(...)` constructor call in `run_benchmark` (around line 530):

```python
        entry = SheetReportEntry(
            filename=row.filename,
            outcome=outcome,
            conditions=row.conditions,
            num_correct=num_correct,
            num_questions_classified=num_q,
            faint_count=faint_count,
            confidence_metrics=result.get("metrics", {}),
            verdict_counts=verdict_counts,
        )
```

Add the new field:

```python
        entry = SheetReportEntry(
            filename=row.filename,
            outcome=outcome,
            conditions=row.conditions,
            num_correct=num_correct,
            num_questions_classified=num_q,
            faint_count=faint_count,
            confidence_metrics=result.get("metrics", {}),
            verdict_counts=verdict_counts,
            warp_source=result.get("warp_source"),
        )
```

- [ ] **Step 6: Add warp_source to the Markdown failure index**

Find the failure index rendering in `to_markdown` (around line 372):

```python
        for e in failed:
            link = f"[{e.filename}]({e.artifact_dir})" if e.artifact_dir else e.filename
            lines.append(f"- {link} — {e.outcome}")
```

Replace with:

```python
        for e in failed:
            link = f"[{e.filename}]({e.artifact_dir})" if e.artifact_dir else e.filename
            ws = f" (warp={e.warp_source})" if e.warp_source else ""
            lines.append(f"- {link} — {e.outcome}{ws}")
```

- [ ] **Step 7: Run the benchmark regression check**

```bash
cd omr-service
python benchmark.py \
    --manifest benchmark_dataset/manifest.csv \
    --dataset benchmark_dataset \
    --out benchmark_results
```

Expected output:
```
Running benchmark on 31 sheet(s)...

Outcome summary:
  correctly_accepted: 0
  accepted_wrong: 0
  false_accept: 0
  correctly_rejected: 18
  false_reject: 13
```

`false_reject` must be ≤ 13. `false_accept` must be 0. If either condition fails, check:
- The 11 `page=reject` scans should now fail at `page_not_detected` instead of grid/confidence.
- The 2 crop scans (5211, 5212) should reach the fallback path.

- [ ] **Step 8: Commit**

```bash
git add omr-service/benchmark.py
git commit -m "feat(omr): mirror processor page-detection path in benchmark _run_one_sheet, add warp_source provenance"
```

---

## Task 8: Update diag.py and main.py

**Files:**
- Modify: `omr-service/diag.py`
- Modify: `omr-service/main.py`

These are minor caller-migration changes. No new tests needed — the existing calls simply switch to the wrapper with `page_corners=None`.

- [ ] **Step 1: Update diag.py import and call**

In `omr-service/diag.py`, find line 21:

```python
from fiducial import detect_fiducials, warp_to_canonical
```

Replace with:

```python
from fiducial import detect_fiducials_with_fallback, warp_to_canonical
```

Find line 52:

```python
    corners = detect_fiducials(img)
    if corners is None:
        print("FIDUCIAL DETECTION FAILED")
        return
    print("fiducials (tl,tr,br,bl):", [[round(float(c[0])), round(float(c[1]))] for c in corners])

    warped = warp_to_canonical(img, corners)
```

Replace with:

```python
    fid_result = detect_fiducials_with_fallback(img, page_corners=None)
    if fid_result is None:
        print("FIDUCIAL DETECTION FAILED")
        return
    print("fiducials (tl,tr,br,bl):",
          [[round(float(c[0])), round(float(c[1]))] for c in fid_result.corners],
          f"(source={fid_result.source})")

    warped = warp_to_canonical(img, fid_result.corners)
```

- [ ] **Step 2: Update main.py import and call**

In `omr-service/main.py`, find lines 151–152 (inside the `/debug` endpoint):

```python
    from fiducial import detect_fiducials, warp_to_canonical
    corners = detect_fiducials(img)
    if corners is None:
        report["stages"]["fiducial"] = "FAILED: could not detect 4 corner markers"
        report["fiducials"] = None
        return report
    pts = [[round(float(c[0]), 1), round(float(c[1]), 1)] for c in corners]
    report["stages"]["fiducial"] = "OK"
    report["fiducials"] = {"tl": pts[0], "tr": pts[1], "br": pts[2], "bl": pts[3]}
    logger.info("debug: fiducials=%s", pts)

    # 4. Perspective warp
    warped = warp_to_canonical(img, corners)
```

Replace with:

```python
    from fiducial import detect_fiducials_with_fallback, warp_to_canonical
    fid_result = detect_fiducials_with_fallback(img, page_corners=None)
    if fid_result is None:
        report["stages"]["fiducial"] = "FAILED: could not detect 4 corner markers"
        report["fiducials"] = None
        return report
    pts = [[round(float(c[0]), 1), round(float(c[1]), 1)] for c in fid_result.corners]
    report["stages"]["fiducial"] = "OK"
    report["fiducials"] = {"tl": pts[0], "tr": pts[1], "br": pts[2], "bl": pts[3],
                           "source": fid_result.source}
    logger.info("debug: fiducials=%s source=%s", pts, fid_result.source)

    # 4. Perspective warp
    warped = warp_to_canonical(img, fid_result.corners)
```

- [ ] **Step 3: Verify no remaining detect_fiducials calls in production code**

```bash
cd omr-service
grep -rn "detect_fiducials(" . --include="*.py" | grep -v "test_" | grep -v "_with_fallback"
```

Expected output: only `fiducial.py` itself (the function definition). No production callers.

- [ ] **Step 4: Commit**

```bash
git add omr-service/diag.py omr-service/main.py
git commit -m "refactor(omr): migrate diag.py and main.py to detect_fiducials_with_fallback"
```

---

## Task 9: Full validation run

- [ ] **Step 1: Run all unit tests**

```bash
cd omr-service
pytest tests/ -v
```

Expected: all tests pass. Note the total count.

- [ ] **Step 2: Run integration smoke tests**

```bash
cd omr-service
pytest tests/test_integration_fallback.py -v
```

Expected:
- `test_img5319_reaches_confidence_gate_not_fiducial_detection` — PASS
- `test_img4828crop_reaches_confidence_gate_not_fiducial_detection` — PASS
- `test_img4828_fails_at_page_detection` — PASS

- [ ] **Step 3: Run benchmark regression**

```bash
cd omr-service
python benchmark.py \
    --manifest benchmark_dataset/manifest.csv \
    --dataset benchmark_dataset \
    --out benchmark_results
cat benchmark_results/report.md
```

Pass criteria:
- `false_reject ≤ 13`
- `false_accept == 0`

- [ ] **Step 4: Run all-A regression**

Identify the all-A pen reference scan. If you are unsure which file it is, run:

```bash
cd omr-service
python diag.py
```

This auto-discovers the newest upload. Inspect the output — the all-A scan prints
`ACCEPT` with all 75 answers showing `A`.

Alternatively, process the known all-A scan file directly:

```bash
cd omr-service
python - <<'EOF'
import sys, os
sys.path.insert(0, ".")
from processor import process_image

# Replace with the known all-A scan path
PATH = "../uploads/omr/<uuid-dir>/<all-A-scan>.JPG"
if not os.path.exists(PATH):
    print("SKIP: all-A scan not found at", PATH)
else:
    with open(PATH, "rb") as f:
        result = process_image(f.read(), "all_A_regression")
    assert result.failed_stage is None, f"Expected accepted, got {result.failed_stage}"
    a_count = sum(1 for v in result.answers.values() if v == "A")
    assert a_count == 75, f"Expected 75 A answers, got {a_count}"
    print(f"PASS: all-A reads {a_count}/75 A answers, failed_stage=None")
EOF
```

Expected: `PASS: all-A reads 75/75 A answers, failed_stage=None`

- [ ] **Step 5: Run all-B regression**

```bash
cd omr-service
python - <<'EOF'
import sys, os
sys.path.insert(0, ".")
from processor import process_image

# Replace with the known all-B scan path
PATH = "../uploads/omr/<uuid-dir>/<all-B-scan>.JPG"
if not os.path.exists(PATH):
    print("SKIP: all-B scan not found at", PATH)
else:
    with open(PATH, "rb") as f:
        result = process_image(f.read(), "all_B_regression")
    assert result.failed_stage == "confidence_gate", (
        f"Expected confidence_gate, got {result.failed_stage}"
    )
    print(f"PASS: all-B correctly confidence-rejects, failed_stage={result.failed_stage}")
EOF
```

Expected: `PASS: all-B correctly confidence-rejects, failed_stage=confidence_gate`

- [ ] **Step 6: Verify no remaining raw detect_fiducials calls in the full codebase**

```bash
cd omr-service
grep -rn "detect_fiducials(" . --include="*.py" | grep -v "_with_fallback" | grep -v "def detect_fiducials"
```

Expected: only test files calling `detect_fiducials` directly (unit tests — intentional).
Zero production-code matches.

- [ ] **Step 7: Final commit**

```bash
git add omr-service/
git commit -m "$(cat <<'EOF'
feat(omr): fiducial page-corner fallback — full implementation

- detect_fiducials() is now a pure contour detector (corner-patch removed)
- FiducialResult carries warp provenance (source: fiducials | page_corners)
- detect_fiducials_with_fallback() owns fallback policy with perspective-
  correct inset compensation (INSET_X=70, INSET_Y=66 canonical px)
- processor.py and benchmark.py exercise the same page-detection path
- IMG_5319 and IMG_4828CROP now reach the confidence gate instead of
  failing at fiducial_detection

Closes: fiducial page-corner fallback slice
Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
EOF
)"
```

---

## Self-review against spec

| Spec section | Covered by task |
|---|---|
| §3 Architecture overview — four files, two symbols | Tasks 1–8 |
| §4 FiducialResult dataclass | Task 3 |
| §5 detect_fiducials() refactor Option B | Task 2 |
| §6 detect_fiducials_with_fallback wrapper | Task 4 |
| §7.1 Why inset compensation required | Task 6 (processor smoke test validates) |
| §7.2 Measured constants | Task 1 |
| §7.3 Perspective-correct homography implementation | Task 3 |
| §7.4 Empirical defaults, tuning criteria | Documented in constants.py comment (Task 1) |
| §8.1 processor Stage 2.5 local_page_corners | Task 6 Step 2 |
| §8.2 processor Stage 3 wrapper call | Task 6 Step 3 |
| §8.3 processor import update | Task 6 Step 1 |
| §8.4 SheetResult unchanged | No SheetResult change in any task ✓ |
| §9.1 _run_one_sheet update | Task 7 Steps 1–3 |
| §9.2 benchmark import update | Task 7 Step 1 |
| §9.3 SheetReportEntry.warp_source | Task 7 Step 4 |
| §9 warp_source in run_benchmark | Task 7 Step 5 |
| §9 warp_source in failure index Markdown | Task 7 Step 6 |
| §10 Corner-patch removed | Task 2 |
| §11 Caller inventory — processor | Task 6 |
| §11 Caller inventory — benchmark | Task 7 |
| §11 Caller inventory — diag.py | Task 8 Step 1 |
| §11 Caller inventory — main.py | Task 8 Step 2 |
| §11 Caller inventory — tests (keep direct) | Tasks 3–4 (new class added, existing kept) |
| §12 Pass_through non-eligibility | Task 7 (local_page_corners=None for pass_through) |
| §13 Known limitations / Non-goals | Documented in spec; no implementation action |
| §14.1 Smoke tests | Task 5 + Task 9 Steps 2 |
| §14.2 Benchmark regression | Task 9 Step 3 |
| §14.3 Unit tests | Tasks 3–4 |
| §15 Implementation checklist (all 12 items) | Tasks 1–8 map 1:1 |
