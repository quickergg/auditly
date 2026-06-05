# OMR Paper-First Detection Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a `detect_page` stage between validation and fiducial detection that locates the answer sheet via Otsu + contour + quadrilateral approximation, crops the image to the page bbox when needed, and hard-rejects scans without a clear page — restoring the image-is-page assumption that `detect_fiducials`'s area-filter scaling depends on, without modifying any existing pipeline code.

**Architecture:** A new `omr-service/page_detect.py` module produces a `PageDetection(action, corners, reason, metrics)` with three outcomes: `crop` (loosely-framed scan — bbox-crop the image), `pass_through` (page fills ≥90% of frame — no crop), or `reject` (no valid page found). `processor.py` consumes the result between Stage 2 and Stage 3. Five empirically-derived gate constants live in `constants.py`; specific reject reasons identify which gate fired; debug artifacts surface every detection's binary, overlay, and crop for diagnosis.

**Tech Stack:** Python 3.12, OpenCV (`cv2`), NumPy, pytest. The plan touches:
- `omr-service/constants.py` (add gates)
- `omr-service/page_detect.py` (new module)
- `omr-service/processor.py` (insert Stage 2.5)
- `omr-service/tests/test_page_detect.py` (new test file)
- `omr-service/tests/test_processor.py` (one new integration test)
- `src/app/(faculty)/faculty/exams/[examId]/roster/OmrUploadModal.tsx` (humanizeError)

**Spec reference:** `docs/superpowers/specs/2026-06-05-omr-paper-first-detection-design.md`.

**Working directory for all commands:** `K:\Capstone-Project\auditly-project\omr-service` unless stated otherwise.

---

## File Structure

- **Create `omr-service/page_detect.py`** — single-responsibility module owning:
  - `PageDetection` dataclass (the public return type)
  - `detect_page(img)` (public entry point)
  - `crop_to_page_bbox(img, corners)` (public crop helper, pure NumPy slice)
  - `_order_corners(quad)` (private corner canonicalisation)
  - `_measure_candidate(contour, image_area)` (private metrics computation + epsilon-cascade polygon approximation)
  - `_check_gates(metrics)` (private gate validation)
  - `render_page_overlay(img, detection)` (public, for debug artifacts)
- **Create `omr-service/tests/test_page_detect.py`** — unit tests for every public + private function, plus synthetic-image integration tests for each of the 3 outcomes.
- **Modify `omr-service/constants.py`** — add `PAGE_AREA_FRAC_MIN`, `PAGE_SHAPE_RATIO_MIN`, `PAGE_SHAPE_RATIO_MAX`, `PAGE_RECTANGULARITY_MIN`, `PAGE_PASS_THROUGH_FRAC_MIN` with provenance comments.
- **Modify `omr-service/processor.py`** — insert Stage 2.5 between line 178 (end of validate) and line 180 (start of fiducial detection); update line 181 to use the (possibly cropped) image.
- **Modify `omr-service/tests/test_processor.py`** — add `test_page_rejection_returns_error` integration test.
- **Modify `src/app/(faculty)/faculty/exams/[examId]/roster/OmrUploadModal.tsx`** — add `page_not_detected` → human-readable string mapping in `humanizeError`.

---

## Task 1: Add page-detection gate constants

Add the 5 named gates to `constants.py` first so the rest of the module can import them.

**Files:**
- Modify: `omr-service/constants.py`

- [ ] **Step 1: Find the insertion point**

Open `omr-service/constants.py` and locate the existing `# ── Confidence gate thresholds` block (around line 68). The new gates belong right after that block, before the OCR zones.

- [ ] **Step 2: Add the 5 gate constants**

Insert this block immediately after the line `CONF_SHARPNESS_MIN = 80.0` (or wherever the confidence-gate constants end):

```python
# ── Paper-first page detection ───────────────────────────────────────
# detect_page() in page_detect.py locates the answer sheet in the input
# image so that detect_fiducials() runs on an image whose dimensions
# approximate the page (its area-filter scaling assumes this). All five
# gates are INITIAL DEFAULTS derived from a small empirical sample
# (IMG_4828, IMG_4828CROP, IMG_5319, all-A pen, all-B pen reference).
# Tuning trigger: >= 2 valid scans failing the same gate.

# Smallest area fraction that can plausibly be a page. Rejects sub-15% noise.
PAGE_AREA_FRAC_MIN = 0.15

# minAreaRect short/long side ratio gate. Letter portrait is 0.773.
# Observed range across the 5-scan sample: 0.743-0.799 (Letter +/- ~5%).
# Tightening below 0.70/above 0.82 would reject phones (0.46), credit cards
# (0.63), and most non-page rectangular objects.
PAGE_SHAPE_RATIO_MIN = 0.70
PAGE_SHAPE_RATIO_MAX = 0.82

# Rectangularity = contour_area / minAreaRect_area. Clean rectangles hit
# 0.92+; the IMG_4828 page+glare merge hit 0.80 (concave bite between page
# and glare blob). 0.90 cleanly separates them.
PAGE_RECTANGULARITY_MIN = 0.90

# Above this area fraction the page already fills the frame and the
# existing pipeline works without cropping. Conservative starting point;
# real safe-boundary lies somewhere in the 67-92% data gap. Bias when
# tuning: prefer LOWER (more cropping) once we have data in that range.
PAGE_PASS_THROUGH_FRAC_MIN = 0.90
```

- [ ] **Step 3: Verify imports still work**

Run: `python -c "from constants import PAGE_AREA_FRAC_MIN, PAGE_SHAPE_RATIO_MIN, PAGE_SHAPE_RATIO_MAX, PAGE_RECTANGULARITY_MIN, PAGE_PASS_THROUGH_FRAC_MIN; print('ok', PAGE_PASS_THROUGH_FRAC_MIN)"`

Expected: prints `ok 0.9`.

- [ ] **Step 4: Run existing test suite to confirm no regression**

