# OMR Normalize → Confidence-Gated Pipeline — Design (Revised)

**Date:** 2026-05-29
**Status:** Approved (design phase)
**Supersedes the column half of:** `2026-05-29-omr-timing-mark-grid-detection-design.md`
**Component:** `omr-service/`

## Why this revision

The timing-mark grid design assumed bubble-to-mark positions are scan-invariant.
Validation against two real phone scans disproved this: the same physical
features land at different canonical positions on a crumpled scan (all-B) vs a
flat one (all-A), because a single homography cannot flatten non-planar paper.
Three column-placement methods (fixed fractions, projection peaks, band-extent)
all read the flat all-A correctly but failed the crumpled all-B.

**Decision:** Stop trying to read arbitrarily-curved sheets. Adopt a
**Capture → Normalize → OMR → Confidence gate → Accept/Reject** pipeline that
reads reasonably-flat scans accurately and **reliably rejects** poor captures
with a clear re-scan message. Accuracy and trustworthiness over coverage:
prefer rejecting a bad capture to emitting a wrong grade.

Timing-mark **row** detection (rows were never the problem) is retained.

## Pipeline

```
Capture → Normalize → OMR (rows + columns) → Confidence gate → Accept | Reject
```

### Stage A — Normalize
1. Decode + validate resolution/aspect/DPI (exists).
2. Detect 4 fiducials (exists).
3. Perspective-warp to canonical 2550×3300 (exists; = auto-crop + deskew + perspective correction).
4. **NEW — flat-field illumination correction:** `flat = divide(gray, GaussianBlur(gray, sigma≈51), scale=255)`. Removes shadows/lighting gradients so marks and outlines threshold consistently. Detection runs on `flat`; fill sampling also uses `flat`.

### Stage B — OMR grid (on the normalized image)
- **Rows:** timing-mark periodicity → 25 per-row `(left_pt, right_pt)` anchors. (Implemented: `detect_row_anchors`, Tasks 1–3.)
- **Columns:** per-scan `detect_column_centers(flat, anchors)`:
  - Project dark pixels over the timing-mark row band → profile `D(x)`; restrict to between the marks.
  - Split into 3 page-column bands by merging activity across small internal dips (<120px) and splitting on the wide inter-column gaps.
  - Per band `[x_lo, x_hi]`: `A_center = x_lo + r`, `E_center = x_hi − r` (r = ring radius ≈27px), 5 choices evenly spaced.
- **Grid build:** for each row r, choice column c: `x = column_center[c]`; `y` interpolated along row r's left→right line at that x (preserves skew).

### Stage C — Confidence gate (measurable thresholds)

Compute metrics; **accept only if all pass**, else reject with:
> "Scan quality is too poor for reliable grading. Please place the answer sheet on a flat surface and retake the photo."

| # | Metric | Reject condition | Catches | all-A | all-B |
|---|--------|------------------|---------|-------|-------|
| 1 | Timing marks per margin | < 23 / 25 either side | occlusion | 25/25 | 25/25 |
| 2 | Comb fit max residual | > 12 px either margin | row distortion | ~0 | — |
| 3 | **L vs R mark pitch** | rel. diff > 6 % | **skew/curvature** | 0.0 % | **8.0 %** ✗ |
| 4 | Column bands found | ≠ 3 | column failure | 3 | 3 |
| 5 | **Page-column center spacing uniformity** | the two inter-column gaps differ > 8 % | **curvature/misplacement** | 0.2 % | **11.5 %** ✗ |
| 6 | Intra-band column pitch | outside 55–80 px | bad column fit | ok | — |
| 7 | Fill separation | < 85 % of questions confidently mark-or-blank | blur/ambiguity | ok | — |
| 8 | Sharpness (Laplacian variance) | below SHARPNESS_MIN | blur | ok | — |

Metrics #3 and #5 are the curvature catchers and were validated to separate the
two reference scans (numbers above are measured). #1, #2, #4, #6 are structural
sanity. #7, #8 catch blur/ambiguity. Threshold constants live in `constants.py`.

**A rejected scan never returns answers** — it returns `processing_error`
and `failed_stage="confidence_gate"` (or `grid_detection`), surfaced as ERROR.

## Components

- **`grid.py`**: `detect_row_anchors` (done), `_edge_column_marks` (done),
  add `detect_column_centers(flat, anchors)` and `build_bubble_grid(anchors, column_centers)`.
- **`normalize.py` (new)**: `flat_field(warped) -> gray` illumination correction.
- **`confidence.py` (new)**: `assess_confidence(flat, anchors, column_bands, matrix) -> ConfidenceResult(ok, reason, metrics)`.
- **`bubbles.py`**: `sample_all_bubbles(img, grid)` (per-scan positions).
- **`processor.py`**: stages — warp → flat_field → detect_row_anchors → detect_column_centers → build grid → sample → assess_confidence → (reject | extract_answers).
- **`constants.py`**: add normalize/confidence thresholds; remove `COLUMN_FRACTIONS`, `GRID_TOP`, `ROW_PITCH`, `COLUMN_CHOICE_X`.
- **`diag.py`**: use detected grid + print confidence metrics.
- **UI `OmrUploadModal.tsx`**: humanize `confidence_gate` / `grid_detection_failed`.

## Measurable acceptance criteria (the bar)

1. **all-A (flat)** → ACCEPT, reads ≥ 70/75 correct, 0 wrong.
2. **all-B (crumpled)** → REJECT (`failed_stage` set, no answers).
3. Confidence thresholds tuned so #1 and #2 hold with margin.
4. Unit tests for column detection, each confidence metric, and grid building.
5. Full pipeline reject test (synthetic distorted sheet) returns the reject error.

## Out of scope / follow-ups

- Reading severely curved/crumpled sheets (rejected by design).
- Handwritten student-number OCR (Tesseract-limited; roster Levenshtein tolerates it).
- Faint-mark recovery (already validated) re-confirmed on all-A, committed with this work.
- A varied A–E + blanks + double validation sheet for full choice coverage.
