# OMR Fiducial Page-Corner Fallback — Design Spec

**Date:** 2026-06-06
**Status:** Approved, ready for implementation
**Preceded by:** `2026-06-05-omr-paper-first-detection-design.md`

---

## 1. Context and motivation

The paper-first page-detection stage (merged 2026-06-05) correctly isolates the answer
sheet from loosely-framed phone scans and rejects non-page images. After that stage,
`processor.py` crops the image to the page bounding box before calling
`detect_fiducials()`.

However, on perspective-distorted scans (e.g. IMG_5319), the crop isolates the page but
the **top two fiducials** are perspective-shrunk to the point where they produce no
detectable contours. The primary fiducial detection path requires four candidates and
therefore returns `None`, causing the pipeline to fail at Stage 3 — before ever reaching
the grid or confidence gate.

The root cause is that `detect_fiducials()` currently includes a "corner-patch fallback"
(centroid of dark pixels in 15% corner patches) that was never a real fiducial detector.
It worked on pre-crop images by accident — the dark table surface or shadow near the
frame edge happened to lie close to the fiducial position. After the paper-first crop
removes the background, that luck is gone.

This slice introduces a **page-corner fallback**: when `detect_page()` returns
`action="crop"` and primary fiducial detection finds fewer than four contour candidates,
`warp_to_canonical` is given estimated fiducial positions derived from the detected page
quad. The result carries explicit provenance so every downstream consumer knows which
warp source was used. The existing corner-patch fallback is removed entirely.

---

## 2. Scope

**In scope:**
- Scans where `detect_page()` returns `action="crop"` and real fiducials are insufficient
- `processor.py` and `benchmark.py` pipeline parity
- Provenance tracking in logs and benchmark reports
- Removal of the broken corner-patch fallback

**Out of scope (see Section 14):**
- Frame-filling scans where `detect_page()` returns `reject`
- `pass_through` scans
- Any changes to the confidence gate thresholds
- Frontend or API response changes (`warp_source` not added to `SheetResult` this slice)
- Calibration of the inset constants beyond the initial measurement

---

## 3. Architecture overview

**Four files change. No new files. Two new public symbols.**

| File | Change |
|---|---|
| `fiducial.py` | Add `FiducialResult`; add `detect_fiducials_with_fallback`; remove `_corner_centroid` and corner-patch block from `detect_fiducials` |
| `constants.py` | Add `FIDUCIAL_INSET_X_CANONICAL = 70` and `FIDUCIAL_INSET_Y_CANONICAL = 66` |
| `processor.py` | Stage 2.5: compute `local_page_corners` in crop branch; Stage 3: call `detect_fiducials_with_fallback`; log `warp_source` |
| `benchmark.py` | `_run_one_sheet`: mirror Stage 2.5 (page detection → crop → `local_page_corners`); call `detect_fiducials_with_fallback`; add `warp_source` to result dict and `SheetReportEntry` |

`warp_to_canonical` is **unchanged** — it still accepts `list[np.ndarray]`.

`SheetResult` is **unchanged** in this slice — `warp_source` is not added to the API
response. Provenance is carried in logs and the benchmark report only.

---

## 4. FiducialResult type

```python
# fiducial.py
from dataclasses import dataclass
from typing import Literal

@dataclass
class FiducialResult:
    corners: list[np.ndarray]                        # [TL, TR, BR, BL] float32 arrays
    source: Literal["fiducials", "page_corners"]
```

`source = "fiducials"` — the primary contour path found ≥ 4 real candidates.  
`source = "page_corners"` — the primary path found < 4 candidates; estimated positions
from the page quad were used.

The `corners` field is passed directly to the unchanged `warp_to_canonical(img, corners)`.

---

## 5. detect_fiducials() refactor: remove corner-patch (Option B)

`detect_fiducials()` is modified to be a **pure contour detector**. The corner-patch
fallback block (currently lines 98–118) and the `_corner_centroid` helper are **deleted
entirely**.

After this change `detect_fiducials()` contains only:
1. Grayscale conversion and binary threshold
2. `findContours` with area / aspect / fill filters
3. Nearest-to-corner selection when ≥ 4 candidates are found
4. Return `list[np.ndarray]` (4 corners) or `None`

