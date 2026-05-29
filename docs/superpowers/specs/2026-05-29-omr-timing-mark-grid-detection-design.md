# OMR Timing-Mark-Anchored Grid Detection — Design

**Date:** 2026-05-29
**Status:** Approved (design phase)
**Component:** `omr-service/`

## Problem

The OMR bubble pipeline locates bubbles using **fixed canonical coordinates**
(`GRID_TOP`, `ROW_PITCH`, `COLUMN_CHOICE_X` in `constants.py`) applied after a
4-point perspective warp. This is architecturally fragile and was proven so on
2026-05-29:

- An all-A reference scan read 70/75 correctly.
- An all-B reference scan (same sheet, photographed at a different tilt) read
  only **25/75** — column 1 and all rows were perfect, but columns 2 and 3
  drifted left ~70px / ~155px, so B was misread as A / E / blank.

**Root cause:** a 4-corner perspective warp only pins the 4 fiducial corners;
the sheet interior drifts with phone-photo tilt, lens distortion, and paper
curvature. Coordinates calibrated to one scan cannot generalize. ~5 prior
calibration rounds plus a measurement-based recalibration all failed the same
way — confirming the architecture, not the numbers, is the problem.

## Goal

Replace fixed coordinates with a **per-scan, timing-mark-anchored grid** so the
reader is robust to the skew, curvature, and lighting of uncontrolled phone
photos. When the grid cannot be located confidently, **reject the sheet for
re-scan** rather than risk silently-wrong grades.

## Constraints & decisions (from brainstorming)

- **Capture method:** uncontrolled phone photos (arbitrary angle, varied
  lighting, possible curvature). Maximum robustness required.
- **Failure policy:** reject the sheet (mark ERROR with a specific reason).
  No fixed-coordinate fallback. No best-effort guessing.
- **Pure arithmetic / CV only** — no AI (project constraint).

## Core geometric idea

The PUP-Lopez sheet has timing marks down **both** margins, one per bubble row.
Each row's 15 bubble centers lie on the straight segment between that row's left
mark and right mark. A bubble at column-fraction `f` is:

```
center = left_mark + f * (right_mark - left_mark)
```

This yields both x and y, so per-row skew is captured automatically (a row whose
right mark is lower than its left tilts with it). The 15 fractions are
dimensionless template constants — scale/rotation/skew invariant — replacing the
fragile absolute `COLUMN_CHOICE_X`.

**Assumption:** each row is modeled as a *straight* line between its two marks.
This corrects skew and mild curvature. A severely bowed row mid-page is not
perfectly modeled (no marks exist between the 3 page-columns to anchor the
middle); the sample radius absorbs small residuals, and severe cases are
rejected by the fit-quality gate.

## Architecture & data flow

A new stage sits between warp and sampling:

```
decode → validate → fiducials → warp → [NEW] detect_row_anchors(warped)
                                                │
                                                ├─ None → reject (ERROR + reason)
                                                └─ 25 (left_pt, right_pt) pairs
                                                        → build_bubble_grid(anchors) → (75,5,2)
                                                        → sample_all_bubbles(warped, grid)
                                                        → extract_answers
```

## Components

### New: `omr-service/grid.py`
Single responsibility: timing-mark detection + grid building.

- `detect_row_anchors(warped) -> list[tuple[Point, Point]] | None`
  Returns 25 `(left_point, right_point)` pairs, or `None` with a reason on
  low confidence.
