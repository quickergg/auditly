# OMR Column-2 Detection Fix — Implementation Plan

**Date:** 2026-06-07
**Status:** Approved for implementation
**Supersedes scope from:** `2026-06-07-omr-column-detection-and-sharpness-design.md`
(prior document covered both column-2 fix and sharpness gate options; the
sharpness gate is deferred out of this slice)
**Predecessors:** `2026-05-29-omr-normalize-confidence-pipeline-design.md`,
`2026-06-05-omr-paper-first-detection-design.md`,
`2026-06-06-omr-fiducial-page-corner-fallback-design.md`

This document captures the final implementation scope for the column-2 fix
slice. The root-cause investigation and prior design documents are not
reproduced here. The plan is focused only on what changes in this slice.

---

## 1. Problem statement (brief)

`detect_column_bands` in `grid.py` merges the row-number text printed adjacent
to column 2 into the column-2 bubble band when the gap between text and the
first column-2 bubble is `< COL_BAND_MERGE_GAP` (= 120 px). On the PUP-Lopez
BSA template under crop-path warps, this gap measures **119 px** — one pixel
below the threshold. The merge produces a band 471 px wide; the true band is
324 px wide. Downstream, column-2 choice positions A–D land on row text and
gaps, not on bubbles, and `col_spacing_diff` rises to 0.16 (threshold 0.08),
rejecting otherwise-readable scans.

---

## 2. Fix: peak-strength sub-segment filter (Approach B)

### 2.1 Algorithmic change

Inside `detect_column_bands`, after the existing segment-detection and merge
steps and before the width filter, insert a peak-strength filter that
operates on each merged band:

```python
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
```

The existing width filter (`bands = [(a, b) for a, b in merged if b - a >
COL_BAND_MIN_WIDTH]`) is unchanged and now operates on the refined `merged`
list.

### 2.2 Final value: `COL_BAND_PEAK_RATIO = 0.40`

Justified quantitatively against measured ratios:

| Comparison | Observed range | Worst case |
|---|---|---|
| Text-peak : strongest-sub-peak ratio (must be **below** threshold) | 0.27, 0.32, 0.33 | **0.33** |
| Empty-outline : filled-bubble ratio (must be **above** threshold) | 0.55, 0.58 | **0.55** |

At 0.40:
- Text-rejection margin: 0.07 above 0.33 (21% relative)
- Empty-bubble keep margin: 0.15 below 0.55 (27% relative)

The asymmetric margins (more headroom on the empty-bubble keep side) match the
stated user preference for avoiding false-rejection of legitimate columns over
maximising text-rejection safety. Text that occasionally exceeds 0.33 under
adverse conditions and squeaks through the filter triggers the same downstream
behaviour as today (`col_spacing_diff` rises, confidence gate rejects with a
clear error). False-rejection of empty bubble columns has no comparable
backstop.

### 2.3 Files changed

| File | Change |
|---|---|
| `omr-service/constants.py` | Add `COL_BAND_PEAK_RATIO = 0.40` with documentation of the three measured ratios |
| `omr-service/grid.py` | Add the 10-line peak filter inside `detect_column_bands`; add `COL_BAND_PEAK_RATIO` to the existing `from constants import (...)` block |
| `omr-service/tests/_helpers.py` (new) | Module containing shared `skip_if_missing` helper |
| `omr-service/tests/test_integration_fallback.py` | Replace local `_skip_if_missing` with import from `_helpers` |
| `omr-service/tests/test_grid.py` (new) | T1–T4 unit tests (synthetic) |
| `omr-service/tests/test_column_band_correction.py` (new) | T5 integration test |

---

## 3. Test plan

Test classification:
- **BEHAVIORAL DIFF**: fails before the fix, passes after — directly validates the fix
- **NEW BEHAVIOUR**: tests behaviour the filter newly introduces (band shrinkage / multi-band cases)
- **REGRESSION GUARD**: passes both before and after — locks in calibration

| Test | Type | Before fix | After fix |
|---|---|---|---|
| T1 row-text exclusion (synthetic) | BEHAVIORAL DIFF | FAIL | PASS |
| T2 heavy-fill preservation (synthetic) | REGRESSION GUARD | PASS | PASS |
| T3 filter drops band (synthetic) | NEW BEHAVIOUR | FAIL | PASS |
| T4 multi-band independence (synthetic) | NEW BEHAVIOUR | FAIL | PASS |
| T5 reference scan integration (real scan) | BEHAVIORAL DIFF | FAIL | PASS |

### T1: row-text exclusion from col-2 band

Synthetic flat-image profile reproducing the IMG_5319 bug pattern (text peak
140 + 5 bubble peaks ~420, separated by 119 px). Asserts middle band starts at
the first bubble position (≥ 1100), not at the text position (~961).

### T2: heavy-fill preservation

Synthetic profile with A heavily filled (peak 900) and B–E outlined only
(peak 510). Ratio 0.567 matches the constraining all-A PT real-world
observation (0.58 ± 2%). Asserts the middle band still spans A–E with all 5
sub-segments retained at `COL_BAND_PEAK_RATIO = 0.40` (threshold 360; all
peaks > 360). This test locks in the 0.40 calibration: if a future developer
raises the ratio to 0.60, this test FAILS.

### T3: filter drops band below width

Synthetic profile where the middle band reduces to a single surviving
sub-segment (~58 px) after filtering, below `COL_BAND_MIN_WIDTH = 180`.
Asserts `detect_column_bands` returns `[]` (graceful failure path leading to
grid_detection rejection downstream).

