# OMR Paper-First Page Detection — Design

**Date:** 2026-06-05
**Status:** Approved (design phase)
**Component:** `omr-service/`
**Builds on:** `2026-05-29-omr-normalize-confidence-pipeline-design.md`

## Problem

`detect_fiducials` scales its area filter by the **input image** dimensions:

```python
scale = (h * w) / (CANONICAL_W * CANONICAL_H)
min_area = FIDUCIAL_MIN_AREA * scale
```

This implicitly assumes the input image *is* the page. In real phone photos
the page covers only 30–60% of the frame, which over-inflates `min_area` by
the inverse of the page-fraction. Real fiducials (~3300–4400 px² on a
3024×4032 photo) fall below the scaled threshold (5800 px²) and the primary
detection finds zero candidates. The fragile corner-patch fallback is then
invoked and works only by accident — it finds "dark pixels in a 15% corner
patch" rather than fiducial shapes, succeeding when the table is dark enough
or sheet-edge shadow happens to land in the patch, and failing silently when
neither applies (e.g. IMG_4828's medium-gray table where the TL patch
contains zero dark pixels).

**Empirically confirmed:** manually cropping IMG_4828 to its page region
made the whole downstream pipeline succeed cleanly (25 row anchors, 15
columns, all geometric confidence metrics healthy). The OMR algorithms are
sound; the failure is upstream — the pipeline assumes image dimensions
≈ page dimensions, which breaks when the photo includes background.

## Goal

Add a new stage that locates the page in the input image and, when needed,
crops the image to the page's bounding box *before* the existing
`detect_fiducials` runs. This restores the image-is-page assumption that the
rest of the pipeline depends on, without touching `detect_fiducials` itself.

## Architecture & data flow

```
decode → validate → [NEW] detect_page → crop (if needed) →
detect_fiducials → warp → flat_field → grid → sample → confidence → answers
```

The new stage produces one of three actions:

- **`crop`** — page detected with clear boundary inside the frame. The image
  is sliced to the axis-aligned bounding box of the page corners and fed to
  `detect_fiducials`.
- **`pass_through`** — page fills ≥ 90% of the frame. No crop applied. The
  existing pipeline runs on the full image (which already approximately
  satisfies the image-is-page assumption).
- **`reject`** — no valid page found. The sheet is hard-rejected with a
  specific reason; no further pipeline stages run.

The three-outcome model exists because tightly-framed scans (all-A, all-B
reference, IMG_4828CROP) have the page covering 92–99.9% of the frame —
they don't have a scaling problem and don't need cropping. Only
loosely-framed scans (IMG_4828, IMG_5319 at 60–67% coverage) need the crop.
Pass-through preserves the existing behaviour on tightly-framed scans
without changing anything; crop fixes the loosely-framed scans.

## New module: `omr-service/page_detect.py`

Single responsibility — locate the page and decide what to do with it.

```python
@dataclass
class PageDetection:
    action: str                              # 'crop' | 'pass_through' | 'reject'
    corners: list[tuple[int, int]] | None    # [TL, TR, BR, BL] when action='crop'
    reason: str                              # specific descriptor (see below)
    metrics: dict                            # area_frac, shape_ratio, rectangularity, vertex_count

def detect_page(img: np.ndarray) -> PageDetection: ...
def crop_to_page_bbox(img: np.ndarray, corners) -> np.ndarray: ...
```

## Algorithm — `detect_page`

1. **Preprocess.** Convert BGR → grayscale, then Gaussian blur with a 5×5
   kernel to suppress JPEG noise. **No flat-field correction** — empirical
   testing showed flat-field destroys page-vs-background contrast (lifts the
   dark background toward white) and breaks Otsu.
2. **Threshold.** `cv2.threshold(gray, 0, 255, THRESH_BINARY | THRESH_OTSU)`.
   Otsu auto-adapts to whatever the page-vs-background contrast happens to
   be — no hand-tuned threshold to break across different surfaces.
3. **Find candidates.** `cv2.findContours(binary, RETR_EXTERNAL)`. Iterate
   contours sorted largest → smallest.
