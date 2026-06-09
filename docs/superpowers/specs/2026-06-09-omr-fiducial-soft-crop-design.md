# OMR Fiducial Soft-Crop and Min-Area Recalibration — Design

**Date:** 2026-06-09
**Status:** Approved (design phase)
**Component:** `omr-service/`
**Builds on:** `2026-06-09-omr-rectangularity-threshold-recalibration-design.md`

## Problem

After the Phase 1 rectangularity recalibration (PAGE_RECTANGULARITY_MIN 0.90→0.80),
two failure modes remain:

**Failure mode 1 — hard page-detection rejects for near-quad scans**
Scans with rectangularity just below 0.80 (e.g., IMG_4828 at 0.799, IMG_5320 at
0.799) have a valid, usable quad contour — the page is clearly visible — but fail
the rectangularity gate and are hard-rejected before fiducial detection is attempted.
The user-facing failure is `page_not_detected: not_rectangular_enough`, which
misrepresents the actual problem (the fiducial TL being obscured by glare is the
real issue, not the inability to locate the page).

**Failure mode 2 — primary fiducial detection below threshold even after crop**
`detect_fiducials()` scales its area filter by `(h*w)/(CANONICAL_W*CANONICAL_H)`.
After a typical page crop (scale≈1.0), `min_area ≈ 4,000 px²`. Empirical
measurement on real 3024×4032 captures shows actual corner fiducials at 3,100–4,916
px². The smallest 1–2 fiducials (typically TR/BR) fall below the 4,000 threshold.
Primary detection finds only 2–3 fiducials; the page-corner fallback is invoked to
estimate the missing positions. Fallback positions are correct on average but are
derived geometrically rather than optically, introducing sub-pixel warp errors that
can affect borderline bubbles.

## Goal

Two targeted changes:

1. **Lower `FIDUCIAL_MIN_AREA` from 4,000 to 2,800 canonical px²** so that all four
   corner fiducials in cropped images are above the detection threshold and primary
   detection succeeds without relying on the page-corner fallback.

2. **Add a `soft_crop` action to `detect_page()`** so that scans whose best candidate
   quad fails only the rectangularity or aspect gate receive a crop-and-try rather
   than a hard reject. The page detection hard-reject path is reserved for scans
   where no valid quad was found at all.

## Empirical basis

**FIDUCIAL_MIN_AREA recalibration:**

| Fiducial | Area in cropped image (scale≈1.0) | Old threshold | New threshold |
|---|---|---|---|
| BL (largest) | ~4,916 px² | 4,000 ✓ | 2,800 ✓ |
| TL | ~4,071 px² | 4,000 ✓ (barely) | 2,800 ✓ |
| BR | ~4,012 px² | 4,000 ✓ (barely) | 2,800 ✓ |
| TR (smallest) | ~3,100–3,308 px² | 4,000 ✗ | 2,800 ✓ |

Timing marks remain excluded: ≤2,200 canonical px² < new threshold of 2,800. The
`FIDUCIAL_MAX_AREA` of 25,000 canonical px² is unchanged — no real fiducials
approach that ceiling.

**`soft_crop` target scans:** IMG_4828 (rect=0.799), IMG_5320 (rect=0.799). Both
have a valid 4-vertex convex quad that fails only the rectangularity gate. After
`soft_crop`, IMG_4828 will proceed to fiducial detection; TL is obscured by glare
so it will likely fail at `fiducial_detection` (no longer at `page_detection`), which
is the correct failure attribution.

## Code changes

### 1. `omr-service/constants.py` — FIDUCIAL_MIN_AREA

Replace lines 36–41:

```python
# ── Fiducial squares ─────────────────────────────────────────────────
# ~8 mm black squares at each corner.
# Min/max area in CANONICAL space — scaled down for the actual input
# image size by detect_fiducials() before filtering.
# Timing marks (~3×5 mm, area ≈ 1 600–2 200 px² canonical) fall
# BELOW FIDUCIAL_MIN_AREA and are excluded automatically.
FIDUCIAL_MIN_AREA = 4000   # px² canonical  (timing marks: ≤ 2 200)
```

With:

```python
# ── Fiducial squares ─────────────────────────────────────────────────
# ~8 mm black squares at each corner.
# Min/max area in CANONICAL space — scaled down for the actual input
# image size by detect_fiducials() before filtering.
# Timing marks (~3×5 mm, area ≈ 1 600–2 200 px² canonical) fall
# BELOW FIDUCIAL_MIN_AREA and are excluded automatically.
#
# Empirical recalibration 2026-06-09 against real 3024×4032 captures:
#   largest fiducial (BL):  ~4 916 px² at scale≈1.0
#   smallest fiducial (TR): ~3 100–3 308 px² at scale≈1.0
# 4 000 put TR below threshold; primary detection found only 2–3
# fiducials and invoked the page-corner fallback for the rest.
# 2 800 admits all four fiducials with ~10% safety margin below 3 100.
# Timing marks (≤ 2 200 px²) remain well below the new threshold.
FIDUCIAL_MIN_AREA = 2800   # px² canonical  (timing marks: ≤ 2 200)
```

### 2. `omr-service/page_detect.py` — `soft_crop` action

**No changes to `_check_gates()`, `_measure_candidate()`, or the `PageDetection`
dataclass.** The `soft_crop` action reuses the existing `corners` field.

In `detect_page()`, replace the final return:

```python
# Before:
return PageDetection("reject", None, best_failed_reason, metrics)

# After:
if (best_failed_metrics is not None
        and best_failed_metrics.approx is not None
        and best_failed_reason == "not_rectangular_enough"):
    corners = _order_corners(best_failed_metrics.approx.reshape(-1, 2).tolist())
    return PageDetection("soft_crop", corners, best_failed_reason, metrics)
return PageDetection("reject", None, best_failed_reason, metrics)
```

**`soft_crop` semantics:**
- Returned when the best candidate has a valid 4-vertex convex quad (`approx is not None`)
  but fails only `not_rectangular_enough`. Aspect-implausible shapes (phones, credit
  cards) are definitively wrong and stay hard-rejected.
- Carries the quad's corners (for crop bbox) and the specific gate failure as `reason`.
- NOT returned for `no_quadrilateral`, `quad_not_convex`, `region_too_small` — these
  mean no usable quad was found and a crop hint would be meaningless.
- `action="reject"` is now exclusively for "no valid quad found at all."

### 3. `omr-service/processor.py` — Stage 2.5 soft_crop handling

Merge `soft_crop` into the existing `crop` branch, with a distinct log line:

```python
# Stage 2.5: Page detection
page = detect_page(img)
logger.info(
    "[%s] page — action=%s reason=%s metrics=%s",
    tag, page.action, page.reason, page.metrics,
)
# ... DEBUG_OMR artifact saving (unchanged) ...

if page.action == "reject":
    logger.error("[%s] page detection FAILED — %s", tag, page.reason)
    return SheetResult(
        processing_error=f"page_not_detected: {page.reason}",
        failed_stage="page_detection",
    )

if page.action in ("crop", "soft_crop"):
    if page.action == "soft_crop":
        logger.warning(
            "[%s] soft_crop — page quad failed '%s' (rect<0.80 or aspect); "
            "attempting fiducial detection on best-effort crop",
            tag, page.reason,
        )
    img_for_fiducial = crop_to_page_bbox(img, page.corners)
    if DEBUG_OMR:
        _save_artifact("02c_page_cropped", img_for_fiducial, tag)
    xs = [c[0] for c in page.corners]
    ys = [c[1] for c in page.corners]
    x_min, y_min = min(xs), min(ys)
    local_page_corners = [
        (c[0] - x_min, c[1] - y_min) for c in page.corners
    ]
else:  # pass_through
    img_for_fiducial = img
    local_page_corners = None
```

### 4. `omr-service/tests/test_fiducial.py` — FIDUCIAL_MIN_AREA boundary test

Add a new test class `TestFiducialMinAreaThreshold` with one method:

```python
def test_small_fiducials_detected_with_new_threshold(self):
    """
    Fiducials of ~3 100 canonical px² (the TR size in real captures) must be
    detected with FIDUCIAL_MIN_AREA=2800. This test uses an image scaled so
    that the fiducial pixel area falls between 2800 and 4000 at the scaled
    threshold — i.e., it would have been rejected by the old threshold.

    Synthetic image: 750×975 px (scale ≈ 0.087 of canonical 2550×3300).
    Fiducial size: 16×16 px = 256 px² at test scale.
    Scaled min_area: 2800 * 0.087 ≈ 244 px²  →  256 > 244  ✓  detected.
    Old threshold:   4000 * 0.087 ≈ 348 px²  →  256 < 348  ✗  would miss.
    """
```

The test constructs a white 750×975 image with four 16×16 black squares near the
corners, calls `detect_fiducials()`, and asserts the result is not None (4 corners
found).

### 5. `omr-service/tests/test_page_detect.py` — soft_crop unit tests

Add two methods to `TestDetectPage`:

**`test_soft_crop_returned_for_near_quad_below_rectangularity`**
Constructs a white rectangle on a dark background where the contour is intentionally
irregular enough to fail the rectangularity gate (achieved by adding a small dark
notch to one edge). Asserts:
- `d.action == "soft_crop"`
- `d.corners is not None` and `len(d.corners) == 4`
- `d.reason == "not_rectangular_enough"`

**`test_no_quadrilateral_returns_reject` — existing test update required**
This test currently asserts `d.reason in ("no_quadrilateral", "not_rectangular_enough")`.
After the soft_crop change, `not_rectangular_enough` with a valid quad now returns
`soft_crop` (not `reject`), which would break the `d.corners is None` and
`d.action == "reject"` assertions. Since a circle physically cannot be reduced to
4 convex vertices by `approxPolyDP`, it will always produce `no_quadrilateral` (not
`not_rectangular_enough`). Tighten the assertion to `d.reason == "no_quadrilateral"`
to reflect this precisely and prevent future confusion.

### 6. `omr-service/tests/test_integration_fallback.py` — IMG_4828 test update

`test_img4828_fails_at_page_detection` must be renamed and updated because IMG_4828
(rect=0.799) will now receive `soft_crop` instead of `reject`.

New method name: `test_img4828_no_longer_rejected_at_page_detection`

```python
def test_img4828_no_longer_rejected_at_page_detection(self):
    """
    IMG_4828 (rect=0.799) previously failed at page_detection with
    reason=not_rectangular_enough. After the soft_crop change (2026-06-09),
    its near-quad contour is used as a best-effort crop hint and the scan
    proceeds to fiducial detection.

    IMG_4828 has a glare blob that partially merges with the page contour
    (inflating the bounding rect → low rectangularity) and a missing/obscured
    TL fiducial. It will likely still fail, but at fiducial_detection or
    confidence_gate — not at page_detection. The exact downstream stage is
    not asserted here because it may evolve as downstream gates are tuned.
    """
    path = _skip_if_missing("IMG_4828.JPG")
    from processor import process_image
    with open(path, "rb") as f:
        result = process_image(f.read(), sheet_id="smoke_4828")

    assert result.failed_stage not in ("page_detection", "decode", "validate", "unknown"), (
        f"IMG_4828 should pass page_detection after soft_crop change. "
        f"failed_stage={result.failed_stage!r} "
        f"processing_error={result.processing_error!r}"
    )
```

## Commits (3)

| # | Message | Files |
|---|---|---|
| 1 | `refactor(omr): lower fiducial min-area threshold from 4000 to 2800 canonical px²` | `constants.py`, `tests/test_fiducial.py` |
| 2 | `feat(omr): add soft_crop action for near-quad page-detection failures` | `page_detect.py`, `tests/test_page_detect.py` |
| 3 | `feat(omr): route soft_crop scans through fiducial detection; update IMG_4828 test` | `processor.py`, `tests/test_integration_fallback.py` |

## Validation

1. `pytest omr-service/tests/ -q` — all pass.
2. `grep FIDUCIAL_MIN_AREA omr-service/constants.py` → `FIDUCIAL_MIN_AREA = 2800`
3. IMG_4828 smoke test: `result.failed_stage` is `fiducial_detection` or `confidence_gate`
   (not `page_detection`).
4. b914b582 / cd8ff3f4 log: `fid_result.source == "fiducials"` (primary path, no fallback).
5. IMG_5319, IMG_5323, IMG_5314: behaviour unchanged (still pass end-to-end).
6. `git log --oneline -3` shows the three commits in the correct order.

## Out of scope

- Full fiducial-first pipeline restructure (page detection still runs before
  fiducial detection for all scans).
- FIDUCIAL_MAX_AREA adjustment (25,000 px² canonical — no evidence of false-ceiling
  failures).
- Confidence gate threshold changes (CONF_MIN_CLASSIFIABLE etc.).
- Timing-mark detection issues (1a921f0b — separate slice).
- Any scan failing at `confidence_gate` due to answer ambiguity.

## Constraints

- No changes to `fiducial.py` (only `constants.py` changes affect detection behaviour).
- No changes to `grid.py`, `bubbles.py`, `confidence.py`, `answers.py`, `normalize.py`.
- `PageDetection` dataclass is unchanged — `soft_crop` reuses the existing `corners`
  field and `reason` field.
- `_check_gates()` is unchanged — the `soft_crop` decision is made in `detect_page()`
  after the gate evaluation loop, not inside the gate function itself.
