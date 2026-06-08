# OMR Page Shape-Ratio Recalibration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Recalibrate `PAGE_SHAPE_RATIO_MIN` (0.70 → 0.65) and `PAGE_SHAPE_RATIO_MAX` (0.82 → 0.90) against an empirical 64-scan distribution; admit the 0.83–0.87 cluster of real PUP-Lopez captures (including the 2 user-reported failures b914b582 and cd8ff3f4) while keeping the ≥ 0.9261 outlier cluster blocked.

**Architecture:** Two-constant value change in `constants.py` with calibrated comments. One existing test (`test_aspect_too_high`) becomes stale because its `shape_ratio=0.90` input is now exactly at the new (inclusive) MAX boundary and would PASS the gate; that test is updated to `0.95`. Two new unit boundary tests pin the new admit/reject behaviour at 0.85 and 0.93. Two new integration tests assert the previously-failing uploads reach past `page_detection`.

**Tech Stack:** Python 3.12, OpenCV, NumPy, pytest.

**Spec:** `docs/superpowers/specs/2026-06-08-omr-page-shape-ratio-recalibration-design.md`

---

## File map

| File | Action | What changes |
|---|---|---|
| `omr-service/constants.py` | Modify | `PAGE_SHAPE_RATIO_MIN` 0.70 → 0.65; `PAGE_SHAPE_RATIO_MAX` 0.82 → 0.90; comment block updated with the empirical calibration source |
| `omr-service/tests/test_page_detect.py` | Modify | Update `test_aspect_too_high` value (0.90 → 0.95); add two new boundary tests inside `class TestCheckGates` |
| `omr-service/tests/test_integration_fallback.py` | Modify | Add two new tests in `class TestPageCornerFallbackSmoke` for b914b582 and cd8ff3f4 reaching past page_detection |

No new files. No file deletions.

---

## Task 1: Recalibrate the constants

**Files:**
- Modify: `omr-service/constants.py:114-119`

This is the production code change. After this task, `test_aspect_too_high` will FAIL because its `shape_ratio=0.90` input is now exactly at the new (inclusive) MAX and PASSES the gate (the assertion expects rejection). Task 2 fixes that.

- [ ] **Step 1: Verify pre-change baseline**

```bash
cd K:/Capstone-Project/auditly-project/omr-service
pytest tests/ -q
```

Expected: 147+ tests pass (the pre-existing flaky `test_page_rejection_returns_specific_error` may or may not pass; note the result). All `test_page_detect.py` tests should pass.

- [ ] **Step 2: Replace the constants and comment block in `constants.py`**

Open `omr-service/constants.py`. Around lines 114–119 you'll find:

```python
# minAreaRect short/long side ratio gate. Letter portrait is 0.773.
# Observed range across the 5-scan sample: 0.743-0.799 (Letter +/- ~5%).
# Tightening below 0.70/above 0.82 would reject phones (0.46), credit cards
# (0.63), and most non-page rectangular objects.
PAGE_SHAPE_RATIO_MIN = 0.70
PAGE_SHAPE_RATIO_MAX = 0.82
```

Replace those 6 lines with:

```python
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

The rest of `constants.py` is unchanged.

- [ ] **Step 3: Verify the import still works**

```bash
cd K:/Capstone-Project/auditly-project/omr-service
python -c "from constants import PAGE_SHAPE_RATIO_MIN, PAGE_SHAPE_RATIO_MAX; print(PAGE_SHAPE_RATIO_MIN, PAGE_SHAPE_RATIO_MAX)"
```

Expected output: `0.65 0.9`

- [ ] **Step 4: Confirm `test_aspect_too_high` now fails (this is intentional)**

```bash
cd K:/Capstone-Project/auditly-project/omr-service
pytest tests/test_page_detect.py::TestCheckGates -v
```

Expected: `test_aspect_too_high` FAILS with an assertion error like
`assert True is False`. The gate code uses `<=` comparison so `shape_ratio=0.90` is now INCLUSIVE of the new MAX and PASSES the aspect check. The test's assertion `passed is False` is now wrong.

The other 5 tests in `TestCheckGates` continue to pass:
- `test_all_gates_pass` (shape_ratio=0.77, within both old and new bounds)
- `test_region_too_small` (independent of shape_ratio)
- `test_no_quadrilateral` (independent)
- `test_quad_not_convex` (independent)
- `test_aspect_too_low` (shape_ratio=0.60 still below new MIN 0.65)
- `test_not_rectangular_enough` (independent)

- [ ] **Step 5: Verify other test files are unaffected**

```bash
cd K:/Capstone-Project/auditly-project/omr-service
pytest tests/ -q --deselect tests/test_page_detect.py::TestCheckGates::test_aspect_too_high
```

Expected: all remaining tests pass (modulo the pre-existing flaky `test_page_rejection_returns_specific_error`).

- [ ] **Step 6: Commit**

```bash
cd K:/Capstone-Project/auditly-project
git add omr-service/constants.py
git commit -m "$(cat <<'EOF'
refactor(omr): recalibrate page shape_ratio bounds against 64-scan distribution