Run: `python -m pytest tests/ -q`
Expected: All existing tests still pass (these constants aren't used yet by anything).

- [ ] **Step 5: Commit**

```bash
git add omr-service/constants.py
git commit -m "feat(omr): add named page-detection gate constants"
```

---

## Task 2: PageDetection dataclass + crop_to_page_bbox

The simplest pure pieces — data structure and the NumPy crop helper.

**Files:**
- Create: `omr-service/page_detect.py`
- Create: `omr-service/tests/test_page_detect.py`

- [ ] **Step 1: Write failing tests**

Create `omr-service/tests/test_page_detect.py`:

```python
import numpy as np
import pytest
from page_detect import PageDetection, crop_to_page_bbox


class TestPageDetectionDataclass:
    def test_construct_with_all_fields(self):
        d = PageDetection(action="crop", corners=[(0,0),(10,0),(10,10),(0,10)],
                          reason="ok", metrics={"area_fraction": 0.5})
        assert d.action == "crop"
        assert d.corners == [(0,0),(10,0),(10,10),(0,10)]
        assert d.reason == "ok"
        assert d.metrics["area_fraction"] == 0.5

    def test_action_must_be_known(self):
        # The class accepts any string; documentation is the constraint.
        # This test just confirms each known action is constructable.
        for act in ("crop", "pass_through", "reject"):
            d = PageDetection(action=act, corners=None, reason="x", metrics={})
            assert d.action == act


class TestCropToPageBbox:
    def test_axis_aligned_rectangle(self):
        img = np.arange(100 * 100, dtype=np.uint8).reshape(100, 100)
        corners = [(10, 20), (60, 20), (60, 70), (10, 70)]
        out = crop_to_page_bbox(img, corners)
        # bbox is x:10..60, y:20..70 -> shape (51, 51)
        assert out.shape == (51, 51)
        # First pixel of output should be img[20, 10]
        assert out[0, 0] == img[20, 10]

    def test_rotated_quad_uses_axis_aligned_bbox(self):
        img = np.zeros((100, 100, 3), dtype=np.uint8)
        # Diamond-shaped quad
        corners = [(50, 10), (90, 50), (50, 90), (10, 50)]
        out = crop_to_page_bbox(img, corners)
        # bbox is x:10..90, y:10..90 -> shape (81, 81, 3)
        assert out.shape == (81, 81, 3)

    def test_returns_view_or_copy_independent_of_caller_mutation(self):
        img = np.ones((50, 50), dtype=np.uint8) * 100
        corners = [(0, 0), (20, 0), (20, 20), (0, 20)]
        out = crop_to_page_bbox(img, corners)
        assert out.shape == (21, 21)
        # Mutating out should not affect img outside the slice (or if it's
        # a view, mutations are confined to the sliced region).
        out[0, 0] = 50
        assert img[0, 0] in (50, 100)   # either way, contract holds
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `python -m pytest tests/test_page_detect.py -q`
Expected: FAIL with `ModuleNotFoundError: No module named 'page_detect'`.

- [ ] **Step 3: Create the module with minimal implementation**

Create `omr-service/page_detect.py`:

```python
"""
Paper-first page detection.

See docs/superpowers/specs/2026-06-05-omr-paper-first-detection-design.md
"""
from dataclasses import dataclass, field
from typing import Optional

import numpy as np


@dataclass
class PageDetection:
    """Result of detect_page().

    action: one of 'crop', 'pass_through', 'reject'.
    corners: [TL, TR, BR, BL] page corners when action='crop'; None otherwise.
    reason: 'ok' on success, or a specific reject reason
            ('no_quadrilateral', 'quad_not_convex', 'region_too_small',
             'aspect_implausible', 'not_rectangular_enough', etc.).
    metrics: observed values for the chosen / best-rejected candidate
             (area_fraction, vertex_count, shape_ratio, rectangularity).
    """
    action: str
    corners: Optional[list]
    reason: str
    metrics: dict = field(default_factory=dict)


def crop_to_page_bbox(img: np.ndarray, corners: list) -> np.ndarray:
    """Slice the image to the axis-aligned bounding box of the 4 corners.

    Pure NumPy slice — no warping, no interpolation. The cropped image's
    dimensions correspond to the page's pixel dimensions, restoring the
    image-is-page assumption that detect_fiducials() depends on.
    """
    xs = [c[0] for c in corners]
    ys = [c[1] for c in corners]
    x_min, x_max = min(xs), max(xs)
    y_min, y_max = min(ys), max(ys)
    return img[y_min:y_max + 1, x_min:x_max + 1]
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `python -m pytest tests/test_page_detect.py -q`
Expected: PASS (5 passed).

- [ ] **Step 5: Commit**

```bash
git add omr-service/page_detect.py omr-service/tests/test_page_detect.py
git commit -m "feat(omr): PageDetection dataclass + bbox crop helper"
```

---

## Task 3: Corner ordering helper (`_order_corners`)

Pure function. Takes 4 vertices in arbitrary rotational order, returns them in canonical [TL, TR, BR, BL] order.

**Files:**
- Modify: `omr-service/page_detect.py`
- Modify: `omr-service/tests/test_page_detect.py`

- [ ] **Step 1: Write failing tests**

Append to `omr-service/tests/test_page_detect.py`:

```python
from page_detect import _order_corners


class TestOrderCorners:
    def test_axis_aligned_rectangle_already_in_order(self):
        pts = [(10, 10), (90, 10), (90, 60), (10, 60)]  # TL TR BR BL already
        out = _order_corners(pts)
        assert out == [(10, 10), (90, 10), (90, 60), (10, 60)]

    def test_axis_aligned_rectangle_starting_at_BR(self):
        pts = [(90, 60), (10, 60), (10, 10), (90, 10)]  # rotated start
        out = _order_corners(pts)
        assert out == [(10, 10), (90, 10), (90, 60), (10, 60)]

    def test_axis_aligned_rectangle_reverse_winding(self):
        # CCW order starting from TL: TL, BL, BR, TR
        pts = [(10, 10), (10, 60), (90, 60), (90, 10)]
        out = _order_corners(pts)
        assert out == [(10, 10), (90, 10), (90, 60), (10, 60)]

    def test_rotated_diamond_orders_by_sum_and_diff(self):
        # 45-deg-rotated square; convention: smallest x+y = TL, largest = BR,
        # max x-y = TR, min x-y = BL.
        pts = [(50, 10), (90, 50), (50, 90), (10, 50)]
        tl, tr, br, bl = _order_corners(pts)
        assert tl == (50, 10)   # smallest x+y
        assert br == (50, 90)   # largest x+y
        assert tr == (90, 50)   # largest x-y
        assert bl == (10, 50)   # smallest x-y
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `python -m pytest tests/test_page_detect.py::TestOrderCorners -q`
Expected: FAIL with `ImportError: cannot import name '_order_corners'`.

- [ ] **Step 3: Implement `_order_corners`**

Append to `omr-service/page_detect.py`:

```python
def _order_corners(pts) -> list[tuple[int, int]]:
    """Reorder 4 vertices into canonical [TL, TR, BR, BL].

    TL = argmin(x+y) ; BR = argmax(x+y)
    TR = argmax(x-y) ; BL = argmin(x-y)

    Robust for any rotation up to ~45 degrees. `pts` may be a list of
    (x, y) tuples or an iterable of length-2 sequences.
    """
    pts = [(int(p[0]), int(p[1])) for p in pts]
    sums = [(p[0] + p[1], p) for p in pts]
    diffs = [(p[0] - p[1], p) for p in pts]
    tl = min(sums)[1]
    br = max(sums)[1]
    tr = max(diffs)[1]
    bl = min(diffs)[1]
    return [tl, tr, br, bl]
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `python -m pytest tests/test_page_detect.py::TestOrderCorners -q`
Expected: PASS (4 passed).

- [ ] **Step 5: Commit**

```bash
git add omr-service/page_detect.py omr-service/tests/test_page_detect.py
git commit -m "feat(omr): _order_corners canonicalisation helper"
```

---

## Task 4: `_measure_candidate` — compute candidate metrics

Pure function. Takes a single contour and image area; computes all the metrics + epsilon-cascade polygon approximation.

**Files:**
- Modify: `omr-service/page_detect.py`
- Modify: `omr-service/tests/test_page_detect.py`

- [ ] **Step 1: Write failing tests**

Append to `omr-service/tests/test_page_detect.py`:

```python
import cv2
from page_detect import _measure_candidate


def _rect_contour(x, y, w, h):
    """Build an OpenCV contour for an axis-aligned rectangle."""
    return np.array([
        [[x, y]], [[x + w, y]], [[x + w, y + h]], [[x, y + h]]
    ], dtype=np.int32)


class TestMeasureCandidate:
    def test_clean_rectangle_yields_full_metrics(self):
        cnt = _rect_contour(100, 200, 800, 1050)  # Letter ~0.762
        m = _measure_candidate(cnt, image_area=1000 * 1500)
        assert m.area_fraction == pytest.approx(800 * 1050 / (1000 * 1500), abs=0.01)
        assert m.vertex_count == 4
        assert m.is_convex is True
        assert m.shape_ratio == pytest.approx(800 / 1050, abs=0.01)
        assert m.rectangularity == pytest.approx(1.0, abs=0.02)
        assert m.approx is not None
        assert len(m.approx) == 4

    def test_circle_contour_has_no_quadrilateral(self):
        # Approximating a circle with polyDP gives many vertices regardless
        # of epsilon. _measure_candidate should record vertex_count > 4 and
        # approx=None.
        cnt = []
        for theta in np.linspace(0, 2 * np.pi, 64, endpoint=False):
            x = int(500 + 200 * np.cos(theta))
            y = int(500 + 200 * np.sin(theta))
            cnt.append([[x, y]])
        cnt = np.array(cnt, dtype=np.int32)
        m = _measure_candidate(cnt, image_area=1000 * 1000)
        assert m.vertex_count != 4 or m.approx is None
        # A circle of radius 200 in a 1000x1000 -> area ~ pi*200^2 = 125664
        assert m.area_fraction == pytest.approx(np.pi * 200 * 200 / 1000000, abs=0.02)
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `python -m pytest tests/test_page_detect.py::TestMeasureCandidate -q`
Expected: FAIL with `ImportError: cannot import name '_measure_candidate'`.

- [ ] **Step 3: Implement `_measure_candidate` + its return type**

Add at the top of `omr-service/page_detect.py` (after the existing imports):

```python
import cv2
```

Then append below `_order_corners`:

```python
@dataclass
class _CandidateMetrics:
    """Internal: computed properties of a single candidate contour."""
    area_fraction: float
    vertex_count: int
    is_convex: bool
    shape_ratio: float        # minAreaRect short/long side ratio
    rectangularity: float     # contour_area / minAreaRect_area
    approx: Optional[np.ndarray]  # 4-vertex polygon if found, else None


_EPSILON_CASCADE = (0.02, 0.03, 0.04)


def _measure_candidate(contour, image_area: float) -> _CandidateMetrics:
    """Compute the full metrics dict for one contour. Pure function.

    The epsilon cascade tries successively looser polyDP approximations
    so real scans whose edges have small kinks still yield a 4-vertex
    polygon. Vertex_count records the FIRST attempt (eps=0.02) result for
    diagnostic logging even when no eps produces 4 vertices.
    """
    area = cv2.contourArea(contour)
    perimeter = cv2.arcLength(contour, True)

    # First attempt for vertex_count reporting
    first_approx = cv2.approxPolyDP(contour, _EPSILON_CASCADE[0] * perimeter, True)
    vertex_count = len(first_approx)

    # Epsilon cascade: pick the loosest eps that yields exactly 4 convex vertices
    approx: Optional[np.ndarray] = None
    is_convex = False
    for eps_frac in _EPSILON_CASCADE:
        cand = cv2.approxPolyDP(contour, eps_frac * perimeter, True)
        if len(cand) == 4 and cv2.isContourConvex(cand):
            approx = cand
            is_convex = True
            break

    # minAreaRect: rotation-invariant tightest bounding rectangle
    rect = cv2.minAreaRect(contour)
    (_, _), (rw, rh), _ = rect
    if min(rw, rh) > 0:
        shape_ratio = float(min(rw, rh) / max(rw, rh))
        rect_area = float(rw * rh)
        rectangularity = float(area / rect_area) if rect_area > 0 else 0.0
    else:
        shape_ratio = 0.0
        rectangularity = 0.0

    return _CandidateMetrics(
        area_fraction=float(area / image_area) if image_area > 0 else 0.0,
        vertex_count=vertex_count,
        is_convex=is_convex,
        shape_ratio=shape_ratio,
        rectangularity=rectangularity,
        approx=approx,
    )
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `python -m pytest tests/test_page_detect.py::TestMeasureCandidate -q`
Expected: PASS (2 passed).

- [ ] **Step 5: Commit**

```bash
git add omr-service/page_detect.py omr-service/tests/test_page_detect.py
git commit -m "feat(omr): _measure_candidate metrics with epsilon cascade"
```

---

## Task 5: `_check_gates` — apply validation gates

Pure function. Takes a `_CandidateMetrics`, applies all 5 gates, returns `(passed, reason)`.

**Files:**
- Modify: `omr-service/page_detect.py`
- Modify: `omr-service/tests/test_page_detect.py`

- [ ] **Step 1: Write failing tests**

Append to `omr-service/tests/test_page_detect.py`:

```python
from page_detect import _check_gates, _CandidateMetrics


def _good_metrics(**overrides):
    base = dict(
        area_fraction=0.5, vertex_count=4, is_convex=True,
        shape_ratio=0.77, rectangularity=0.95, approx=np.zeros((4, 1, 2), np.int32),
    )
    base.update(overrides)
    return _CandidateMetrics(**base)


class TestCheckGates:
    def test_all_gates_pass(self):
        passed, reason = _check_gates(_good_metrics())
        assert passed is True
        assert reason == "ok"

    def test_region_too_small(self):
        passed, reason = _check_gates(_good_metrics(area_fraction=0.05))
        assert passed is False
        assert reason == "region_too_small"

    def test_no_quadrilateral(self):
        passed, reason = _check_gates(_good_metrics(approx=None, vertex_count=6))
        assert passed is False
        assert reason == "no_quadrilateral"

    def test_quad_not_convex(self):
        # vertex_count is 4 but approx is None means convexity failed earlier.
        # Test the convexity path explicitly with is_convex=False.
        passed, reason = _check_gates(_good_metrics(
            approx=np.zeros((4, 1, 2), np.int32), is_convex=False, vertex_count=4))
        assert passed is False
        assert reason == "quad_not_convex"

    def test_aspect_too_low(self):
        passed, reason = _check_gates(_good_metrics(shape_ratio=0.60))
        assert passed is False
        assert reason == "aspect_implausible"

    def test_aspect_too_high(self):
        passed, reason = _check_gates(_good_metrics(shape_ratio=0.90))
        assert passed is False
        assert reason == "aspect_implausible"

    def test_not_rectangular_enough(self):
        passed, reason = _check_gates(_good_metrics(rectangularity=0.80))
        assert passed is False
        assert reason == "not_rectangular_enough"
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `python -m pytest tests/test_page_detect.py::TestCheckGates -q`
Expected: FAIL with `ImportError: cannot import name '_check_gates'`.

- [ ] **Step 3: Implement `_check_gates`**

Append to `omr-service/page_detect.py`:

```python
from constants import (
    PAGE_AREA_FRAC_MIN,
    PAGE_SHAPE_RATIO_MIN, PAGE_SHAPE_RATIO_MAX,
    PAGE_RECTANGULARITY_MIN,
)


def _check_gates(m: _CandidateMetrics) -> tuple[bool, str]:
    """Apply all five page-detection gates to a candidate's metrics.

    Returns (True, 'ok') if every gate passes; otherwise (False, reason)
    where reason is one of the specific gate-failure codes. Gates are
    evaluated in a stable order so the same failing input always reports
    the same reason.
    """
    if m.area_fraction < PAGE_AREA_FRAC_MIN:
        return False, "region_too_small"
    if m.approx is None:
        return False, "no_quadrilateral"
    if not m.is_convex:
        return False, "quad_not_convex"
    if not (PAGE_SHAPE_RATIO_MIN <= m.shape_ratio <= PAGE_SHAPE_RATIO_MAX):
        return False, "aspect_implausible"
    if m.rectangularity < PAGE_RECTANGULARITY_MIN:
        return False, "not_rectangular_enough"
    return True, "ok"
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `python -m pytest tests/test_page_detect.py::TestCheckGates -q`
Expected: PASS (7 passed).

- [ ] **Step 5: Commit**

```bash
git add omr-service/page_detect.py omr-service/tests/test_page_detect.py
git commit -m "feat(omr): _check_gates page-detection validation"
```

---

## Task 6: `detect_page` — main orchestrator

Combines preprocessing, Otsu, contour iteration, gate checking, and the crop/pass_through/reject decision.

**Files:**
- Modify: `omr-service/page_detect.py`
- Modify: `omr-service/tests/test_page_detect.py`

- [ ] **Step 1: Write failing tests**

Append to `omr-service/tests/test_page_detect.py`:

```python
from page_detect import detect_page


def _white_rect_on_dark(img_w, img_h, page_x, page_y, page_w, page_h, bg=30):
    """Build a BGR image: dark background with a single white rectangle."""
    img = np.full((img_h, img_w, 3), bg, np.uint8)
    img[page_y:page_y + page_h, page_x:page_x + page_w] = 255
    return img


class TestDetectPage:
    def test_loosely_framed_page_returns_crop(self):
        # 3000x4000 image, page is 1800x2350 centered: covers ~35% of image.
        img = _white_rect_on_dark(3000, 4000, 600, 825, 1800, 2350)
        d = detect_page(img)
        assert d.action == "crop"
        assert d.corners is not None
        assert len(d.corners) == 4
        assert d.reason == "ok"
        # TL corner near (600, 825)
        tl = d.corners[0]
        assert abs(tl[0] - 600) < 10 and abs(tl[1] - 825) < 10

    def test_tightly_framed_page_returns_pass_through(self):
        # Page covers ~96% of frame.
        img = _white_rect_on_dark(2400, 3120, 30, 30, 2340, 3060)
        d = detect_page(img)
        assert d.action == "pass_through"
        assert d.corners is None
        assert d.reason == "ok"

    def test_no_quadrilateral_returns_reject(self):
        # Big white CIRCLE on dark background -> not a quad.
        img = np.full((2000, 2000, 3), 30, np.uint8)
        cv2.circle(img, (1000, 1000), 600, (255, 255, 255), -1)
        d = detect_page(img)
        assert d.action == "reject"
        assert d.corners is None
        # Reason can be no_quadrilateral OR not_rectangular_enough since a
        # circle's bounding rect contains a lot of empty corners.
        assert d.reason in ("no_quadrilateral", "not_rectangular_enough")

    def test_implausible_aspect_returns_reject(self):
        # Very narrow rectangle (e.g. credit-card aspect 0.6).
        img = _white_rect_on_dark(3000, 4000, 400, 1500, 2200, 1320)
        d = detect_page(img)
        assert d.action == "reject"
        # Either aspect or rectangularity, depending on contour fitting
        assert d.reason in ("aspect_implausible", "not_rectangular_enough")

    def test_metrics_populated_on_success(self):
        img = _white_rect_on_dark(3000, 4000, 600, 825, 1800, 2350)
        d = detect_page(img)
        assert "area_fraction" in d.metrics
        assert "shape_ratio" in d.metrics
        assert "rectangularity" in d.metrics
        assert "vertex_count" in d.metrics
        assert 0.30 < d.metrics["area_fraction"] < 0.40

    def test_metrics_populated_on_reject(self):
        img = np.full((1000, 1000, 3), 128, np.uint8)  # uniform image
        d = detect_page(img)
        assert d.action == "reject"
        assert isinstance(d.metrics, dict)
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `python -m pytest tests/test_page_detect.py::TestDetectPage -q`
Expected: FAIL with `ImportError: cannot import name 'detect_page'`.

- [ ] **Step 3: Implement `detect_page`**

Add at the top of `omr-service/page_detect.py` (with the other constant imports):

```python
from constants import PAGE_PASS_THROUGH_FRAC_MIN
```

Then append at the bottom of the file:

```python
def _metrics_to_dict(m: _CandidateMetrics) -> dict:
    return {
        "area_fraction": round(m.area_fraction, 4),
        "vertex_count": m.vertex_count,
        "is_convex": m.is_convex,
        "shape_ratio": round(m.shape_ratio, 4),
        "rectangularity": round(m.rectangularity, 4),
    }


def detect_page(img: np.ndarray) -> PageDetection:
    """Locate the answer sheet in `img` and decide crop / pass_through / reject.

    Algorithm (see spec for full rationale):
      1. Convert to grayscale + light Gaussian blur (noise suppression).
      2. Otsu auto-threshold.
      3. External contours, sorted largest to smallest.
      4. For each contour: measure metrics + try epsilon-cascade quad
         approximation; check the five gates; if passed, decide pass_through
         vs crop based on area_fraction.
      5. If no contour passes, return reject with the highest-area
         candidate's specific failure reason.
    """
    h, w = img.shape[:2]
    image_area = float(h * w)

    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY) if img.ndim == 3 else img
    blurred = cv2.GaussianBlur(gray, (5, 5), 0)
    _, binary = cv2.threshold(blurred, 0, 255,
                              cv2.THRESH_BINARY | cv2.THRESH_OTSU)
    contours, _ = cv2.findContours(binary, cv2.RETR_EXTERNAL,
                                   cv2.CHAIN_APPROX_SIMPLE)

    if not contours:
        return PageDetection("reject", None, "no_contours_found", {})

    # Sort largest-first; iterate until a candidate passes all gates.
    sorted_contours = sorted(contours, key=cv2.contourArea, reverse=True)
    best_failed_metrics: Optional[_CandidateMetrics] = None
    best_failed_reason = "no_candidate_above_min_area"

    for c in sorted_contours:
        m = _measure_candidate(c, image_area)
        if m.area_fraction < PAGE_AREA_FRAC_MIN:
            # All remaining contours are even smaller; stop iterating.
            break

        passed, reason = _check_gates(m)
        if passed:
            corners = _order_corners(m.approx.reshape(-1, 2).tolist())
            metrics = _metrics_to_dict(m)
            if m.area_fraction > PAGE_PASS_THROUGH_FRAC_MIN:
                return PageDetection("pass_through", None, "ok", metrics)
            return PageDetection("crop", corners, "ok", metrics)

        # Track the highest-area failure for the reject reason.
        if best_failed_metrics is None:
            best_failed_metrics = m
            best_failed_reason = reason

    metrics = _metrics_to_dict(best_failed_metrics) if best_failed_metrics else {}
    return PageDetection("reject", None, best_failed_reason, metrics)
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `python -m pytest tests/test_page_detect.py::TestDetectPage -q`
Expected: PASS (6 passed).