**Why Option B rather than Option A (extract to private helper):** the only reason to
keep a `_detect_fiducials_primary` private helper separate from `detect_fiducials` would
be if callers needed to call the contour path independently of any fallback policy. No
existing or planned caller needs that. Option B is simpler: `detect_fiducials` becomes
what its name always implied.

**Provenance invariant:** after this refactor, `detect_fiducials` returning non-`None`
means four real contour candidates were found. `source = "fiducials"` in a
`FiducialResult` is therefore unambiguous — it does not describe a corner-patch result
that accidentally resembled a fiducial.

---

## 6. detect_fiducials_with_fallback — API and policy

```python
def detect_fiducials_with_fallback(
    img: np.ndarray,
    page_corners: list[tuple[int, int]] | None = None,
) -> FiducialResult | None:
    """
    Wrapper that tries primary contour detection first, then falls back to
    page-corner-derived estimated positions when page_corners is provided.

    Args:
        img:          The image to detect fiducials in (cropped or full frame).
        page_corners: [TL, TR, BR, BL] page quad corners in img's coordinate
                      space, or None if not available. Provided only when
                      detect_page() returned action="crop".

    Returns:
        FiducialResult with corners and provenance source, or None if no
        fiducials can be located by any available method.
    """
```

**Decision tree:**
1. Call `detect_fiducials(img)` (contour-only after refactor).
2. If result is not `None` → return `FiducialResult(corners=result, source="fiducials")`.
3. Else if `page_corners is not None` → compute estimated corners via
   `_estimate_fiducials_from_page_corners(page_corners)` → return
   `FiducialResult(corners=estimated, source="page_corners")`.
4. Else → return `None`.

`detect_fiducials_with_fallback` owns the fallback policy.  
`detect_fiducials` remains independently testable as a pure contour detector.

---

## 7. Geometric compensation: perspective-correct estimation

### 7.1 Why inset compensation is required

`warp_to_canonical` maps source points to the canonical image corners
`(0,0)`, `(W-1,0)`, `(W-1,H-1)`, `(0,H-1)`. The canonical coordinate system is defined
so that **fiducial centroids** map to those corners — not the paper edges. The physical
paper edges extend approximately 70–100 px beyond the fiducial centers in canonical
space.

Using raw page-corner coordinates as warp source maps paper edges to canonical corners,
introducing a systematic inward shift of all content. Simulation on IMG_5319 confirmed:
raw page corners → `col_pitch[0] = 120 px` (threshold maximum: 80 px). Inset-
compensated estimated fiducials → `col_pitch` within bounds, 25/25 timing marks
detected, grid correctly placed.

A post-warp translation/scale correction is **mathematically equivalent** to the
estimated-fiducials approach for a planar surface, but requires a second
`warpPerspective` pass (double bilinear resampling, quality loss) and cannot reuse the
existing `warp_to_canonical` function. Estimated fiducials are preferred.

### 7.2 Measured inset constants

```python
# constants.py — new additions
FIDUCIAL_INSET_X_CANONICAL = 70   # canonical px from paper edge to fiducial center, x
FIDUCIAL_INSET_Y_CANONICAL = 66   # canonical px from paper edge to fiducial center, y
```

**Measurement method:** using reference scan `721a1abe…JPG` (3024×4032,
`page=crop`, 4 real fiducials detected via primary contour path):

1. Run `detect_page(img)` → get page corners P in input space.
2. Run `detect_fiducials(img_cropped)` → get fiducial centroids F in cropped-image space.
3. Compute fiducial homography `H_fid`: F → canonical corners.
4. Apply `H_fid` to P → canonical-space page corner positions.
5. `INSET_X = |canonical_page_TL[0]|`, `INSET_Y = |canonical_page_TL[1]|`.

Results across all four corners:

| Corner | INSET_X (px) | INSET_Y (px) |
|---|---:|---:|
| TL | 76.2 | 70.8 |
| TR | 52.3 | 97.0 |
| BR | 75.9 | 32.3 |
| BL | 75.5 | 64.3 |
| **Mean** | **70.0** | **66.1** |
| Std | 10.2 | 23.0 |

The Y variance (std = 23 px) reflects perspective asymmetry in the reference scan, not
measurement noise. The perspective-correct homography used for estimation correctly
handles per-corner asymmetry; the constants serve only as the fractional anchor.

### 7.3 Implementation: perspective-correct homography

The fractional positions of fiducials relative to the physical page are:

```python
PAGE_W_CAN = CANONICAL_W + 2 * FIDUCIAL_INSET_X_CANONICAL   # 2690
PAGE_H_CAN = CANONICAL_H + 2 * FIDUCIAL_INSET_Y_CANONICAL   # 3432
FRAC_X     = FIDUCIAL_INSET_X_CANONICAL / PAGE_W_CAN         # ≈ 0.0260
FRAC_Y     = FIDUCIAL_INSET_Y_CANONICAL / PAGE_H_CAN         # ≈ 0.0192
```

At runtime, `_estimate_fiducials_from_page_corners` maps fractional positions to input
image coordinates via a 4-point perspective transform:

```python
def _estimate_fiducials_from_page_corners(
    page_corners: list[tuple[int, int]]
) -> list[np.ndarray]:
    """
    Compute estimated fiducial positions in input-image space from the page quad.

    Uses a perspective-correct 4-point homography from fractional unit-square
    coordinates to the input-image page quad. This is exact for a planar surface
    under perspective projection.
    """
    src = np.array([[0,0],[1,0],[1,1],[0,1]], dtype=np.float32)
    dst = np.array(page_corners, dtype=np.float32)
    H = cv2.getPerspectiveTransform(src, dst)
    frac_pts = np.array([
        [FRAC_X,   FRAC_Y],
        [1-FRAC_X, FRAC_Y],
        [1-FRAC_X, 1-FRAC_Y],
        [FRAC_X,   1-FRAC_Y],
    ], dtype=np.float32).reshape(1, -1, 2)
    pts = cv2.perspectiveTransform(frac_pts, H).reshape(-1, 2)
    return [np.array(p, dtype=np.float32) for p in pts]
```

This is **not** bilinear interpolation. It is the exact perspective transform for a
planar surface — the fractions express where fiducials sit relative to the physical
paper edges, and the homography maps those fractional positions correctly regardless of
camera angle or tilt.

### 7.4 Inset constants: empirical defaults, not physical truths

`FIDUCIAL_INSET_X_CANONICAL` and `FIDUCIAL_INSET_Y_CANONICAL` are **initial empirical
defaults** derived from a single reference scan. They encode an approximation of the
physical fiducial-to-edge distance on the PUP-Lopez BSA Letter answer sheet, expressed
in canonical pixels.

**Tuning trigger:** if ≥ 2 page-corner-fallback scans (`source="page_corners"`) produce
correctly-placed grids (25/25 timing marks, `col_pitch` within [55, 80] px) but
**consistently fail the confidence gate on `col_spacing_diff` alone**, and those scans'
page quads look geometrically clean, the inset constants are a candidate cause and should
be re-measured.

**Tuning method:** collect ≥ 3 reference scans with both `page=crop` and ≥ 4 real
contour fiducials. For each, run the measurement script (compute fiducial homography,
map page corners into canonical space, read off inset values). Average across the scan
set. Update the constants only if the new mean differs from the current value by > 10 px
and is consistent across all reference scans.

**Do not** adjust the constants based on a single failing scan or by outcome-searching
for values that happen to pass a specific image. The constants encode a physical
property of the sheet format; changes must be grounded in measurement.

---

## 8. processor.py changes

### 8.1 Stage 2.5 — add local_page_corners computation

In the existing `if page.action == "crop":` branch, three lines are added after
`crop_to_page_bbox`:

```python
if page.action == "crop":
    img_for_fiducial = crop_to_page_bbox(img, page.corners)
    # NEW: compute page corners in the cropped image's coordinate space
    xs = [c[0] for c in page.corners]
    ys = [c[1] for c in page.corners]
    x_min, y_min = min(xs), min(ys)
    local_page_corners = [(c[0] - x_min, c[1] - y_min) for c in page.corners]
else:                            # pass_through
    img_for_fiducial = img
    local_page_corners = None    # NEW: explicit None for pass_through
```

### 8.2 Stage 3 — replace detect_fiducials call

```python
# Replace:
#   corners = detect_fiducials(img_for_fiducial)
#   if corners is None: ...
# With:
fid_result = detect_fiducials_with_fallback(img_for_fiducial, local_page_corners)
if fid_result is None:
    logger.error("[%s] fiducial FAILED — no real fiducials and no page-corner fallback available", tag)
    # ... existing error-return block, unchanged ...

pts = [(round(float(c[0]), 1), round(float(c[1]), 1)) for c in fid_result.corners]
logger.info(
    "[%s] fiducial OK — source=%s TL=%s TR=%s BR=%s BL=%s",
    tag, fid_result.source, pts[0], pts[1], pts[2], pts[3],
)
```