PAGE_SHAPE_RATIO_MIN: 0.70 -> 0.65
PAGE_SHAPE_RATIO_MAX: 0.82 -> 0.90

The previous bounds (0.70 - 0.82) were set as "Letter +/- 5%" against a
5-scan sample without empirical justification. Production rejected real
student captures of the PUP-Lopez BSA sheet at shape_ratio 0.83 - 0.87
(20+ scans observed, including IMG_5215 / IMG_5325 / IMG_5321 and the two
user-reported failures b914b582 / cd8ff3f4).

The new bounds were derived from a 64-scan distribution sweep on disk
(benchmark_dataset + uploads):
  observed admissible band: 0.6783 - 0.8657
  reject outlier cluster:   0.9261 - 0.9978

0.65 admits IMG_5311 (the lone < 0.70 outlier at 0.6783) with 0.028
margin; 0.90 admits the entire 0.83 - 0.87 cluster (highest = 0.8657)
with 0.034 margin and cleanly rejects the 0.92+ outlier cluster (lowest
= 0.9261) with 0.026 margin. Non-page rectangles (phones ~0.46, credit
cards ~0.63) remain rejected.

test_aspect_too_high now fails because its shape_ratio=0.90 input is at
the new (inclusive) MAX boundary and PASSES the gate. The test is
updated in the next commit.

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>
EOF
)"
```

---

## Task 2: Update `test_aspect_too_high` for the new MAX

**Files:**
- Modify: `omr-service/tests/test_page_detect.py:155-158`

Move the rejection-test value from 0.90 (now boundary) to 0.95 (firmly in the observed outlier band).

- [ ] **Step 1: Update `test_aspect_too_high`**

Open `omr-service/tests/test_page_detect.py`. Around lines 155–158:

```python
    def test_aspect_too_high(self):
        passed, reason = _check_gates(_good_metrics(shape_ratio=0.90))
        assert passed is False
        assert reason == "aspect_implausible"
```

Replace with:

```python
    def test_aspect_too_high(self):
        # 0.95 is firmly inside the observed outlier band (>= 0.9261 per
        # 2026-06-08 calibration). The new MAX is 0.90 (inclusive), so 0.90
        # itself now PASSES; this test uses a value safely above the boundary.
        passed, reason = _check_gates(_good_metrics(shape_ratio=0.95))
        assert passed is False
        assert reason == "aspect_implausible"
```

The method name, indentation, and surrounding tests are unchanged.

- [ ] **Step 2: Run `TestCheckGates` in isolation**

```bash
cd K:/Capstone-Project/auditly-project/omr-service
pytest tests/test_page_detect.py::TestCheckGates -v
```

Expected: all 7 tests in the class pass.

- [ ] **Step 3: Verify the full suite is green**

```bash
cd K:/Capstone-Project/auditly-project/omr-service
pytest tests/ -q
```

Expected: all tests pass (modulo the pre-existing flaky `test_page_rejection_returns_specific_error`).

- [ ] **Step 4: Commit**

```bash
cd K:/Capstone-Project/auditly-project
git add omr-service/tests/test_page_detect.py
git commit -m "$(cat <<'EOF'
test(omr): update test_aspect_too_high for new shape_ratio MAX

The previous test value shape_ratio=0.90 is now exactly at the new
(inclusive) MAX boundary and PASSES the aspect gate. Moving to 0.95
which is firmly inside the observed outlier band (>= 0.9261 per the
2026-06-08 64-scan distribution sweep).