- [ ] **Step 5: Run the entire test file**

Run: `python -m pytest tests/test_page_detect.py -q`
Expected: PASS (24 passed: 2 dataclass + 3 crop + 4 ordering + 2 measure + 7 gates + 6 detect_page).

- [ ] **Step 6: Commit**

```bash
git add omr-service/page_detect.py omr-service/tests/test_page_detect.py
git commit -m "feat(omr): detect_page orchestrator with crop/pass_through/reject"
```

---

## Task 7: Debug-artifact overlay rendering

`render_page_overlay(img, detection)` produces the `02b_page_overlay.jpg` artifact: the original image with the detected quad drawn in green, corners labelled, and the metrics text-overlaid.

**Files:**
- Modify: `omr-service/page_detect.py`
- Modify: `omr-service/tests/test_page_detect.py`

- [ ] **Step 1: Write failing test**

Append to `omr-service/tests/test_page_detect.py`:

```python
from page_detect import render_page_overlay


class TestRenderPageOverlay:
    def test_overlay_returns_image_of_same_shape(self):
        img = np.full((400, 300, 3), 200, np.uint8)
        det = PageDetection(action="crop",
                            corners=[(50, 60), (250, 60), (250, 340), (50, 340)],
                            reason="ok",
                            metrics={"area_fraction": 0.5, "shape_ratio": 0.77,
                                     "rectangularity": 0.95, "vertex_count": 4})
        overlay = render_page_overlay(img, det)
        assert overlay.shape == img.shape
        # Original should not be mutated
        assert img[0, 0, 0] == 200

    def test_overlay_for_reject_still_renders(self):
        img = np.full((400, 300, 3), 200, np.uint8)
        det = PageDetection(action="reject", corners=None,
                            reason="not_rectangular_enough",
                            metrics={"area_fraction": 0.6, "shape_ratio": 0.80,
                                     "rectangularity": 0.75, "vertex_count": 4})
        overlay = render_page_overlay(img, det)
        assert overlay.shape == img.shape

    def test_overlay_handles_grayscale_input(self):
        img = np.full((400, 300), 200, np.uint8)
        det = PageDetection(action="pass_through", corners=None,
                            reason="ok",
                            metrics={"area_fraction": 0.95})
        overlay = render_page_overlay(img, det)
        # Output is BGR (3 channels) so it can be written as JPEG with color text
        assert overlay.shape == (400, 300, 3)
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `python -m pytest tests/test_page_detect.py::TestRenderPageOverlay -q`
Expected: FAIL with `ImportError: cannot import name 'render_page_overlay'`.

- [ ] **Step 3: Implement `render_page_overlay`**

Append to `omr-service/page_detect.py`:

```python
def render_page_overlay(img: np.ndarray, det: PageDetection) -> np.ndarray:
    """Render a debug overlay showing the detected quad + metrics.

    Used by processor.py when DEBUG_OMR=1 is set. Returns a BGR copy
    of `img` with the page polygon drawn (green if action!='reject',
    red otherwise), corners labelled TL/TR/BR/BL, and the metrics dict
    text-overlaid at the top-left so the debug image is self-explanatory
    without needing to consult logs.
    """
    if img.ndim == 2:
        overlay = cv2.cvtColor(img, cv2.COLOR_GRAY2BGR)
    else:
        overlay = img.copy()

    color = (0, 200, 0) if det.action != "reject" else (0, 0, 220)

    if det.corners is not None:
        pts = np.array(det.corners, dtype=np.int32)
        cv2.polylines(overlay, [pts], isClosed=True, color=color, thickness=4)
        labels = ("TL", "TR", "BR", "BL")
        for (x, y), label in zip(det.corners, labels):
            cv2.circle(overlay, (int(x), int(y)), 12, color, -1)
            cv2.putText(overlay, label, (int(x) + 14, int(y) - 8),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.9, color, 2, cv2.LINE_AA)

    # Metrics text block at the top-left
    h = overlay.shape[0]
    text_lines = [f"action={det.action}", f"reason={det.reason}"]
    for k in ("area_fraction", "shape_ratio", "rectangularity", "vertex_count"):
        if k in det.metrics:
            text_lines.append(f"{k}={det.metrics[k]}")
    y0 = max(40, h // 40)
    for i, line in enumerate(text_lines):
        cv2.putText(overlay, line, (20, y0 + i * 32),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0, 0, 0), 4, cv2.LINE_AA)
        cv2.putText(overlay, line, (20, y0 + i * 32),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.8, color, 2, cv2.LINE_AA)
    return overlay
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `python -m pytest tests/test_page_detect.py::TestRenderPageOverlay -q`
Expected: PASS (3 passed).