4. **Per-contour validation gates.** For each contour:
   - `area_fraction = contour_area / image_area`. Skip if
     `< PAGE_AREA_FRAC_MIN`.
   - **Epsilon cascade approximation:** try `approxPolyDP(c, eps * perimeter)`
     with `eps ∈ {0.02, 0.03, 0.04}` (real scans need looser approximation
     when edges have slight kinks). Skip the contour if no epsilon produces
     exactly 4 vertices that pass `cv2.isContourConvex`.
   - **Shape ratio** (rotation-invariant): `rect = cv2.minAreaRect(contour);
     shape_ratio = min(rect.width, rect.height) / max(rect.width, rect.height)`.
     Skip if not in `[PAGE_SHAPE_RATIO_MIN, PAGE_SHAPE_RATIO_MAX]`.
   - **Rectangularity:** `contour_area / minAreaRect_area`. Skip if
     `< PAGE_RECTANGULARITY_MIN` (rejects irregular blobs and merged
     page+glare shapes whose rotated bbox includes the glare).
5. **Decide.** For the first contour that passes all gates:
   - If `area_fraction > PAGE_PASS_THROUGH_FRAC_MIN` → action=`'pass_through'`,
     corners=None.
   - Else → action=`'crop'`, corners=ordered TL/TR/BR/BL.
6. **Reject.** If no contour passes any gate, action=`'reject'` with the
   most-specific failure reason from the highest-area candidate.

**Corner canonicalisation.** `approxPolyDP` returns the 4 vertices in
arbitrary rotation order. Standard ordering:
- `TL = argmin(x + y)`
- `BR = argmax(x + y)`
- `TR = argmax(x − y)`
- `BL = argmin(x − y)`

Robust for any orientation up to ~45° rotation.

## Crop strategy

```python
def crop_to_page_bbox(img, corners):
    xs = [c[0] for c in corners]; ys = [c[1] for c in corners]
    return img[min(ys):max(ys)+1, min(xs):max(xs)+1]
```

Pure NumPy slice — no warping, no interpolation. The cropped image's
dimensions now correspond to the page's pixel dimensions, restoring the
image-is-page assumption that `detect_fiducials`'s area filter relies on.

**Why axis-aligned bbox, not a perspective rectification:** zero interpolation
preserves sharpness (the downstream Laplacian-variance gate is sensitive to
re-sampling). Residual background in the bbox corners (when the page is
rotated within frame) doesn't confuse `detect_fiducials` — its aspect, fill,
and area gates don't latch onto uniform background patches.

## Named gate constants (initial defaults)

All gates live in `constants.py` with comment blocks documenting (a) the
empirical observation that produced the value and (b) the failure-mode
meaning when tripped. These are **initial defaults**, not immutable limits.
Tuning trigger: ≥2 valid scans failing the same gate.

| Constant | Initial value | Empirical basis |
|---|---|---|
| `PAGE_AREA_FRAC_MIN` | 0.15 | Rejects sub-15% noise blobs; below the smallest plausible page in frame. |
| `PAGE_SHAPE_RATIO_MIN` | 0.70 | Letter ratio 0.773 minus ~5% slack. Observed range across 5 scans: 0.743–0.799. |
| `PAGE_SHAPE_RATIO_MAX` | 0.82 | Letter ratio 0.773 plus ~5% slack. Rejects phones (~0.46), credit cards (~0.63). |
| `PAGE_RECTANGULARITY_MIN` | 0.90 | Clean rectangles ≥ 0.92 on 4/5 scans; IMG_4828 with glare hit 0.80. |
| `PAGE_PASS_THROUGH_FRAC_MIN` | 0.90 | Conservative starting point. Data shows 92%+ scans work without crop; 67% scans need crop. Real safe boundary unknown in 67–92% gap; bias toward crop. |

## Reject reasons (specific, not generic)