Stage 4 passes `fid_result.corners` (not `corners`) to `warp_to_canonical`.

### 8.3 Import update

```python
# Replace:
from fiducial import detect_fiducials, warp_to_canonical
# With:
from fiducial import detect_fiducials_with_fallback, warp_to_canonical
```

### 8.4 SheetResult — unchanged

`SheetResult` and `to_dict()` are **not modified** in this slice. `warp_source` is
surfaced in logs and benchmark output only. The API response is unchanged.

---

## 9. benchmark.py changes (minimal parity)

Goal: `_run_one_sheet` exercises the same code path as production. Changes are limited to
inserting the page-detection step and threading `warp_source` through the result.

### 9.1 _run_one_sheet update

```python
def _run_one_sheet(image_bytes: bytes):
    arr = _np.frombuffer(image_bytes, dtype=_np.uint8)
    img = _cv2.imdecode(arr, _cv2.IMREAD_COLOR)
    if img is None:
        return {"accepted": False, "reason": "decode_failed", "answers": {},
                "issues": [], "metrics": {}, "warp_source": None}

    # ── Mirror processor.py Stage 2.5 ─────────────────────────────────
    from page_detect import detect_page as _detect_page
    from page_detect import crop_to_page_bbox as _crop_to_page_bbox
    page = _detect_page(img)
    if page.action == "crop":
        xs = [c[0] for c in page.corners]
        ys = [c[1] for c in page.corners]
        x_min, y_min = min(xs), min(ys)
        img_for_fid = _crop_to_page_bbox(img, page.corners)
        local_page_corners = [(c[0]-x_min, c[1]-y_min) for c in page.corners]
    elif page.action == "pass_through":
        img_for_fid = img
        local_page_corners = None
    else:  # reject
        return {"accepted": False, "reason": f"page_not_detected:{page.reason}",
                "answers": {}, "issues": [], "metrics": {}, "warp_source": None}
    # ──────────────────────────────────────────────────────────────────

    fid_result = detect_fiducials_with_fallback(img_for_fid, local_page_corners)
    if fid_result is None:
        return {"accepted": False, "reason": "no_fiducials", "answers": {},
                "issues": [], "metrics": {}, "warp_source": None}

    warp_source = fid_result.source
    warped = warp_to_canonical(img_for_fid, fid_result.corners)
    # ... flat_field, detect_row_anchors, etc. — unchanged ...
    # All return statements gain "warp_source": warp_source
```

### 9.2 Import update

```python
# Replace:
from fiducial import detect_fiducials, warp_to_canonical
# With:
from fiducial import detect_fiducials_with_fallback, warp_to_canonical
```

### 9.3 SheetReportEntry — add warp_source field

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
    warp_source: str | None = None     # NEW: "fiducials" | "page_corners" | None