test_aspect_too_low (shape_ratio=0.60) remains valid against the new
MIN=0.65 and is unchanged.

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>
EOF
)"
```

---

## Task 3: Add boundary regression tests in `test_page_detect.py`

**Files:**
- Modify: `omr-service/tests/test_page_detect.py` (append two methods inside `class TestCheckGates`)

Two new unit tests lock in the new admit/reject behaviour at points reviewers will recognise: 0.85 (must admit — middle of the previously-rejected cluster) and 0.93 (must reject — middle of the outlier cluster).

- [ ] **Step 1: Append two new test methods inside `class TestCheckGates`**

Open `omr-service/tests/test_page_detect.py`. Find the end of the `test_aspect_too_high` method (currently the test you just updated). The `test_not_rectangular_enough` method follows it. Insert two new methods between `test_aspect_too_high` and `test_not_rectangular_enough`. Maintain the same 4-space indentation as the surrounding methods.

After the change, the order inside `class TestCheckGates` should be:

```python
    def test_aspect_too_low(self):
        ...

    def test_aspect_too_high(self):
        ...

    def test_aspect_boundary_admits_0p85(self):
        """Real PUP-Lopez captures land in 0.83-0.87 per the 2026-06-08
        distribution sweep. shape_ratio=0.85 must pass the aspect gate after
        the recalibration. (Downstream gates may still reject the candidate;
        this test only asserts the aspect gate doesn't block.)"""
        passed, reason = _check_gates(_good_metrics(shape_ratio=0.85))
        assert passed is True, f"shape_ratio=0.85 should pass aspect gate; got reason={reason}"
        assert reason == "ok"

    def test_aspect_boundary_rejects_0p93(self):
        """The observed reject outlier cluster sits at >= 0.9261.
        shape_ratio=0.93 must remain rejected as aspect_implausible after
        the recalibration."""
        passed, reason = _check_gates(_good_metrics(shape_ratio=0.93))
        assert passed is False
        assert reason == "aspect_implausible"

    def test_not_rectangular_enough(self):
        ...
```

(The `...` lines represent the existing methods — they are not modified, only their position is shown for orientation.)

- [ ] **Step 2: Verify the new tests pass**

```bash
cd K:/Capstone-Project/auditly-project/omr-service
pytest tests/test_page_detect.py::TestCheckGates::test_aspect_boundary_admits_0p85 tests/test_page_detect.py::TestCheckGates::test_aspect_boundary_rejects_0p93 -v
```

Expected: both PASS.

- [ ] **Step 3: Verify the full `TestCheckGates` suite passes**

```bash
cd K:/Capstone-Project/auditly-project/omr-service
pytest tests/test_page_detect.py::TestCheckGates -v
```

Expected: 9 tests pass (the 7 original + the 2 new).

- [ ] **Step 4: Commit**

```bash
cd K:/Capstone-Project/auditly-project
git add omr-service/tests/test_page_detect.py
git commit -m "$(cat <<'EOF'
test(omr): boundary regression tests for shape_ratio recalibration

Adds two new unit tests inside TestCheckGates that lock in the new
admit/reject behaviour:

  test_aspect_boundary_admits_0p85
    shape_ratio=0.85 must pass the aspect gate (real PUP-Lopez captures
    land in the 0.83-0.87 cluster per the 2026-06-08 calibration)

  test_aspect_boundary_rejects_0p93
    shape_ratio=0.93 must remain rejected as aspect_implausible (in the
    observed outlier cluster >= 0.9261)