Listed in order of how the validation gates can fail. The reject reason goes
to logs + benchmark artifact JSON; the user-facing message is generic
("Cannot locate the answer sheet — place it on a contrasting background
fully in frame").

- `no_quadrilateral` — no contour produced exactly 4 vertices under any
  epsilon in the cascade.
- `quad_not_convex` — 4 vertices found but the polygon is concave (rare;
  shouldn't happen after the convexity check, but kept for completeness).
- `region_too_small` — best candidate `area_fraction < PAGE_AREA_FRAC_MIN`.
- `aspect_implausible` — `shape_ratio` out of `[PAGE_SHAPE_RATIO_MIN,
  PAGE_SHAPE_RATIO_MAX]` (wrong shape for an answer sheet).
- `not_rectangular_enough` — `rectangularity < PAGE_RECTANGULARITY_MIN`
  (merged with bright noise / glare).

The reject reason carries the failing contour's actual metrics so the
benchmark log shows what value was observed.

## Integration with `processor.py`

Insert between Stage 2 (validate) and Stage 3 (fiducial):

```python
# ── Stage 2.5: Page detection ────────────────────────────────────
page = detect_page(img)
logger.info("[%s] page detection — action=%s reason=%s metrics=%s",
            tag, page.action, page.reason, page.metrics)
_save_artifact("02a_page_binary", page_binary, tag)            # DEBUG_OMR
_save_artifact("02b_page_overlay", page_overlay, tag)          # DEBUG_OMR

if page.action == "reject":
    return SheetResult(
        processing_error=f"page_not_detected: {page.reason}",
        failed_stage="page_detection",
    )

if page.action == "crop":
    img_for_fiducial = crop_to_page_bbox(img, page.corners)
    _save_artifact("02c_page_cropped", img_for_fiducial, tag)  # DEBUG_OMR
else:  # pass_through
    img_for_fiducial = img

# ── Stage 3: Fiducial detection (unchanged) ──────────────────────
corners = detect_fiducials(img_for_fiducial)
# ... rest of pipeline unchanged
```

`detect_fiducials` and every stage downstream are **unmodified**. The crop
restores the scaling assumption they already rely on.

## Diagnostics

When `DEBUG_OMR=1`:
- `02a_page_binary.jpg` — Otsu binary mask (so we can see what the threshold
  picked).
- `02b_page_overlay.jpg` — original image with the detected quad drawn in
  green, corners labelled TL/TR/BR/BL, and the metrics dict text-overlaid
  (`area_frac`, `shape_ratio`, `rectangularity`).
- `02c_page_cropped.jpg` — the actual bbox crop fed to `detect_fiducials`
  (saved only when `action='crop'`).

The benchmark harness (`benchmark.py`) records the `PageDetection.metrics`
dict in every per-failure `confidence.json` artifact, so future benchmark
investigations can see exactly which gate fired and with what value.

The processor's `INFO` log line includes `action`, `reason`, and `metrics`
for every scan (regardless of `DEBUG_OMR`).

## UI / error mapping

Add to `humanizeError` in `OmrUploadModal.tsx`:

```tsx
if (code.startsWith("page_not_detected"))
  return "Cannot locate the answer sheet — place it on a contrasting background, fully in frame, with no glare.";
```

The error code surfaces as the standard ERROR sheet status; the chip shows
the human-readable message; the raw `page_not_detected:<reason>` code is
shown in monospace for diagnosis.

## Validation set (acceptance bar)

| Scan | Predicted action | Predicted downstream | Required behaviour |
|---|---|---|---|
| IMG_4828 (glare) | `reject` | (none) | `failed_stage="page_detection"`, reject reason contains "rectangularity" or "shape" |
| IMG_4828CROP | `pass_through` | Identical to current | Pipeline behaviour unchanged from current main |
| IMG_5319 (loose framing) | `crop` | Fiducials via primary path | `detect_fiducials` no longer falls back; downstream confidence gate may still reject (curvature) but for the correct reason, not for fiducial failure |
| all-A pen reference | `pass_through` | 75/75 A read | Identical to current main behaviour |
| all-B pen reference | `pass_through` | Hard reject at confidence gate | Identical to current main behaviour |

The unit-test suite adds `tests/test_page_detect.py` covering each gate
independently with synthetic inputs (white page on black, white page on
white, glare blob attached to page, undersize, oversize, non-quad,
non-convex). Integration tests run all 5 real scans through `process_image`
and assert the predicted outcome from the table above.

## Out of scope / follow-ups

- **Canny + Hough-line edge detection** as a secondary path when Otsu fails
  (e.g. very low contrast paper-on-paper). Deferred until a real scan
  surfaces the failure mode that justifies it.
- **Perspective rectification** to a paper-rectangle intermediate before
  fiducial detection. Adds an interpolation step that risks the sharpness
  gate; not justified by current evidence.
- **Multi-paper resolution beyond "largest passing wins."** If real scans
  show two sheets of similar size confusing the detector, revisit. Currently
  documented as "capture only one sheet at a time."
- **Adaptive thresholding** instead of global Otsu. Same justification —
  no current evidence the global threshold is the failure mode.

## Constraints / non-goals

- **No ML.** Pure CV (Otsu + contour + geometric gates).
- **No new dependencies.** Uses only existing `cv2` and `numpy`.
- **No changes to `fiducial.py`, `grid.py`, `bubbles.py`, `confidence.py`,
  `answers.py`, or `normalize.py`.** Paper-first is purely additive — it
  feeds the existing pipeline a better-conditioned input.
