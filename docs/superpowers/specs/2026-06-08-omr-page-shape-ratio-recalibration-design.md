# OMR Page-Detection `shape_ratio` Bounds Recalibration — Design

**Date:** 2026-06-08
**Status:** Approved for implementation
**Predecessors:** `2026-06-05-omr-paper-first-detection-design.md` (introduced
`PAGE_SHAPE_RATIO_MIN/MAX`)

This slice recalibrates the page-detection `shape_ratio` gate against an
empirical distribution of 71 scans on disk. The current bounds (0.70–0.82)
were set as "Letter ±5%" without empirical evidence and reject many real
student captures of the PUP-Lopez BSA answer sheet.

---

## 1. Problem statement

Production page-detection rejects visibly clean student captures at
`shape_ratio` 0.83–0.87, which is just above the current `PAGE_SHAPE_RATIO_MAX
= 0.82` upper bound. User testing on 2026-06-08 showed 2 of 6 uploaded scans
failed at `page_detection: aspect_implausible` purely because of this gate
(b914b582 at 0.8433, cd8ff3f4 at 0.8511). Both are well-framed photos of the
sheet on a contrasting background with all four fiducials visible.

A distribution sweep of 71 scans on disk (benchmark dataset + uploads)
reveals:

| Bucket | Count (with disk duplicates) | shape_ratio range | Outcome |
|---|---|---|---|
| Below current MIN (0.70) | 1 | 0.6783 | reject: aspect_implausible (IMG_5311) |
| Inside current bounds | ~35 | 0.7142–0.7993 | most accept; 5 reject for other reasons (no_quadrilateral, not_rectangular_enough) |
| **Just above MAX (0.82)** | **~20** | **0.8295–0.8657** | **All reject: aspect_implausible — includes real student captures** |
| Far above MAX (≥ 0.92) | ~8 | 0.9261–0.9978 | reject: aspect_implausible (extreme outliers) |

The `0.83–0.87` band contains real-world captures including b914b582,
cd8ff3f4, IMG_5215 (the all-A pen reference scan), IMG_5325, IMG_5321, and
duplicates from `benchmark_dataset/bench_inv/`. None are detection errors
visually. They are Letter sheets photographed at angles that produce slightly
less-elongated bounding rectangles than the original 0.70–0.82 calibration
anticipated.

The `≥ 0.9261` band (e.g. IMG_5326 at 0.9978, IMG_5216 at 0.9912, IMG_5318 at
0.9689, IMG_5322 at 0.9261) is a clean reject group — shape_ratio near 1.0
indicates a near-square contour, which is not Letter aspect and should remain
blocked.

---

## 2. Proposed change

Two constants in `omr-service/constants.py`:

| Constant | Current | New | Margin |
|---|---|---|---|
| `PAGE_SHAPE_RATIO_MIN` | 0.70 | **0.65** | 0.028 below the lone outlier IMG_5311 (0.6783) |
| `PAGE_SHAPE_RATIO_MAX` | 0.82 | **0.90** | 0.034 above the highest observed acceptable case (0.8657); 0.026 below the lowest reject outlier (0.9261) |

The new range `0.65 – 0.90` is centered approximately on Letter portrait's
0.7727 with ~16% margin in each direction.

Asymmetric headroom favours admitting legitimate captures (consistent with the
user preference established in the col-2 and sharpness slices). False-positive
admission of non-page rectangles is caught downstream by the other four page
gates (`area_fraction ≥ 0.15`, vertex_count = 4 + convex, rectangularity ≥
0.90).

---

## 3. Code changes

### 3.1 `omr-service/constants.py`

Two values changed; comment block updated to record the empirical calibration:

```python
# Current:
# PAGE_SHAPE_RATIO_MIN = 0.70
# PAGE_SHAPE_RATIO_MAX = 0.82

# After this slice:
# minAreaRect short/long side ratio gate. Letter portrait is 0.773.
# Empirical recalibration 2026-06-08 against ~64 scans on disk
# (benchmark_dataset + uploads, with disk duplicates):
#   observed admissible band: 0.6783 - 0.8657
#   reject outlier cluster:   0.9261 - 0.9978
# The 0.65 / 0.90 bounds admit the entire admissible band with ~3%
# safety margin and still cleanly reject the outlier cluster.
# Non-page rectangles (phones ~0.46, credit cards ~0.63) remain rejected.
PAGE_SHAPE_RATIO_MIN = 0.65
PAGE_SHAPE_RATIO_MAX = 0.90
```

### 3.2 `omr-service/tests/test_page_detect.py` — update `test_aspect_too_high`

The existing test uses `shape_ratio=0.90` to assert rejection. Under the new
MAX = 0.90 (inclusive boundary), 0.90 now PASSES the aspect gate. The test
value needs to move into the new reject region.

Current:

```python
    def test_aspect_too_high(self):
        passed, reason = _check_gates(_good_metrics(shape_ratio=0.90))
        assert passed is False
        assert reason == "aspect_implausible"
```

Updated to use `shape_ratio=0.95` (firmly in the observed outlier band):

```python
    def test_aspect_too_high(self):
        passed, reason = _check_gates(_good_metrics(shape_ratio=0.95))
        assert passed is False
        assert reason == "aspect_implausible"
```

`test_aspect_too_low` at `shape_ratio=0.60` remains valid (0.60 < new MIN 0.65)
and is left unchanged.

### 3.3 New regression test in `omr-service/tests/test_page_detect.py`

A unit test asserting both new boundary behaviours explicitly:

```python
    def test_aspect_boundary_admits_0p85(self):
        """Real PUP-Lopez captures land in 0.83-0.87. The 0.83-0.87 band
        must be admitted by the aspect gate after the 2026-06-08
        recalibration. (Downstream gates may still reject.)"""
        passed, reason = _check_gates(_good_metrics(shape_ratio=0.85))
        assert passed is True, f"shape_ratio=0.85 should pass aspect gate; got {reason}"

    def test_aspect_boundary_rejects_0p93(self):
        """The reject outlier cluster sits at >= 0.9261. shape_ratio=0.93
        must remain rejected."""
        passed, reason = _check_gates(_good_metrics(shape_ratio=0.93))
        assert passed is False
        assert reason == "aspect_implausible"
```

### 3.4 New integration test in `omr-service/tests/test_integration_fallback.py`

One additional test in the existing class asserting the previously-failing
uploads now reach past `page_detection`. Skips if files absent.

```python
    def test_b914b582_reaches_past_page_detection(self):
        """b914b582 (shape_ratio 0.8433) was rejected at page_detection
        before the 2026-06-08 shape_ratio recalibration. After the change
        it must reach past page_detection (downstream gates may still
        apply; this test asserts only that the aspect gate doesn't block)."""
        path = skip_if_missing(
            "../uploads/omr/cmpfoyt430001cgxc3ae8yd2m/"
            "b914b582-1edf-4c83-861b-559eeda04765.JPG",
            purpose="shape_ratio recalibration regression"
        )
        from processor import process_image
        with open(path, "rb") as f:
            result = process_image(f.read(), sheet_id="b914b582")

        assert result.failed_stage != "page_detection", (
            f"b914b582 still rejecting at page_detection; recalibration did "
            f"not take effect. error={result.processing_error!r}"
        )
```

The same pattern adds `test_cd8ff3f4_reaches_past_page_detection` for the
second user upload.

---

## 4. User-visible behaviour change