If a future change accidentally tightens MAX below 0.85 or loosens it
above 0.93, one of these tests will FAIL, making the regression visible.

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>
EOF
)"
```

---

## Task 4: Add integration tests for the user-reported failing uploads

**Files:**
- Modify: `omr-service/tests/test_integration_fallback.py` (append two methods inside `class TestPageCornerFallbackSmoke`)

Two new integration tests assert that the two user-reported failing uploads no longer reject at page_detection. Both skip if the upload file is absent (the uploads directory is gitignored).

- [ ] **Step 1: Append two new test methods inside `class TestPageCornerFallbackSmoke`**

Open `omr-service/tests/test_integration_fallback.py`. Find the end of `class TestPageCornerFallbackSmoke` — the file currently ends after `test_img4828_fails_at_page_detection`. Append the two new tests inside the class (4-space indent for class methods).

```python
    def test_b914b582_reaches_past_page_detection(self):
        """b914b582 (shape_ratio 0.8433) was rejected at page_detection
        with reason=aspect_implausible before the 2026-06-08 shape_ratio
        recalibration. After the change it must reach past page_detection.
        (Downstream gates may still apply; this test asserts only that the
        aspect gate doesn't block.)"""
        path = skip_if_missing(
            os.path.join(os.path.dirname(__file__), "..", "..",
                         "uploads", "omr", "cmpfoyt430001cgxc3ae8yd2m",
                         "b914b582-1edf-4c83-861b-559eeda04765.JPG"),
            purpose="shape_ratio recalibration regression for b914b582",
        )
        from processor import process_image
        with open(path, "rb") as f:
            result = process_image(f.read(), sheet_id="smoke_b914b582")

        assert result.failed_stage != "page_detection", (
            f"b914b582 still rejecting at page_detection; recalibration did "
            f"not take effect. failed_stage={result.failed_stage!r}  "
            f"error={result.processing_error!r}"
        )

    def test_cd8ff3f4_reaches_past_page_detection(self):
        """cd8ff3f4 (shape_ratio 0.8511) was rejected at page_detection
        with reason=aspect_implausible before the 2026-06-08 shape_ratio
        recalibration. After the change it must reach past page_detection."""
        path = skip_if_missing(
            os.path.join(os.path.dirname(__file__), "..", "..",
                         "uploads", "omr", "cmpfoyt430001cgxc3ae8yd2m",
                         "cd8ff3f4-9f61-4075-9e1c-556338ebdfb2.JPG"),
            purpose="shape_ratio recalibration regression for cd8ff3f4",
        )
        from processor import process_image
        with open(path, "rb") as f:
            result = process_image(f.read(), sheet_id="smoke_cd8ff3f4")

        assert result.failed_stage != "page_detection", (
            f"cd8ff3f4 still rejecting at page_detection; recalibration did "
            f"not take effect. failed_stage={result.failed_stage!r}  "
            f"error={result.processing_error!r}"
        )
```

Note: these tests use the `skip_if_missing` helper that is already imported at the top of the file from `_helpers` (verified in prior slices). They use `os.path.join(os.path.dirname(__file__), "..", "..", "uploads", ...)` because uploads are outside the omr-service directory.

- [ ] **Step 2: Verify the new tests pass (or skip gracefully)**

```bash
cd K:/Capstone-Project/auditly-project/omr-service
pytest tests/test_integration_fallback.py -v
```

Expected:
- If the upload files are present: both new tests PASS, plus the 3 existing tests pass = 5 PASS.
- If the upload files are absent: both new tests SKIP with a clear message; existing tests behave as before.

Neither test should FAIL. A FAIL here means the recalibration didn't propagate (constants change didn't land) or the upload file actually still rejects at page_detection (which would be a real bug in the calibration).

- [ ] **Step 3: Verify the full suite is green**

```bash
cd K:/Capstone-Project/auditly-project/omr-service
pytest tests/ -q
```

Expected: all tests pass (modulo the pre-existing flaky `test_page_rejection_returns_specific_error`).

- [ ] **Step 4: Commit**

```bash
cd K:/Capstone-Project/auditly-project
git add omr-service/tests/test_integration_fallback.py
git commit -m "$(cat <<'EOF'
test(omr): integration tests for shape_ratio recalibration

Adds two integration tests asserting the two user-reported failing
uploads no longer reject at page_detection after the 2026-06-08
shape_ratio recalibration:

  test_b914b582_reaches_past_page_detection
    b914b582 (shape_ratio 0.8433) was rejected at page_detection with
    reason=aspect_implausible; must now reach past that gate.

  test_cd8ff3f4_reaches_past_page_detection
    cd8ff3f4 (shape_ratio 0.8511) same story.

Both tests skip gracefully if the upload files are absent
(uploads/ is gitignored).

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>
EOF
)"
```

---

## Task 5: Full validation

**Files:** (none modified)

Final cross-check that the slice satisfies the spec's acceptance criteria.

- [ ] **Step 1: Run the full test suite**

```bash
cd K:/Capstone-Project/auditly-project/omr-service
pytest tests/ -q
```

Expected: all tests pass (modulo the pre-existing flaky `test_page_rejection_returns_specific_error`; both pass and fail are pre-existing).

- [ ] **Step 2: Manual real-scan probe**

Run this script from the omr-service directory to verify the expected behaviour change on real scans:

```bash
cd K:/Capstone-Project/auditly-project/omr-service
python - <<'PY'
import os, sys
sys.path.insert(0, ".")
from processor import process_image