- [ ] **Step 5: Commit**

```bash
git add omr-service/page_detect.py omr-service/tests/test_page_detect.py
git commit -m "feat(omr): render_page_overlay debug artifact"
```

---

## Task 8: Wire detect_page into `processor.py`

Insert Stage 2.5 between validation (line 178) and fiducial detection (line 180); have fiducial detection consume the (possibly cropped) image.

**Files:**
- Modify: `omr-service/processor.py`
- Modify: `omr-service/tests/test_processor.py`

- [ ] **Step 1: Add integration test FIRST (TDD)**

Append to `omr-service/tests/test_processor.py`:

```python
def test_page_rejection_returns_specific_error():
    """A scan with no rectangular bright region should be rejected at the
    page-detection stage with a specific reason."""
    import cv2 as _cv2
    # A noisy uniform image; no quadrilateral page-shape present.
    img = np.full((2000, 2000, 3), 128, np.uint8)
    # Add noise so it's not a perfect uniform color
    img = img + np.random.randint(-20, 21, img.shape, dtype=np.int16).astype(np.uint8)
    _, buf = _cv2.imencode(".jpg", img.astype(np.uint8))
    result = process_image(buf.tobytes())
    assert result.failed_stage == "page_detection"
    assert result.processing_error.startswith("page_not_detected:")


def test_synthetic_sheet_passes_page_detection():
    """The existing make_synthetic_sheet_bytes generator produces a tightly
    framed sheet; page detection should choose pass_through and the rest
    of the pipeline should still answer 75 questions."""
    img_bytes = make_synthetic_sheet_bytes()
    result = process_image(img_bytes)
    # The fixture's sheet is tightly framed -> pass_through. Fiducial
    # detection then runs on the full image as before. We don't assert any
    # specific answer here, just that the pipeline progressed past the
    # page-detection stage.
    assert result.failed_stage != "page_detection"
    assert len(result.answers) == 75
```

