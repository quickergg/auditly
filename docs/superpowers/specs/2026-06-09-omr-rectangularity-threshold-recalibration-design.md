# OMR Page-Detection Rectangularity Threshold Recalibration — Design

**Date:** 2026-06-09
**Status:** Approved (design phase)
**Component:** `omr-service/`
**Builds on:** `2026-06-08-omr-page-shape-ratio-recalibration-design.md`

## Problem

`PAGE_RECTANGULARITY_MIN = 0.90` was calibrated on 5 scans (see the original
paper-first detection spec). A 23-scan distribution sweep (benchmark_dataset +
uploads, 2026-06-09) reveals this is the **dominant failure gate**:

| Gate | # scans blocked |
|---|---|
| `not_rectangular_enough` | 12 |
| `no_quadrilateral` / other | ~3 |
| Downstream (fiducial, confidence) | ~5 |
| Pass end-to-end | 3 |

The 12 blocked scans have rectangularity values in the range **0.80–0.89**.
These are valid, legible captures where the page contour is slightly imperfect
due to uneven background segmentation, mild framing angle, or shadow at an
edge — not due to physical damage or glare. The images are otherwise
geometrically sound: the fiducials are present, timing marks are readable, and
the downstream pipeline would succeed if given a crop.

The current threshold (0.90) was empirically noted as "clean rectangles ≥ 0.92
on 4/5 scans; IMG_4828 with glare hit 0.80" in the original spec. That note
used IMG_4828's value as a floor to exclude, but the full distribution shows a
clean separation at **0.80**, not 0.90.

## Observed distribution (23 scans)

```
rect >= 0.91   →  7 scans  (all valid, currently passing page_detection)
rect 0.80–0.89 →  9 scans  (all valid, currently failing page_detection)
rect 0.79      →  2 scans  (IMG_4828: glare+missing TL fiducial; IMG_5320:
                             similarly distorted — deliberate rejects)
rect < 0.79    →  ~5 scans (structural issues: no_quad, near-square aspect)
```

There is a clean gap at **0.795–0.799**: IMG_4828 and IMG_5320 sit just below
0.80, and the next valid scan is at 0.8047. Lowering the threshold to exactly
0.80 admits the entire 0.80–0.89 cluster while keeping both known-bad scans
excluded.

IMG_4828 has a glare blob that merges with the page contour, making the
bounding rect artificially large. Even if it passed page_detection, it would
likely fail at fiducial detection (TL fiducial is physically obscured) or at
the confidence gate. Keeping it rejected at page_detection is correct
behaviour.

## Goal

Reduce `PAGE_RECTANGULARITY_MIN` from **0.90** to **0.80**, admitting the
9 scans in the 0.80–0.89 band and increasing the page_detection pass rate
from ~7/23 (30%) to ~16/23 (70%). End-to-end acceptance rate will improve
proportionally with fiducial and confidence gates.

## Code changes

### 1. `omr-service/constants.py`

Replace the `PAGE_RECTANGULARITY_MIN` constant and its comment block:

```python
# Rectangularity = contour_area / minAreaRect_area.
# Empirical recalibration 2026-06-09 against 23 scans on disk
# (benchmark_dataset + uploads):
#   passing scans (clean pages):                >= 0.91
#   valid captures with imperfect segmentation:  0.80–0.89
#   IMG_4828 (glare merges into contour):         0.799  (correctly excluded)
#   IMG_5320 (similarly distorted):               0.799  (correctly excluded)
# 0.80 admits the entire 0.80–0.89 cluster while keeping the two known-bad
# scans excluded. Downstream confidence gate catches bad warps from looser
# crops; the page-corner fallback supplies fiducials when primary detection
# returns <4 candidates.
PAGE_RECTANGULARITY_MIN = 0.80
```

### 2. `omr-service/tests/test_page_detect.py` — existing test fix

`test_not_rectangular_enough` currently uses `rectangularity=0.80`. With the
new threshold, 0.80 is at the inclusive boundary and **passes** the gate,
breaking the test. Update the value to **0.75** — well below the new threshold
and representative of genuinely malformed contours.

Before:
```python
def test_not_rectangular_enough(self):
    passed, reason = _check_gates(_good_metrics(rectangularity=0.80))
    assert passed is False
    assert reason == "not_rectangular_enough"
```

After:
```python
def test_not_rectangular_enough(self):
    # 0.80 is now at the inclusive acceptance boundary; use 0.75 to stay
    # firmly in the reject zone and represent genuinely malformed contours.
    passed, reason = _check_gates(_good_metrics(rectangularity=0.75))
    assert passed is False
    assert reason == "not_rectangular_enough"
```

### 3. `omr-service/tests/test_page_detect.py` — new boundary tests

Add two methods to `TestCheckGates`, adjacent to the existing
`test_not_rectangular_enough`:

```python
def test_rectangularity_boundary_admits_0p85(self):
    """Scans in the 0.80-0.89 band (b914b582: 0.8847, cd8ff3f4: 0.8913,
    IMG_5315: 0.88, etc.) must pass the rectangularity gate after the
    2026-06-09 recalibration. (Downstream gates may still reject them;
    this test only asserts the rectangularity gate doesn't block.)"""
    passed, reason = _check_gates(_good_metrics(rectangularity=0.85))
    assert passed is True, (
        f"rectangularity=0.85 should pass; got reason={reason}"
    )
    assert reason == "ok"

def test_rectangularity_boundary_rejects_0p75(self):
    """Values below 0.80 represent genuinely distorted or glare-merged
    contours and must remain rejected as not_rectangular_enough."""
    passed, reason = _check_gates(_good_metrics(rectangularity=0.75))
    assert passed is False
    assert reason == "not_rectangular_enough"
```

### 4. `omr-service/tests/test_integration_fallback.py` — upgraded assertions

With `PAGE_RECTANGULARITY_MIN = 0.80`, both b914b582 (rect=0.8847) and
cd8ff3f4 (rect=0.8913) now pass all page_detection gates and receive a
`crop` action. The current assertions check that `"aspect_implausible" not in
processing_error`; this was the weakest assertion that could be made when
page_detection still failed (just for a different reason). Now that
page_detection succeeds, we can assert the stronger guarantee:
`failed_stage != "page_detection"`.

```python
def test_b914b582_reaches_past_page_detection(self):
    path = skip_if_missing(...)
    from processor import process_image
    with open(path, "rb") as f:
        result = process_image(f.read(), sheet_id="smoke_b914b582")
    assert result.failed_stage != "page_detection", (
        f"b914b582 should pass page_detection after rectangularity "
        f"recalibration. failed_stage={result.failed_stage!r} "
        f"processing_error={result.processing_error!r}"
    )

def test_cd8ff3f4_reaches_past_page_detection(self):
    path = skip_if_missing(...)
    from processor import process_image
    with open(path, "rb") as f:
        result = process_image(f.read(), sheet_id="smoke_cd8ff3f4")
    assert result.failed_stage != "page_detection", (
        f"cd8ff3f4 should pass page_detection after rectangularity "
        f"recalibration. failed_stage={result.failed_stage!r} "
        f"processing_error={result.processing_error!r}"
    )
```

## Commits (3)

Exactly the same three-commit pattern as the shape_ratio recalibration slice:

| # | Scope | Files | Note |
|---|---|---|---|
| 1 | `refactor(omr): recalibrate page rectangularity bound from 0.90 to 0.80` | `constants.py` | `test_not_rectangular_enough` intentionally breaks after this commit |
| 2 | `test(omr): update test_not_rectangular_enough for new threshold` | `tests/test_page_detect.py` — existing test | Moves the value to 0.75; all tests green again |
| 3 | `test(omr): regression tests for rectangularity recalibration` | `tests/test_page_detect.py` — new tests; `tests/test_integration_fallback.py` — upgraded assertions | Boundary unit tests + strengthened integration assertions |

## Validation

1. `pytest omr-service/tests/ -q` — all 153+ tests pass after commit 3.
2. Manual probe confirms b914b582, cd8ff3f4, IMG_5215, IMG_5321, IMG_5315,
   IMG_5316, IMG_5317, IMG_5324, IMG_5325 no longer fail at
   `not_rectangular_enough`. They receive a `crop` action and proceed to
   fiducial detection (some may fail at later stages — out of scope).
3. IMG_4828 (rect=0.799) and IMG_5320 (rect=0.799) still reject at
   `not_rectangular_enough`.
4. Currently-passing scans (e.g., IMG_5319, IMG_5323, IMG_5314) are
   unaffected — their rectangularity ≥ 0.91 and they pass with or without
   this change.

## Out of scope

- **Phase 2 fiducial-first architecture** — separate slice; the boundary
  between page-first and fiducial-first detection is a larger change.
- **IMG_4828 end-to-end** — rejected at page_detection by design (glare merges
  contour; TL fiducial is physically obscured; deliberately excluded).
- **End-to-end success of newly-admitted scans** — some newly-admitted scans
  may still fail at fiducial_detection or confidence_gate. These are out of
  scope and will be addressed in subsequent slices.
- **PAGE_PASS_THROUGH_FRAC_MIN, PAGE_AREA_FRAC_MIN, PAGE_SHAPE_RATIO** gates
  — not touched; this slice is a single-constant recalibration.

## Constraints / non-goals

- No changes to `page_detect.py`, `fiducial.py`, `processor.py`, or any other
  module besides `constants.py` and the two test files.
- No new constants, no new logic — purely a threshold value change.