- `build_bubble_grid(anchors) -> np.ndarray`  shape `(75, 5, 2)`
  Interpolates the 15 column-fractions along each row's left→right segment.
  (Question index = page_column*25 + row; choice index 0–4 within that
  page-column's 5 fractions.)

### Modified: `omr-service/bubbles.py`
`sample_all_bubbles(warped, grid)` takes a `(75,5,2)` positions array and
samples `compute_fill_ratio` at each. The fixed-constant path is removed.

### Modified: `omr-service/processor.py`
Add the grid-detection stage. On `None`, return
`SheetResult(processing_error="grid_detection_failed: <reason>",
failed_stage="grid_detection")`. Remove the now-obsolete all-zero bubble-grid
warning (~line 225).

### Modified: `omr-service/constants.py`
- Add `COLUMN_FRACTIONS` (15 dimensionless ratios).
- Add `EXPECTED_ROWS = 25` and timing-mark detection params (margin search
  width, mark area/aspect/fill bounds, min-marks-to-accept = 23, pitch band,
  max residual).
- Remove/deprecate `GRID_TOP`, `ROW_PITCH`, `COLUMN_CHOICE_X` for sampling.

### Modified: `omr-service/diag.py`
Use the detected grid for the overlay and fill matrix (our main validation
tool must reflect the new model).

### Modified: UI error mapping
Add a friendly `humanizeError` mapping for `grid_detection_failed` (e.g.
"Couldn't locate the grid — re-scan flatter / fully in frame"). The ERROR
status path itself already exists in `route.ts`.

## Detection algorithm (`detect_row_anchors`)

1. **Candidate marks per margin.** Binarize (inverted). Search a generous
   margin region each side (not a fixed narrow band). Collect dark blobs via
   contours filtered to timing-mark shape: area in expected range, aspect
   ~0.3–3.5, fill > 0.6 (solid). Rejects the page-edge shadow (large,
   non-solid, irregular) and stray text.
2. **Fit periodic sequence.** Estimate pitch from median candidate spacing.
   Fit `y_k = y0 + k*pitch`, k=0..24. Snap candidates to slots; an empty slot
   is a gap, interpolated from the line fit (tolerates 1–2 occluded marks).
   Compute residuals of matched marks.
3. **Confidence gate (both margins).** Accept only if: ≥23/25 slots have a
   real (non-interpolated) mark; pitch within expected band; max residual
   small. Else return `None` with a specific reason
   (e.g. `"only 19/25 left timing marks found"`).
4. **Pair into rows.** Both sides fitted to 25 ordered slots → pair by slot
   index. Safe because both are sorted top-to-bottom and gated to 25.

**Adaptive right band:** locate right marks by strongest periodic dark signal
in the right ~15% (probe showed they can land ~200px in from the edge on a
tilt); the shadow fails periodicity and is excluded.

The fit-quality metrics ARE the confidence signal — no separate heuristic.

## Column-fraction calibration (one-time, dev-time)

A script (extend `measure.py`), NOT part of the runtime path:

1. Take a clean, near-flat reference scan (all-A or all-B).
2. Detect that scan's row anchors with the new detector.
3. Detect true bubble x-centers (existing `measure.py` circle/projection).
4. Per row: `FRACTION[c] = (bubble_x[c] - left_x) / (right_x - left_x)`;
   average across the 25 rows.
5. Store the 15 averaged fractions in `constants.py`.

**Sanity guard:** verify the calibrated fractions match the expected regular
pattern (5 evenly-spaced choices per page-column, 3 regular page-columns)
before trusting them.

## Error handling

- `detect_row_anchors` → `None` + reason → ERROR sheet with
  `failed_stage="grid_detection"`.
- Rides the existing `processing_error` → `matchStatus="ERROR"` path in
  `route.ts`; UI shows a humanized chip.
- No fallback to fixed coordinates (per failure policy).

## Testing

**`tests/test_grid.py` (new), unit:**
- Periodicity fitter: clean 25; 25-with-1-gap (interpolates); 19/25 (rejects);
  doubled/halved pitch (rejects); shadow blob present (ignored).
- `build_bubble_grid`: known anchors + fractions → expected (x,y) within
  tolerance; skewed anchor pair → row tilts correctly.

**Integration (acceptance):** full pipeline on both reference scans →
all-A reads 75/75 = A, all-B reads 75/75 = B, zero column drift. (Current code:
all-B = 25/75.)

**Reject test:** scan with masked marks → `grid_detection_failed`, no answers.

**Regression:** `test_answers.py`, `test_bubbles.py` updated for the new
`sample_all_bubbles(warped, grid)` signature; all stay green.

## Acceptance criteria

1. Both reference scans: 100% correct, 0 drift.
2. Tilted/curved scans either read correctly or cleanly reject (never silently
   wrong).
3. All unit + integration tests green.

## Out of scope / follow-ups

- The faint-mark recovery change (relative per-row fallback + `"faint"`
  BubbleIssue) is already validated but uncommitted; re-confirm the 0.15/2.0
  thresholds against both reference sheets once the grid is reliable, then
  commit together with this work.
- Handwritten student-number OCR remains Tesseract-unreliable; roster matching
  (Levenshtein ≤ 2) already tolerates it. Not addressed here.
- A varied A–E + blanks + double validation sheet is still wanted for full
  choice-position coverage.
