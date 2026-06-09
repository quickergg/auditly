# OMR Rectangularity Threshold Recalibration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reduce `PAGE_RECTANGULARITY_MIN` from 0.90 to 0.80 in `constants.py`, unblocking 9 real scans that currently fail at page_detection with reason `not_rectangular_enough` (rectangularity 0.80–0.89).

**Architecture:** Single-constant change plus test updates. No changes to any module logic — this is a pure calibration adjustment. Three commits follow the same TDD pattern as the 2026-06-08 shape_ratio recalibration: (1) change the constant (intentionally breaking one test), (2) fix the broken test, (3) add regression/boundary tests.

**Tech Stack:** Python 3.11, pytest, OpenCV (no new dependencies)

---

## File Map

| File | Change |
|---|---|
| `omr-service/constants.py` (lines 125–128) | Replace `PAGE_RECTANGULARITY_MIN = 0.90` block with new value + updated comment |
| `omr-service/tests/test_page_detect.py` (lines 180–183) | `test_not_rectangular_enough`: change `rectangularity=0.80` → `0.75` + update comment |
| `omr-service/tests/test_page_detect.py` (after line 183) | Add `test_rectangularity_boundary_admits_0p85` and `test_rectangularity_boundary_rejects_0p75` |
| `omr-service/tests/test_integration_fallback.py` (lines 114–129) | Update docstring of `test_img4828_fails_at_page_detection` (threshold reference: 0.90 → 0.80) |
| `omr-service/tests/test_integration_fallback.py` (lines 131–168) | Replace weak assertions in `test_b914b582_reaches_past_page_detection` and `test_cd8ff3f4_reaches_past_page_detection` with `failed_stage != "page_detection"` |

---

## Task 1: Recalibrate PAGE_RECTANGULARITY_MIN in constants.py

**Files:**
- Modify: `omr-service/constants.py` lines 125–128

- [ ] **Step 1: Run tests to establish baseline**

```
cd omr-service
pytest tests/ -q
```

Expected: all tests pass (green baseline).

- [ ] **Step 2: Replace the PAGE_RECTANGULARITY_MIN block**

In `omr-service/constants.py`, find and replace this exact block (lines 125–128):

```python
# Rectangularity = contour_area / minAreaRect_area. Clean rectangles hit
# 0.92+; the IMG_4828 page+glare merge hit 0.80 (concave bite between page
# and glare blob). 0.90 cleanly separates them.
PAGE_RECTANGULARITY_MIN = 0.90
```

Replace with:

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

- [ ] **Step 3: Run tests — confirm exactly one failure**

```
cd omr-service
pytest tests/ -q
```

Expected: exactly one failure — `TestCheckGates::test_not_rectangular_enough`.
The failure message should say something like `assert False` or show `passed is True`
because `rectangularity=0.80` now passes the gate (0.80 >= 0.80).

Any other failures are unexpected and must be investigated before continuing.

- [ ] **Step 4: Commit (intentionally broken state)**

```bash
git add omr-service/constants.py
git commit -m "$(cat <<'EOF'
refactor(omr): recalibrate page rectangularity bound from 0.90 to 0.80

23-scan distribution sweep (2026-06-09) shows a clean separation at 0.80:
valid captures with imperfect background segmentation land at 0.80-0.89
(currently blocked), while glare-merged or genuinely distorted contours
land at 0.799 (IMG_4828, IMG_5320 — correctly excluded).

Reduces the dominant page_detection failure mode. test_not_rectangular_enough
intentionally breaks after this commit — fixed in the next commit.

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
EOF
)"
```

---

## Task 2: Fix test_not_rectangular_enough for the new threshold

**Files:**
- Modify: `omr-service/tests/test_page_detect.py` lines 180–183
- Modify: `omr-service/tests/test_integration_fallback.py` lines 114–129 (docstring only)

- [ ] **Step 1: Update test_not_rectangular_enough**

In `omr-service/tests/test_page_detect.py`, find `test_not_rectangular_enough` (lines 180–183):

```python
    def test_not_rectangular_enough(self):
        passed, reason = _check_gates(_good_metrics(rectangularity=0.80))
        assert passed is False
        assert reason == "not_rectangular_enough"
```

Replace with:

```python
    def test_not_rectangular_enough(self):
        # 0.80 is now at the inclusive acceptance boundary (PAGE_RECTANGULARITY_MIN=0.80);
        # use 0.75 to stay firmly in the reject zone and represent genuinely
        # malformed contours (glare merges, severely distorted backgrounds).
        passed, reason = _check_gates(_good_metrics(rectangularity=0.75))
        assert passed is False
        assert reason == "not_rectangular_enough"
```

- [ ] **Step 2: Update the IMG_4828 integration test docstring**

In `omr-service/tests/test_integration_fallback.py`, find `test_img4828_fails_at_page_detection`
(lines 114–129). The docstring references the old threshold. Update this one sentence:

```python
        """
        IMG_4828 (original, not cropped): detect_page returns reject due to
        rectangularity < 0.90.  No fiducial fallback is possible; the pipeline
```

Change to:

```python
        """
        IMG_4828 (original, not cropped): detect_page returns reject due to
        rectangularity < 0.80 (observed: 0.799 — glare blob merges with page
        contour, inflating the bounding rect).  No fiducial fallback is possible;
        the pipeline
```

The assertion itself (`assert result.failed_stage == "page_detection"`) is unchanged —
IMG_4828 still rejects because 0.799 < 0.80.

- [ ] **Step 3: Run tests — all green**

```
cd omr-service
pytest tests/ -q
```

Expected: all tests pass. The previously-failing `test_not_rectangular_enough` is now
fixed; the IMG_4828 integration test still passes because 0.799 < 0.80.

- [ ] **Step 4: Commit**

```bash
git add omr-service/tests/test_page_detect.py omr-service/tests/test_integration_fallback.py
git commit -m "$(cat <<'EOF'
test(omr): update test_not_rectangular_enough for new threshold

0.80 is now at the inclusive acceptance boundary after the PAGE_RECTANGULARITY_MIN
recalibration. Update the reject test to use 0.75 (well inside the reject zone).

Also update the IMG_4828 integration test docstring to reference the new
threshold (0.80) and include the observed value (0.799).

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
EOF
)"
```

---

## Task 3: Add boundary unit tests and upgrade integration assertions

**Files:**
- Modify: `omr-service/tests/test_page_detect.py` — add 2 new methods to `TestCheckGates`
- Modify: `omr-service/tests/test_integration_fallback.py` — replace weak assertions in 2 methods

- [ ] **Step 1: Add boundary unit tests to TestCheckGates**

In `omr-service/tests/test_page_detect.py`, find the end of `test_not_rectangular_enough`
(after line 183). Add these two methods **inside `TestCheckGates`**, immediately after
`test_not_rectangular_enough`:

```python
    def test_rectangularity_boundary_admits_0p85(self):
        """Scans in the 0.80-0.89 band (b914b582: 0.8847, cd8ff3f4: 0.8913,
        IMG_5315: 0.88, etc.) must pass the rectangularity gate after the
        2026-06-09 recalibration. (Downstream gates may still reject them;
        this test only asserts the rectangularity gate doesn't block.)"""
        passed, reason = _check_gates(_good_metrics(rectangularity=0.85))
        assert passed is True, (
            f"rectangularity=0.85 should pass after 2026-06-09 recalibration; "
            f"got reason={reason}"
        )
        assert reason == "ok"

    def test_rectangularity_boundary_rejects_0p75(self):
        """Values below 0.80 represent genuinely distorted or glare-merged
        contours (IMG_4828: 0.799, IMG_5320: 0.799) and must remain rejected
        as not_rectangular_enough."""
        passed, reason = _check_gates(_good_metrics(rectangularity=0.75))
        assert passed is False
        assert reason == "not_rectangular_enough"
```

- [ ] **Step 2: Run boundary unit tests to verify they pass**

```
cd omr-service
pytest tests/test_page_detect.py::TestCheckGates::test_rectangularity_boundary_admits_0p85 tests/test_page_detect.py::TestCheckGates::test_rectangularity_boundary_rejects_0p75 -v
```

Expected:
```
PASSED tests/test_page_detect.py::TestCheckGates::test_rectangularity_boundary_admits_0p85
PASSED tests/test_page_detect.py::TestCheckGates::test_rectangularity_boundary_rejects_0p75
```

- [ ] **Step 3: Upgrade b914b582 integration assertion**

In `omr-service/tests/test_integration_fallback.py`, make two targeted edits to
`test_b914b582_reaches_past_page_detection`:

**Edit A — docstring** (lines 132–135). Find this exact text:
```python
        """b914b582 (shape_ratio 0.8433) was rejected at page_detection with
        reason=aspect_implausible before the 2026-06-08 shape_ratio recalibration.
        After the change the aspect gate must no longer block it; another gate
        (rectangularity) may still reject, but the aspect rejection is gone."""
```
Replace with:
```python
        """b914b582 (shape_ratio 0.8433, rectangularity 0.8847) was rejected at
        page_detection with reason=aspect_implausible before 2026-06-08, then
        with reason=not_rectangular_enough between 2026-06-08 and 2026-06-09.
        After the rectangularity recalibration to 0.80, it must pass
        page_detection entirely (failed_stage != 'page_detection')."""
```

**Edit B — assertion** (lines 146–149). Find this exact text:
```python
        assert "aspect_implausible" not in (result.processing_error or ""), (
            f"b914b582 is still being blocked by the aspect gate; recalibration "
            f"did not take effect. processing_error={result.processing_error!r}"
        )
```
Replace with:
```python
        assert result.failed_stage != "page_detection", (
            f"b914b582 (rect=0.8847) should pass page_detection after "
            f"rectangularity recalibration to 0.80. "
            f"failed_stage={result.failed_stage!r} "
            f"processing_error={result.processing_error!r}"
        )
```

- [ ] **Step 4: Upgrade cd8ff3f4 integration assertion**

In `omr-service/tests/test_integration_fallback.py`, make two targeted edits to
`test_cd8ff3f4_reaches_past_page_detection`:

**Edit A — docstring** (lines 152–154). Find this exact text:
```python
        """cd8ff3f4 (shape_ratio 0.8511) was rejected at page_detection with
        reason=aspect_implausible before the 2026-06-08 shape_ratio recalibration.
        After the change the aspect gate must no longer block it."""
```
Replace with:
```python
        """cd8ff3f4 (shape_ratio 0.8511, rectangularity 0.8913) was rejected at
        page_detection with reason=aspect_implausible before 2026-06-08, then
        with reason=not_rectangular_enough between 2026-06-08 and 2026-06-09.
        After the rectangularity recalibration to 0.80, it must pass
        page_detection entirely (failed_stage != 'page_detection')."""
```

**Edit B — assertion** (lines 165–168). Find this exact text:
```python
        assert "aspect_implausible" not in (result.processing_error or ""), (
            f"cd8ff3f4 is still being blocked by the aspect gate; recalibration "
            f"did not take effect. processing_error={result.processing_error!r}"
        )
```
Replace with:
```python
        assert result.failed_stage != "page_detection", (
            f"cd8ff3f4 (rect=0.8913) should pass page_detection after "
            f"rectangularity recalibration to 0.80. "
            f"failed_stage={result.failed_stage!r} "
            f"processing_error={result.processing_error!r}"
        )
```

- [ ] **Step 5: Run the full test suite**

```
cd omr-service
pytest tests/ -q
```

Expected: all tests pass. The integration tests for b914b582 and cd8ff3f4 will be
skipped if their image files are not present on disk (skip_if_missing behaviour) —
that is acceptable and expected in CI environments.

- [ ] **Step 6: Commit**

```bash
git add omr-service/tests/test_page_detect.py omr-service/tests/test_integration_fallback.py
git commit -m "$(cat <<'EOF'
test(omr): regression tests for rectangularity recalibration

Add boundary unit tests: rectangularity=0.85 admits (covers the 0.80-0.89
real-scan cluster), rectangularity=0.75 rejects (genuinely distorted contours).

Upgrade b914b582/cd8ff3f4 integration assertions from the weak
"aspect_implausible not in processing_error" to the stronger
"failed_stage != page_detection" — now valid since both scans
(rect=0.8847 and 0.8913) pass all page_detection gates with the
new 0.80 threshold.

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
EOF
)"
```

---

## Validation

After all three tasks are done:

- [ ] `pytest omr-service/tests/ -q` — all tests pass
- [ ] Confirm the three-commit log:
  ```
  git log --oneline -3
  ```
  Expected (newest first):
  ```
  <hash> test(omr): regression tests for rectangularity recalibration
  <hash> test(omr): update test_not_rectangular_enough for new threshold
  <hash> refactor(omr): recalibrate page rectangularity bound from 0.90 to 0.80
  ```
- [ ] Sanity-check the constant change:
  ```
  grep PAGE_RECTANGULARITY_MIN omr-service/constants.py
  ```
  Expected: `PAGE_RECTANGULARITY_MIN = 0.80`
