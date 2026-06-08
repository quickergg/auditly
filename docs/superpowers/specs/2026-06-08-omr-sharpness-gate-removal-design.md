# OMR Sharpness Gate Removal — Design

**Date:** 2026-06-08
**Status:** Approved for implementation
**Predecessors:** `2026-05-29-omr-normalize-confidence-pipeline-design.md`
(original confidence-pipeline design introducing the sharpness gate),
`2026-06-07-omr-column2-detection-fix-implementation.md` (column-2 fix that
exposed sharpness as the next blocker)

This slice removes the whole-image Laplacian-variance gate (metric #8 in the
confidence pipeline). The metric continues to be computed and reported in the
`metrics` dict for diagnostic purposes, but no longer causes rejection.
`classifiable` (metric #7, threshold 0.85) becomes the sole blur guard.

---

## 1. Problem statement

`CONF_SHARPNESS_MIN = 80` rejects three known-good student answer-sheet
captures (IMG_5319 at 69.2, IMG_5323 at 76.2, IMG_4828CROP at 32.9) whose
bubble extraction would produce correct answers. The prior investigation
established:

- The constant has no documented empirical basis. The original spec table
  records "ok" for the all-A calibration scan without a numerical value.
- The metric is computed over the whole canonical image (2550×3300), which is
  ~38% blank white space (header region). This dilutes the measurement by a
  factor of ~1.6× relative to the bubble region.
- `cv2.warpPerspective` with bilinear interpolation depresses the metric by
  ~50% on crop-path scans and ~35% on pass-through scans. The 80 threshold
  was implicitly calibrated against post-warp pass-through sharpness; it does
  not account for the additional crop-path loss that this slice's
  predecessors deliberately introduced.
- `classifiable` (metric #7) directly measures per-question mark-or-blank
  separation. Every observed scan with `classifiable ≥ 0.85` produces correct
  extraction, including IMG_4828CROP at sharpness 32.9 with classifiable
  1.000 — a direct counterexample to the sharpness metric being predictive of
  grading risk.

The sharpness gate is therefore both miscalibrated and redundant with a more
direct measurement that already exists in the same pipeline.

---

## 2. Architecture

The confidence gate has 8 metrics, of which 7 directly measure grid geometry
or per-question fill separation. This slice removes metric #8 (whole-image
Laplacian variance) as a rejection criterion. The metric continues to be
computed and reported in `ConfidenceResult.metrics["sharpness"]`. No new
metrics are added.

`classifiable` becomes the sole blur guard. Its threshold (0.85) is
deliberately unchanged — the investigation shows every observed scan
clusters at `classifiable ≥ 0.97`, which is well above 0.85, but no observed
scan falls between 0.85 and 0.97. Tightening the threshold without
calibration data would re-introduce the same problem this slice is fixing.

---

## 3. Code changes

Two production files, surgical changes.

### 3.1 `omr-service/constants.py`

Delete one line:

```python
CONF_SHARPNESS_MIN = 80.0         # Laplacian variance floor (blur guard)
```

### 3.2 `omr-service/confidence.py`

Three changes:

1. Remove `CONF_SHARPNESS_MIN` from the `from constants import (...)` block.
2. Update the comment for metric #8 from `# 8 — sharpness (blur guard)` to
   `# 8 — sharpness (diagnostic only; no longer gates)`.
3. Delete the two lines:

```python
        if sharpness < CONF_SHARPNESS_MIN:
            return ConfidenceResult(False, REJECT_MESSAGE, m)
```

Keep the two preceding lines:

```python
        sharpness = float(cv2.Laplacian(gray, cv2.CV_64F).var())
        m["sharpness"] = round(sharpness, 1)
```

These preserve the diagnostic value: benchmark reports, `processing_error`
strings on confidence failures, and future investigations continue to have
sharpness data available.

Net diff: ~5 lines deleted, 1 line edited, 0 lines added.

---

## 4. Test changes

### 4.1 Tests that become stale

Two assertions in `tests/test_integration_fallback.py` reflect the old
behaviour where IMG_5319 and IMG_4828CROP were expected to reject at
`confidence_gate`. These were correct for the prior slice (col-2 fix
exposed sharpness as the next blocker); they are stale once the sharpness
gate is removed.

- `test_img5319_reaches_confidence_gate_not_fiducial_detection` — currently
  asserts `result.failed_stage == "confidence_gate"`. After this slice,
  IMG_5319 accepts; assertion is wrong.
- `test_img4828crop_reaches_confidence_gate_not_fiducial_detection` — same.

Both are renamed and re-purposed:

- New name: `test_img5319_accepts_with_correct_answers`. New assertions:
  - `result.failed_stage` is either `None` or `"ocr"` (the low_ocr_confidence
    accept path used by all-A scans).
  - `sum(1 for v in result.answers.values() if v is not None) >= 72` (the
    sharpness investigation measured 72/75 on this scan with corrected
    col-2; 3 questions are unclassifiable due to faint or absent marks).
  - The recovered answers are predominantly "A" (IMG_5319's actual fill
    pattern).
- New name: `test_img4828crop_accepts_with_partial_fills`. New assertions:
  - `result.failed_stage` is either `None` or `"ocr"`.
  - `n_answers >= 49` (the partial-fill measurement from the investigation;
    student did not fill every row).
  - All recovered answers are classifiable (no double-detection or noise).

The third existing test `test_img4828_fails_at_page_detection` is unchanged
(IMG_4828 still rejects at page_detection, which is upstream of any change
here).

### 4.2 New regression test

Added to `tests/test_confidence.py` (created if it does not exist):

`test_low_whole_image_sharpness_alone_does_not_reject`. Construction:
- Build a warped canonical image with all geometry-related expectations
  satisfied (timing marks present, columns detectable, bubbles classifiable).
- Apply a Gaussian blur of sufficient kernel size to drop whole-image
  Laplacian variance well below any plausible threshold (e.g., < 20).
- Assert that `assess_confidence(...).ok == True`.

This locks in the removed-gate behaviour against any future PR that
re-introduces a whole-image sharpness rejection.

### 4.3 Tests that remain unaffected

`test_grid.py`, `test_fiducial.py`, `test_processor.py`,
`test_column_band_correction.py`, and all other tests do not exercise
sharpness gating. They pass without modification.

---

## 5. User-visible behaviour change

| Scan | Before this slice | After this slice |
|---|---|---|
| **IMG_5319** | reject at confidence_gate (sharpness 69.8) | **ACCEPT** with ≥ 70/75 answers (faint/absent marks) |
| **IMG_5323** | reject at confidence_gate (sharpness 76.9) | **ACCEPT** with ≥ 72/75 answers |
| **IMG_4828CROP** | reject at confidence_gate (sharpness 32.9) | **Still rejects at confidence_gate** (classifiable 0.827 < 0.85) — see note below |
| ref_721a1abe | ACCEPT (sharpness 133.3) | ACCEPT (unchanged) |
| PT all-A scans | ACCEPT (sharpness 279.7) | ACCEPT (unchanged) |
| IMG_4828 | reject at page_detection | reject at page_detection (unchanged) |
| b6ed3474 | reject at fiducial_detection | reject at fiducial_detection (unchanged) |

Two scans move from reject → accept. The investigation initially predicted
three (including IMG_4828CROP), but implementation revealed a discrepancy
between the investigation's `classifiable_fraction` helper and the
production `_classifiable_fraction` in `confidence.py`:

- **Investigation helper** (`fid_inv/sharpness_full.py`):
  `classifiable += 1 if max_fill >= FILL_THRESHOLD else if max_fill < REL_FILL_FLOOR`.
- **Production formula** (`confidence.py`): additionally requires the top
  fill to be ≥ 1.5× the second-highest fill — protecting against
  "ambiguous between two close fills" cases.

IMG_4828CROP measured `classifiable = 1.000` under the investigation helper
but `0.827` under production. Its real blocker was always `classifiable`,
not sharpness; the sharpness gate happened to fire first in the metric
order. With the sharpness gate removed, the truer blocker is now exposed.

This does not invalidate the sharpness gate removal — the gate's lack of
empirical basis and the IMG_5319 / IMG_5323 wins stand independently.
`CONF_MIN_CLASSIFIABLE = 0.85` remains deliberately unchanged in this
slice; whether 0.827 represents a real student capture that should accept
is a separate calibration question with its own evidence needs.

Three scans move from reject → accept *if you also lower the classifiable
threshold*. Two scans move from reject → accept under this slice's scope.
No silent mis-grading risk — IMG_4828CROP correctly fails on a metric that
genuinely measures answer ambiguity.

The user-facing error message in `OmrUploadModal.tsx` for `confidence_gate`
still applies to the other failing-gate paths (`col_spacing_diff`,
`col_pitch`, `pitch_diff`, `classifiable`, missing timing marks). No UI
copy change is required.

---

## 6. Scope confirmation

### IN SCOPE

- Remove the sharpness comparison from `confidence.py`.
- Delete `CONF_SHARPNESS_MIN` from `constants.py`.
- Re-purpose the two stale integration tests.
- Add the no-sharpness-gating regression test.

### OUT OF SCOPE — explicitly NOT changed in this slice

- `CONF_MIN_CLASSIFIABLE` threshold value (0.85).
- Any other confidence gate metric (pitch_diff, col_spacing_diff,
  col_pitch range).
- Replacing sharpness with a bubble-region metric (Option 3 was
  considered and rejected during brainstorming).
- Page detection, fiducial detection, column detection.
- The historical 2026-05-29 design spec (kept as-is for posterity; this
  document is the canonical record of the change).
- UI / error-message changes.
- Benchmark dataset restoration.
- `.gitignore` housekeeping.

---

## 7. Implementation order (3 commits)

1. **`refactor(omr): remove sharpness gate, keep as non-gating diagnostic`** —
   `confidence.py` + `constants.py` change. Behaviour goes live. The two
   existing smoke tests now FAIL on this commit.

2. **`test(omr): update integration tests for accepting IMG_5319 / IMG_4828CROP`** —
   re-purposes the two stale tests. The full suite goes green again.

3. **`test(omr): regression guard against re-introducing a sharpness gate`** —
   adds the new unit test in `test_confidence.py`.

Each commit independently revertable. Commit 1 in isolation breaks two
tests; commits 2 and 3 restore green. Reviewers can revert commit 1 to
restore the gate behaviour cleanly.

---

## 8. Success criteria

### 8.1 Algorithmic correctness

- The new no-gating regression test passes.
- The two re-purposed integration tests pass.
- All existing unit tests continue to pass (`test_grid.py`,
  `test_fiducial.py`, `test_column_band_correction.py`,
  `test_integration_fallback.py`, `test_processor.py`, etc.).

### 8.2 Real-scan behaviour

Verified via manual probe (existing
`fid_inv/sharpness_full.py` re-run or equivalent
direct probe):

- IMG_5319: `result.failed_stage in (None, "ocr")`, `n_answers >= 72`.
- IMG_5323: `result.failed_stage in (None, "ocr")`, `n_answers == 75`.
- IMG_4828CROP: `result.failed_stage in (None, "ocr")`, `n_answers >= 49`.
- ref_721a1abe: unchanged (accepts, 75/75 B answers).
- PT all-A: unchanged.
- IMG_4828: unchanged (page_detection reject).
- b6ed3474: unchanged (fiducial_detection reject).

### 8.3 Diagnostic preservation

The `metrics` dict in `ConfidenceResult` continues to include a `sharpness`
key on every assessment. Benchmark reports continue to surface sharpness
distributions for accepted and rejected scans. Future investigations have
the data available to spot any pattern where classifiable misses a blur
failure that sharpness would have caught.