| Scan group | Count | Before | After |
|---|---|---|---|
| **b914b582, cd8ff3f4** (user's failing uploads) | 2 | reject: aspect_implausible | reach fiducial detection (likely accept end-to-end) |
| **IMG_5215** (all-A pen reference) | 1 | reject: aspect_implausible | likely accept end-to-end |
| **IMG_5311** (lone < 0.70 case) | 1 | reject: aspect_implausible | reach fiducial detection |
| 13 other scans in 0.83–0.87 band | 13 | reject | reach fiducial detection |
| 5 scans rejecting for other reasons (no_quadrilateral, not_rectangular_enough) | 5 | reject | reject (other gates fire first) |
| Currently-accepted scans (17 in 0.71–0.77) | 17 | accept | unchanged |
| **Outliers at ≥ 0.9261** (IMG_5326, IMG_5216, IMG_5318, IMG_5322, 002b2773, ...) | 7 | reject | **continue to reject** ✓ |

"Reach fiducial detection" does not guarantee end-to-end acceptance —
rectangularity (0.90), fiducial detection, grid detection, and confidence
gates still apply. The slice's claim is narrower: **the aspect gate no longer
blocks the empirical accepted-population captures.**

---

## 5. Scope confirmation

### IN SCOPE

- `PAGE_SHAPE_RATIO_MIN` value change (0.70 → 0.65).
- `PAGE_SHAPE_RATIO_MAX` value change (0.82 → 0.90).
- Constants comment updated with the 71-scan calibration source.
- `test_aspect_too_high` updated to use `shape_ratio=0.95`.
- Two new unit boundary tests in `test_page_detect.py`.
- Two new integration tests in `test_integration_fallback.py` for the user's
  failing uploads.

### OUT OF SCOPE — explicitly NOT changed in this slice

- `PAGE_AREA_FRAC_MIN` (0.15) — no observed failure.
- `PAGE_RECTANGULARITY_MIN` (0.90) — IMG_4828 still fails here; separate
  investigation if needed.
- `PAGE_PASS_THROUGH_FRAC_MIN` (0.90) — unrelated.
- Right-margin timing-mark detection (the 1a921f0b failure) — separate slice.
- `CONF_MIN_CLASSIFIABLE` (the 52f637a3 / IMG_4828CROP failure) — separate
  slice.
- Fiducial detection logic.
- UI / error-message changes.

---

## 6. Implementation order (3 commits)

1. **`refactor(omr): recalibrate page shape_ratio bounds against 71-scan distribution`** —
   `constants.py` change. Production behaviour goes live. The
   `test_aspect_too_high` test FAILS on this commit.

2. **`test(omr): update test_aspect_too_high for new shape_ratio MAX`** —
   moves the rejection-test value from 0.90 to 0.95. Full suite goes green
   again.

3. **`test(omr): regression tests for shape_ratio recalibration`** — new
   unit boundary tests (0.85 admits, 0.93 rejects) and integration tests for
   b914b582 and cd8ff3f4 (file-presence-skipped).

Each commit independently revertable.

---

## 7. Success criteria

### 7.1 Algorithmic correctness

- `test_aspect_too_low` (unchanged value 0.60) passes.
- `test_aspect_too_high` (updated value 0.95) passes.
- New `test_aspect_boundary_admits_0p85` passes.
- New `test_aspect_boundary_rejects_0p93` passes.
- All other `test_page_detect.py` tests continue to pass.

### 7.2 Real-scan behaviour

Manual probe via the existing sweep script confirms:
- b914b582, cd8ff3f4 reach past `page_detection` (failed_stage no longer
  `"page_detection"`).
- IMG_5215, IMG_5325, IMG_5321, IMG_5312 (the rest of the 0.83–0.87 cluster)
  reach past `page_detection`.
- IMG_5326, IMG_5216, IMG_5318, IMG_5322 (the ≥ 0.92 outliers) continue to
  reject at `page_detection` with reason `aspect_implausible`.
- Currently-accepting scans (IMG_5319, IMG_5323, ref_721a1abe, PT_allA, etc.)
  produce identical answers and `failed_stage` values.

### 7.3 No regression

`pytest omr-service/tests/ -q` — all tests pass (modulo the pre-existing flaky
`test_page_rejection_returns_specific_error`). The full suite count is
148–150 depending on the flaky test's outcome.