```

`warp_source` is shown in the Markdown failure index alongside each failed sheet. No
new stratification table is added (minimal scope).

### 9.4 Effect on benchmark counts

| Scenario | Before | After |
|---|---|---|
| 11 manifest `sa=1`, `page=reject` | false_reject (grid/confidence fail via corner-patch) | false_reject (`page_not_detected` fail — earlier, same count) |
| 2 manifest `sa=1`, `page=crop` (5211, 5212) | false_reject (corner-patch grid/confidence) | false_reject (fallback grid/confidence) |
| 4 manifest `sa=0`, `page=crop` (5213, 5214, 5187, 5207) | correctly_rejected | correctly_rejected (confidence gate still rejects) |
| **Total false_reject** | **13** | **13** |

---

## 10. Corner-patch fallback: fate

`_corner_centroid` and the corner-patch fallback block in `detect_fiducials` are
**removed entirely**.

**Why not retained as a third-tier fallback:**

1. **It was never a fiducial detector.** On dark-background full-frame images it found
   the centroid of table shadow; on cropped images it found nothing (< 50 dark pixels
   in bare-white corners). Its occasional correct behaviour was accidental.

2. **Provenance becomes misleading.** If the corner-patch block were retained, a result
   from it would appear as `source="fiducials"` (because `detect_fiducials` returned
   non-None). The invariant "fiducials = real contour candidates" would be violated.

3. **Silent wrong warps are worse than explicit failures.** Scans that currently succeed
   only because corner-patch accidentally found good anchors are operating on borrowed
   luck. Those scans should be addressed by fixing the upstream issue — page detection
   for frame-filling captures — in a separate slice.

**Migration:** any pipeline that previously depended on corner-patch for non-crop images
will now fail at fiducial detection rather than silently producing a bad warp. This is
the correct failure mode.

---

## 11. Caller inventory and migration plan

All six locations that call `detect_fiducials` in the current codebase:

| Location | Context | Migration |
|---|---|---|
| `processor.py` L213 | Production pipeline Stage 3 | Replace with `detect_fiducials_with_fallback(img_for_fiducial, local_page_corners)` |
| `benchmark.py` L456 | `_run_one_sheet` | Replace with `detect_fiducials_with_fallback(img_for_fid, local_page_corners)` |
| `diag.py` L52 | Developer diagnostic script | Replace with `detect_fiducials_with_fallback(img, None)` — page detection not added to diag.py this slice; `page_corners=None` means primary-only, but no accidental corner-patch |
| `main.py` L152 | `/debug` API endpoint | Replace `detect_fiducials(img)` with `detect_fiducials_with_fallback(img, None)` — same contour-only behaviour, uses correct entry point |
| `tests/test_fiducial.py` L59–130 | Unit tests for contour detector | **Keep calling `detect_fiducials` directly** — these are correct unit tests for the isolated contour path; add a new `TestDetectFiducialsWithFallback` class |
| `constants.py`, `page_detect.py` | Documentation comments | Update comment text to reference `detect_fiducials_with_fallback` where appropriate |

**Acceptance criterion:** after this migration, no production code path reaches
`detect_fiducials` without going through `detect_fiducials_with_fallback` first, except
unit tests (intentional) and the module's own internal definition.

---

## 12. Pass_through scans: non-eligibility rationale

The page-corner fallback is **only available when `page.action == "crop"`**. This is an
architectural choice, not an implementation shortcut.

**`page.action == "pass_through"`** is returned when the page occupies ≥ 90% of the
frame (`PAGE_PASS_THROUGH_FRAC_MIN`). In this case:

1. `detect_page` intentionally returns `page.corners = None` — there are no corners to
   pass to the wrapper.
2. Pass_through images are well-posed for fiducial detection: the page fills the frame
   evenly, camera distance is close, and perspective foreshortening is mild. Every
   observed pass_through scan in the dataset had 4 real fiducials detected via primary
   contour detection. No pass_through scan has been observed to need the fallback.
3. The best available page-corner approximation for a pass_through image would be the
   image frame edges: `(0,0)`, `(w,0)`, `(w,h)`, `(0,h)`. Applying inset compensation
   to these yields estimated fiducials near the image corners — which is geometrically
   equivalent to what the broken corner-patch fallback was attempting. This does not
   provide a meaningful improvement over the primary path failing cleanly.

The page-corner fallback is specifically designed for the case where paper-first
cropping has isolated the page but perspective foreshortening makes some fiducials too
faint to register as contours. That condition does not arise on pass_through images.

**`page.action == "reject"`** scans do not reach fiducial detection at all in the
updated pipeline — `_run_one_sheet` and `process_image` return early at page detection.

---

## 13. Known limitations and non-goals

This section documents explicit constraints so future readers do not interpret this slice
as a general fiducial-detection improvement.

1. **Frame-filling scans where `detect_page` returns `reject` are not addressed.**
   The 31-row benchmark contains 25 scans with `page=reject` (reasons: `not_rectangular_
   enough`, `no_quadrilateral`, `aspect_implausible`). These are close-up phone shots
   where the page nearly fills the frame and `detect_page` cannot find a clean page
   boundary against the sheet's own content. The page-corner fallback has no effect on
   them — they do not produce a page quad, so there are no corners to fall back to. This
   is a separate architectural problem requiring a different fix (e.g., page detection
   logic for frame-filling captures) and is explicitly deferred.

2. **The fallback only applies when `page.action == "crop"`.**
   `pass_through` and `reject` scans are ineligible for reasons documented in Section 12.

3. **The fallback is designed to reach a geometrically correct grid and confidence gate;
   it does not guarantee acceptance.**
   Simulation results: IMG_5319 reaches the confidence gate with 25/25 timing marks but
   `col_spacing_diff = 0.083` (threshold 0.08 — marginally over). IMG_4828CROP reaches
   the gate with 25/25 marks and `classifiable = 0.827` (threshold 0.85 — just under).
   Both scans are currently rejected at fiducial detection with no path to the gate. The
   improvement is real; end-to-end acceptance is not guaranteed and is not the bar for
   this slice.

4. **The 31-row manifest benchmark is expected to remain at 13 false_rejects after this
   slice.**
   Improvement is permitted but not required. The benchmark is a regression harness;
   its current 0 correctly_accepted / 13 false_reject baseline is a pre-existing
   condition present since the manifest was created (confirmed by running benchmark at
   commit `bdca9ff`, before paper-first work).

5. **The inset constants (70, 66) are empirical defaults derived from a single reference
   scan.**
   They may require re-measurement as additional `page=crop` + 4-real-fiducial reference
   scans become available. See Section 7.4 for the tuning trigger and method.

---

## 14. Validation plan

### 14.1 Smoke tests (direct processor.py calls, outside the manifest benchmark)

Run `process_image(image_bytes)` on each probe scan and assert:

| Scan | Expected `failed_stage` | Expected evidence |
|---|---|---|
| `IMG_5319.JPG` | `"confidence_gate"` (was `"fiducial_detection"`) | `confidence_metrics["marks_left"] == 25`, `confidence_metrics["marks_right"] == 25` |
| `IMG_4828CROP.JPG` | `"confidence_gate"` (was `"fiducial_detection"`) | `confidence_metrics["marks_left"] == 25`, `confidence_metrics["marks_right"] == 25` |
| `IMG_4828.JPG` | `"page_detection"` | N/A — page=reject, correctly rejected, out of scope |
| All-A pen reference | `None` (accepted) | All 75 answers = A, `failed_stage is None` |
| All-B pen reference | `"confidence_gate"` | Confidence metrics unchanged vs pre-change baseline |

Additionally assert: for IMG_5319 and IMG_4828CROP, the processor log line contains
`source=page_corners` (confirms provenance).

### 14.2 Benchmark regression check

```
python benchmark.py \
    --manifest benchmark_dataset/manifest.csv \
    --dataset benchmark_dataset \
    --out benchmark_results