- [ ] **Step 2: Run new tests to verify they fail**

Run: `python -m pytest tests/test_processor.py::test_page_rejection_returns_specific_error tests/test_processor.py::test_synthetic_sheet_passes_page_detection -q`
Expected: FAIL (both — `processor` doesn't run page detection yet, so the rejection test sees a different error, and the pass-through test depends on the new stage running cleanly).

- [ ] **Step 3: Update processor.py imports**

Open `omr-service/processor.py`. Find the existing import block (around lines 16-30) and add:

```python
from page_detect import detect_page, crop_to_page_bbox, render_page_overlay
```

Place it immediately after the existing `from fiducial import detect_fiducials, warp_to_canonical` line.

- [ ] **Step 4: Insert Stage 2.5 between validation and fiducial detection**

In `omr-service/processor.py`, find the existing Stage 3 header (around line 180):

```python
        # ── Stage 3: Fiducial detection ──────────────────────────────────
        corners = detect_fiducials(img)
```

Replace those two lines with:

```python
        # ── Stage 2.5: Page detection ────────────────────────────────────
        page = detect_page(img)
        logger.info(
            "[%s] page — action=%s reason=%s metrics=%s",
            tag, page.action, page.reason, page.metrics,
        )
        if DEBUG_OMR:
            # Recompute the Otsu binary so the spec's 02a_page_binary
            # artifact matches exactly what detect_page saw. Tiny duplication;
            # confined to the DEBUG path; keeps detect_page pure (no I/O).
            _dbg_gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY) if img.ndim == 3 else img
            _dbg_blur = cv2.GaussianBlur(_dbg_gray, (5, 5), 0)
            _, _dbg_binary = cv2.threshold(_dbg_blur, 0, 255,
                                           cv2.THRESH_BINARY | cv2.THRESH_OTSU)
            _save_artifact("02a_page_binary", _dbg_binary, tag)
            _save_artifact("02b_page_overlay", render_page_overlay(img, page), tag)

        if page.action == "reject":
            logger.error("[%s] page detection FAILED — %s", tag, page.reason)
            return SheetResult(
                processing_error=f"page_not_detected: {page.reason}",
                failed_stage="page_detection",
            )

        if page.action == "crop":
            img_for_fiducial = crop_to_page_bbox(img, page.corners)
            if DEBUG_OMR:
                _save_artifact("02c_page_cropped", img_for_fiducial, tag)
        else:
            img_for_fiducial = img

        # ── Stage 3: Fiducial detection ──────────────────────────────────
        corners = detect_fiducials(img_for_fiducial)
```

- [ ] **Step 5: Update the rest of the Stage 3 block to use `img_for_fiducial`**

Continue reading from where Stage 3 begins. The subsequent block (lines ~182-200) currently calls `cv2.cvtColor(img, ...)` and `_save_artifact("03_binary_no_fiducials", binary, tag)`. Update these references **only inside Stage 3** so they use `img_for_fiducial` instead of `img`. Concretely, find the existing block:

```python
        corners = detect_fiducials(img)
        if corners is None:
            logger.error("[%s] fiducial FAILED — could not detect 4 corner markers", tag)
            gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
            _, binary = cv2.threshold(gray, BINARIZE_THRESHOLD, 255, cv2.THRESH_BINARY_INV)
            _save_artifact("03_binary_no_fiducials", binary, tag)
            return SheetResult(
                processing_error="no_fiducials: could not detect 4 corner markers",
                failed_stage="fiducial_detection",
            )
```

(This is the block *after* the new Stage 2.5 insertion.) Replace `img` with `img_for_fiducial` on every line **inside this block only**:

```python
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
```

Then find the next stage (Stage 4: Perspective warp) — it also currently uses `img`. Update it similarly:

```python
        # ── Stage 4: Perspective warp ────────────────────────────────────
        warped = warp_to_canonical(img_for_fiducial, corners)
```

**Do NOT touch any references to `img` outside Stages 3 and 4** — Stage 1 (decode) and Stage 2 (validate) still operate on the original full image.

- [ ] **Step 6: Run all processor tests**

Run: `python -m pytest tests/test_processor.py -q`
Expected: PASS — including the two new tests added in Step 1.

- [ ] **Step 7: Run the entire test suite**

Run: `python -m pytest tests/ -q`
Expected: All tests pass.

- [ ] **Step 8: Commit**

```bash
git add omr-service/processor.py omr-service/tests/test_processor.py
git commit -m "feat(omr): wire detect_page Stage 2.5 into processor"
```

---

## Task 9: UI humanizeError mapping

Add the `page_not_detected` error code to the frontend's error-humanization map.

**Files:**
- Modify: `src/app/(faculty)/faculty/exams/[examId]/roster/OmrUploadModal.tsx`

- [ ] **Step 1: Find the existing humanizeError function**

Open `src/app/(faculty)/faculty/exams/[examId]/roster/OmrUploadModal.tsx` and locate the `humanizeError` function (around line 31-48). The existing structure looks like:

```tsx
function humanizeError(code: string): string {
  if (code.startsWith("low_ocr_confidence:")) {
    // ...
  }
  if (code.startsWith("no_fiducials"))  return "Corner markers not detected";
  if (code.startsWith("grid_detection_failed")) return "...";
  if (code.startsWith("confidence_gate")) return "...";
  if (code.startsWith("decode_failed")) return "Image unreadable";
  // ...
}
```

- [ ] **Step 2: Add the new mapping**

In the function body, insert this line immediately after the `no_fiducials` mapping (i.e., before `grid_detection_failed`):

```tsx
  if (code.startsWith("page_not_detected")) return "Cannot locate the answer sheet — place it on a contrasting background, fully in frame, with no glare.";
```

- [ ] **Step 3: Type-check**

Run (from repo root `K:\Capstone-Project\auditly-project`): `npx tsc --noEmit`
Expected: no new errors.

- [ ] **Step 4: Commit**

```bash
git add "src/app/(faculty)/faculty/exams/[examId]/roster/OmrUploadModal.tsx"
git commit -m "feat(omr): humanize page_not_detected error in upload modal"
```

---

## Task 10: Real-scan acceptance verification

Run the full pipeline against the 5 reference scans from the spec's validation table and confirm each behaves as predicted.

**Files:** verification only (no commits unless something needs adjustment).

- [ ] **Step 1: Find the 5 reference scans**

From `omr-service`:
```bash
ls benchmark_dataset/IMG_4828.JPG benchmark_dataset/IMG_4828CROP.JPG benchmark_dataset/IMG_5319.JPG ../uploads/omr/cmpfoyt430001cgxc3ae8yd2m/5fffe4cc-32a0-4dc1-a3ed-0f356b9905be.JPG ../uploads/omr/cmpfoyt430001cgxc3ae8yd2m/b6ed3474-5612-492f-8371-1834513bcf31.JPG
```
Expected: all 5 files exist. If any is missing, stop — the acceptance test set is incomplete.

- [ ] **Step 2: Run the acceptance script**

From `omr-service`:
```bash
python -c "
from processor import process_image
scans = [
    ('IMG_4828 (expect REJECT page_detection)',                 'benchmark_dataset/IMG_4828.JPG'),
    ('IMG_4828CROP (expect pass_through, downstream unchanged)','benchmark_dataset/IMG_4828CROP.JPG'),
    ('IMG_5319 (expect CROP then fiducial primary)',            'benchmark_dataset/IMG_5319.JPG'),
    ('all-A pen (expect pass_through, 75/75 A read)',           '../uploads/omr/cmpfoyt430001cgxc3ae8yd2m/5fffe4cc-32a0-4dc1-a3ed-0f356b9905be.JPG'),
    ('all-B pen (expect pass_through, confidence reject)',      '../uploads/omr/cmpfoyt430001cgxc3ae8yd2m/b6ed3474-5612-492f-8371-1834513bcf31.JPG'),
]
for label, path in scans:
    r = process_image(open(path, 'rb').read())
    if r.failed_stage == 'page_detection':
        out = f'REJECT(page_detection: {r.processing_error.split(\":\",1)[1].strip()})'
    elif r.failed_stage == 'confidence_gate':
        out = 'REJECT(confidence_gate)'
    else:
        n_A = sum(1 for q in range(1,76) if r.answers.get(str(q)) == 'A')
        n_B = sum(1 for q in range(1,76) if r.answers.get(str(q)) == 'B')
        out = f'ANSWERED(A={n_A}/75, B={n_B}/75, stage={r.failed_stage})'
    print(f'  {label}: {out}')
"
```

Expected output:
- `IMG_4828`: `REJECT(page_detection: ...)` — reject reason should be `not_rectangular_enough` or `aspect_implausible`.
- `IMG_4828CROP`: `ANSWERED(...)` — pass_through; pipeline progresses.
- `IMG_5319`: `REJECT(confidence_gate)` or `ANSWERED(...)` — the page-detection crop should let fiducials succeed; the remaining failure (if any) comes from the confidence gate, not page_detection.
- `all-A pen`: `ANSWERED(A=...)` with high A count.
- `all-B pen`: `REJECT(confidence_gate)` (unchanged — the crumpled sheet still fails the confidence gate).

- [ ] **Step 3: If any prediction is wrong, capture details and stop**

If the output deviates from expectations (e.g., IMG_4828 doesn't reject, or all-A regresses):
- Set `DEBUG_OMR=1` and re-run on the deviating scan via `python diag.py <path>` (or via a manual `process_image` call with the env var set).
- Inspect `02b_page_overlay.jpg` to see what the detector picked.
- Compare the printed `metrics` against the spec's gate constants in `constants.py`.
- Either tune a single gate constant (one-line constants.py change with a comment recording the empirical reason) or — if the algorithm logic itself is wrong — escalate and revisit the spec rather than ad-hoc patching.

- [ ] **Step 4: If all 5 scans match predictions, run the full suite one last time**

Run: `python -m pytest tests/ -q`
Expected: All tests pass.

- [ ] **Step 5: No commit unless tuning was needed**

If Step 3 required a constants change, commit it separately:
```bash
git add omr-service/constants.py
git commit -m "tune(omr): adjust <CONSTANT> from <old> to <new> after acceptance run"
```
Otherwise, the implementation slice is done.

---

## Notes for the implementer

- **The five reject reasons** (`region_too_small`, `no_quadrilateral`, `quad_not_convex`, `aspect_implausible`, `not_rectangular_enough`) are checked in a specific order in `_check_gates`. Don't reorder them — the order is documented in the spec and tests rely on a stable reason for the same input.
- **The epsilon cascade `(0.02, 0.03, 0.04)` is a tuple constant** at module scope in `page_detect.py` (`_EPSILON_CASCADE`). Don't inline the values; tests reference them indirectly.
- **`pytest.approx`** is imported via the existing `import pytest` at the top of `test_page_detect.py` — no extra import needed once Task 4's tests are added.
- **Do NOT modify** `fiducial.py`, `grid.py`, `bubbles.py`, `confidence.py`, `answers.py`, or `normalize.py`. Paper-first is purely additive.
- **The synthetic-sheet generator** (`tests/test_helpers.py::make_synthetic_sheet_bytes`) produces a tightly-framed sheet that lands in the `pass_through` branch. Existing processor tests run unchanged through the new stage and should continue to pass.