# (label, path, expected behaviour)
scans = [
    # Previously failing at page_detection — should now reach further:
    ("b914b582",       "../uploads/omr/cmpfoyt430001cgxc3ae8yd2m/b914b582-1edf-4c83-861b-559eeda04765.JPG"),
    ("cd8ff3f4",       "../uploads/omr/cmpfoyt430001cgxc3ae8yd2m/cd8ff3f4-9f61-4075-9e1c-556338ebdfb2.JPG"),
    ("IMG_5215",       "benchmark_dataset/IMG_5215.JPG"),
    ("IMG_5311",       "benchmark_dataset/IMG_5311.JPG"),
    # Should continue to reject at page_detection (>= 0.9261 outliers):
    ("IMG_5326",       "benchmark_dataset/IMG_5326.JPG"),
    ("IMG_5216",       "benchmark_dataset/IMG_5216.JPG"),
    ("IMG_5318",       "benchmark_dataset/IMG_5318.JPG"),
    # Should continue to accept (unchanged):
    ("IMG_5319",       "benchmark_dataset/IMG_5319.JPG"),
    ("ref_721a1abe",   "../uploads/omr/cmpfoyt430001cgxc3ae8yd2m/721a1abe-b77a-4ea8-85e4-a282914e5730.JPG"),
    # Should continue to reject at page_detection for OTHER reason (not_rectangular_enough):
    ("IMG_4828",       "benchmark_dataset/IMG_4828.JPG"),
]
print(f"{'scan':<18} {'failed_stage':<20} {'expected vs observed'}")
for label, path in scans:
    if not os.path.exists(path):
        print(f"{label}: file missing"); continue
    with open(path, "rb") as f:
        r = process_image(f.read(), label)
    print(f"{label:<18} {str(r.failed_stage):<20} err={(r.processing_error or '')[:60]}")
PY
```

Expected outcomes:

| scan | expected failed_stage |
|---|---|
| b914b582 | NOT `page_detection` (likely None or `ocr` or `confidence_gate`) |
| cd8ff3f4 | NOT `page_detection` |
| IMG_5215 | NOT `page_detection` (likely accepts since it's an all-A reference) |
| IMG_5311 | NOT `page_detection` (likely downstream — may fail at fiducial/grid/confidence) |
| IMG_5326 | `page_detection` (outlier ≥ 0.92, should still reject) |
| IMG_5216 | `page_detection` (outlier) |
| IMG_5318 | `page_detection` (outlier) |
| IMG_5319 | `ocr` (unchanged — accept with low_ocr_confidence flag) |
| ref_721a1abe | `ocr` (unchanged) |
| IMG_4828 | `page_detection` (rectangularity 0.7987 < 0.90; not the aspect gate) |

If any row contradicts the expected outcome, stop and investigate before proceeding.

- [ ] **Step 3: Verify the commit history is exactly the planned commits**

```bash
cd K:/Capstone-Project/auditly-project
git log --oneline -5
```

Expected: the top 4 commits are (in order):

```
<sha> test(omr): integration tests for shape_ratio recalibration
<sha> test(omr): boundary regression tests for shape_ratio recalibration
<sha> test(omr): update test_aspect_too_high for new shape_ratio MAX
<sha> refactor(omr): recalibrate page shape_ratio bounds against 64-scan distribution
<sha> docs(omr): design spec for page shape_ratio recalibration
```

If commits are different (extra commits, mis-ordering), stop and investigate before proceeding.

---

## Self-review against spec

| Spec section | Covered by task |
|---|---|
| §1 Problem statement | (context only) |
| §2 Proposed change (MIN 0.65, MAX 0.90) | Task 1 |
| §3.1 `constants.py` value + comment block | Task 1 Step 2 |
| §3.2 Update `test_aspect_too_high` from 0.90 to 0.95 | Task 2 |
| §3.3 New `test_aspect_boundary_admits_0p85` | Task 3 |
| §3.3 New `test_aspect_boundary_rejects_0p93` | Task 3 |
| §3.4 New `test_b914b582_reaches_past_page_detection` | Task 4 |
| §3.4 New `test_cd8ff3f4_reaches_past_page_detection` | Task 4 |
| §4 User-visible behaviour change (real scans) | Task 5 Step 2 (manual probe) |
| §5 Scope confirmation (out-of-scope NOT touched) | All tasks — only the listed files touched |
| §6 Four commits, independently revertable | Tasks 1, 2, 3, 4 each commit once |
| §7.1 Algorithmic correctness (unit tests) | Tasks 2, 3 |
| §7.2 Real-scan behaviour | Task 5 Step 2 |
| §7.3 No regression | Tasks 1 Step 5, 2 Step 3, 3 Step 3, 4 Step 3, 5 Step 1 |