```

Pass criteria:
- `false_reject ≤ 13` (current baseline — must not increase)
- `false_accept == 0` (must not introduce new false accepts)
- `correctly_accepted` may increase (not penalised)

### 14.3 Unit tests

Existing `TestDetectFiducials` tests in `test_fiducial.py` continue to pass — they test
the pure contour path which is unchanged in behaviour (only the corner-patch block is
removed).

New `TestDetectFiducialsWithFallback` class covers:
- Wrapper returns `source="fiducials"` when primary succeeds
- Wrapper returns `source="page_corners"` when primary fails and `page_corners` provided
- Wrapper returns `None` when primary fails and `page_corners` is `None`
- Estimated corners from `_estimate_fiducials_from_page_corners` are within tolerance
  of the real fiducial positions on the reference scan (sanity check against the
  measured values)

---

## 15. Implementation checklist

1. `constants.py` — add `FIDUCIAL_INSET_X_CANONICAL` and `FIDUCIAL_INSET_Y_CANONICAL`
2. `fiducial.py` — remove `_corner_centroid` and corner-patch block from `detect_fiducials`
3. `fiducial.py` — add `FiducialResult` dataclass
4. `fiducial.py` — add `_estimate_fiducials_from_page_corners` private helper
5. `fiducial.py` — add `detect_fiducials_with_fallback` wrapper
6. `processor.py` — update import; add `local_page_corners` in Stage 2.5 crop branch; replace Stage 3 call; update log message
7. `benchmark.py` — update import; insert page-detection block in `_run_one_sheet`; add `warp_source` to all return dicts; add `warp_source` field to `SheetReportEntry`; add `warp_source` to failure-index Markdown output
8. `diag.py` — update import; replace `detect_fiducials(img)` with `detect_fiducials_with_fallback(img, None)`
9. `main.py` — update import; replace `detect_fiducials(img)` with `detect_fiducials_with_fallback(img, None)`
10. `tests/test_fiducial.py` — verify existing tests still pass; add `TestDetectFiducialsWithFallback`
11. Run smoke tests (Section 14.1)
12. Run benchmark regression check (Section 14.2)