### T4: multi-band filtering

Synthetic profile with weak text sub-segments in BOTH the left and middle
bands. Asserts the filter applies independently to each band, both bands
correctly excluding their text.

### T5: reference scan integration

Loads `ref_721a1abe` from
`uploads/omr/cmpfoyt430001cgxc3ae8yd2m/721a1abe-b77a-4ea8-85e4-a282914e5730.JPG`,
skipped via `_helpers.skip_if_missing` if file absent. Asserts
`result.failed_stage is None`, 75/75 answers extracted, all reading as "B".

---

## 4. Test helper structure

`omr-service/tests/_helpers.py` (new):

```python
"""Shared test helpers. Not a fixture module; functions are imported directly."""
import os
import pytest


def skip_if_missing(path: str, purpose: str = "") -> str:
    """Return path if file exists; else pytest.skip with a clear reason."""
    if not os.path.exists(path):
        msg = f"benchmark/upload file not present: {path}"
        if purpose:
            msg += f"  (test was verifying: {purpose})"
        pytest.skip(msg)
    return path
```

`test_integration_fallback.py` is modified to import from the shared helper
instead of defining `_skip_if_missing` locally. Both existing and new tests
use the same source; no test-to-test imports.

---

## 5. Implementation order — 3 commits

1. **`feat(omr): add COL_BAND_PEAK_RATIO constant`** — `constants.py` only,
   no behavioural change.
2. **`feat(omr): peak-strength sub-segment filter in detect_column_bands`** —
   `grid.py` change. Filter goes live in production. Existing tests continue
   to pass (none exercised the bug path).
3. **`test(omr): peak-strength filter unit and integration tests`** —
   `_helpers.py`, modified `test_integration_fallback.py`, new `test_grid.py`,
   new `test_column_band_correction.py`. These tests would have FAILED on
   commit 1 — they provide the regression gate for commit 2's behaviour.

Each commit independently revertable.

---

## 6. Scope confirmation

### IN SCOPE

- The `detect_column_bands` peak-strength filter.
- `COL_BAND_PEAK_RATIO` constant.
- Shared test helper extraction.
- T1–T5 test suite.

### DEFERRED — explicitly NOT in this slice

- Sharpness gate behaviour or threshold.
- Any confidence-gate threshold value (col_spacing, classifiable, pitch_diff,
  col_pitch range, sharpness floor).
- `BINARIZE_THRESHOLD`.
- Fiducial detection logic.
- Page detection logic.
- `.gitignore` housekeeping for `.JPEG` files.
- Benchmark dataset restoration.
- UI / error-message changes.

---

## 7. Success criteria

### 7.1 Algorithmic correctness

- T1, T3, T4 PASS (would FAIL without the filter).
- T2 PASSES (regression guard locking in the 0.40 calibration).
- All other existing unit tests continue to PASS.

### 7.2 Real-scan behaviour

- **ACCEPTANCE (ref_721a1abe only)**: T5 PASSES when the reference upload file
  is present. ref_721a1abe moves from `confidence_reject` to ACCEPT with 75/75
  B answers extracted. **This is the only scan whose acceptance status changes
  in this slice.**
- **COL-2 GEOMETRY (all three crop-path scans)**: manual probe re-run
  (`fid_inv/col_detection_analysis.py`) reports IMG_5319, IMG_5323, and
  ref_721a1abe col-2 choice centers within ±5 px of
  `[1135, 1202, 1269, 1336, 1403]`. This validates the fix is *working* on
  these scans even where acceptance still fails downstream at the sharpness
  gate.
- **PT REGRESSION**: manual probe confirms PT_allA_571cef62 col-2 centers
  UNCHANGED from current values. Acceptance remains as today (75/75 A with
  low_ocr_confidence flag).

### 7.3 Expected residual behaviour (intentional, per slice scope)

- **IMG_5319**: `col_spacing_diff` drops 0.163 → ≤ 0.01 ✓, but `sharpness 69.2`
  remains below `CONF_SHARPNESS_MIN = 80`. **Failure stage:** `confidence_gate`.
  **Failing metric changes** from `col_spacing_diff` to `sharpness`.
- **IMG_5323**: `col_spacing_diff` drops 0.162 → ≤ 0.01 ✓, but `sharpness 76.2`
  remains below 80. **Failure stage:** `confidence_gate`. **Failing metric
  changes** from `col_spacing_diff` to `sharpness`.
- **IMG_4828CROP**: `col_spacing_diff` was already passing (0.033); `sharpness
  32.9` remains the blocker. **Failure stage:** `confidence_gate`. **No change
  in failing metric.**
- **IMG_4828**: `page_detection` rejection (`rectangularity 0.799 < 0.90`) is
  upstream of any change in this slice. **No change.**
- **b6ed3474**: at production `BINARIZE_THRESHOLD = 60`, no primary fiducials
  detected and `page=pass_through` (no fallback eligible). **No change.**

### 7.4 No regression

`pytest omr-service/tests/ -v` — all existing tests continue to PASS,
including:

- 22 fiducial tests (`test_fiducial.py`)
- 3 integration smoke tests (`test_integration_fallback.py`) — failure stage
  remains `confidence_gate` for IMG_5319 / IMG_4828CROP, only the failing
  metric inside changes
- 9 processor tests (`test_processor.py`) — minus the pre-existing flaky one
- Benchmark tests
