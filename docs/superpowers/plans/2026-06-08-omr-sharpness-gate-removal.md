# OMR Sharpness Gate Removal Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove the whole-image Laplacian-variance gate from `assess_confidence`, keep `sharpness` as a non-gating diagnostic field in the metrics dict, and update tests to reflect the new behaviour.

**Architecture:** Surgical edit to `confidence.py` (delete the `if sharpness < CONF_SHARPNESS_MIN: return ConfidenceResult(False, ...)` block; preserve the preceding `cv2.Laplacian` call and `m["sharpness"]` assignment). Delete `CONF_SHARPNESS_MIN` constant from `constants.py`. Re-purpose two stale integration tests; add one new regression test.

**Tech Stack:** Python 3.12, OpenCV (`cv2.Laplacian`), NumPy, pytest.

**Spec:** `docs/superpowers/specs/2026-06-08-omr-sharpness-gate-removal-design.md`

---

## File map

| File | Action | What changes |
|---|---|---|
| `omr-service/constants.py` | Modify | Delete `CONF_SHARPNESS_MIN = 80.0` line |
| `omr-service/confidence.py` | Modify | Remove `CONF_SHARPNESS_MIN` from imports; remove the 2-line rejection check; update comment on metric #8 |
| `omr-service/tests/test_integration_fallback.py` | Modify | Re-purpose `test_img5319_reaches_confidence_gate_not_fiducial_detection` and `test_img4828crop_reaches_confidence_gate_not_fiducial_detection` to assert acceptance |
| `omr-service/tests/test_confidence.py` | Modify | Add `test_low_whole_image_sharpness_alone_does_not_reject` regression test |

No new files. No file deletions.

---

## Task 1: Remove sharpness gating from `confidence.py` and delete the constant

**Files:**
- Modify: `omr-service/constants.py:84`
- Modify: `omr-service/confidence.py:15-21`, `omr-service/confidence.py:112-116`

This is the production code change. After this task, three real scans (IMG_5319, IMG_5323, IMG_4828CROP) start accepting, and the two existing integration smoke tests will FAIL (they were calibrated to assert `failed_stage == "confidence_gate"`). Task 2 fixes those tests.

- [ ] **Step 1: Verify pre-change test baseline**

Run all tests to establish what's green before any change:

```bash
cd K:/Capstone-Project/auditly-project/omr-service
pytest tests/ -q
```

Expected: 147+ tests pass (the pre-existing flaky `test_page_rejection_returns_specific_error` may or may not pass; note the result). All `test_confidence.py` tests should pass.

- [ ] **Step 2: Delete `CONF_SHARPNESS_MIN` from `constants.py`**

Open `omr-service/constants.py`. Around line 84 there is this line:

```python
CONF_SHARPNESS_MIN = 80.0         # Laplacian variance floor (blur guard)
```

Delete that single line (leave the surrounding `CONF_*` constants untouched).

The lines immediately before and after it:

```python
CONF_MIN_CLASSIFIABLE = 0.85      # ≥85% of questions must be clearly mark-or-blank
CONF_SHARPNESS_MIN = 80.0         # Laplacian variance floor (blur guard)   ← DELETE THIS LINE

# ── Paper-first page detection ───────────────────────────────────────
```

After deletion, `CONF_MIN_CLASSIFIABLE` is followed directly by the section break.

- [ ] **Step 3: Remove `CONF_SHARPNESS_MIN` from the `confidence.py` import block**

Open `omr-service/confidence.py`. The import block currently reads:

```python
from constants import (
    FILL_THRESHOLD, REL_FILL_FLOOR,
    CONF_MARK_PITCH_DIFF_MAX, CONF_COL_SPACING_DIFF_MAX,
    CONF_COL_PITCH_MIN, CONF_COL_PITCH_MAX,
    CONF_MIN_CLASSIFIABLE, CONF_SHARPNESS_MIN,
    MARK_MIN_REAL, MARK_FIT_TOLERANCE,
)
```

Replace it with:

```python
from constants import (
    FILL_THRESHOLD, REL_FILL_FLOOR,
    CONF_MARK_PITCH_DIFF_MAX, CONF_COL_SPACING_DIFF_MAX,
    CONF_COL_PITCH_MIN, CONF_COL_PITCH_MAX,
    CONF_MIN_CLASSIFIABLE,
    MARK_MIN_REAL, MARK_FIT_TOLERANCE,
)
```

`CONF_SHARPNESS_MIN` is gone from the import; the rest of the block is unchanged.

- [ ] **Step 4: Remove the sharpness rejection check; keep the measurement**

In `omr-service/confidence.py` around line 112–116:

```python
    # 8 — sharpness (blur guard)
    sharpness = float(cv2.Laplacian(gray, cv2.CV_64F).var())
    m["sharpness"] = round(sharpness, 1)
    if sharpness < CONF_SHARPNESS_MIN:
        return ConfidenceResult(False, REJECT_MESSAGE, m)

    return ConfidenceResult(True, "ok", m)
```

Replace with:

```python
    # 8 — sharpness (diagnostic only; no longer gates)
    sharpness = float(cv2.Laplacian(gray, cv2.CV_64F).var())
    m["sharpness"] = round(sharpness, 1)

    return ConfidenceResult(True, "ok", m)
```

The two lines that performed the comparison and the rejection are deleted. The Laplacian computation and the `m["sharpness"]` write remain so the diagnostic value continues to be reported in the metrics dict.

- [ ] **Step 5: Verify the `test_confidence.py` suite still passes**

The 7 tests in `test_confidence.py` were already constructed with `_sharp_gray()` (which produces high Laplacian variance), so none of them exercised the sharpness rejection path. They should all still pass.

```bash
cd K:/Capstone-Project/auditly-project/omr-service
pytest tests/test_confidence.py -v
```

Expected: 7/7 tests pass.

- [ ] **Step 6: Confirm the two stale integration tests fail (this is intentional)**

```bash
cd K:/Capstone-Project/auditly-project/omr-service
pytest tests/test_integration_fallback.py -v
```

Expected output: FAIL on `test_img5319_reaches_confidence_gate_not_fiducial_detection` and `test_img4828crop_reaches_confidence_gate_not_fiducial_detection` with assertion errors like:

```
Expected confidence_gate, got failed_stage='ocr' or failed_stage=None
```

This is the **expected** failure — the scans now accept (sharpness gate removed) but the tests still assert the old `confidence_gate` outcome. Task 2 fixes the test assertions. The third test `test_img4828_fails_at_page_detection` continues to pass.

These tests skip (no failure) when the benchmark image files are absent. If you see "SKIPPED" instead of FAIL, the files are gitignored on this machine — proceed to commit; Task 2 will still rewrite the assertions for whoever has the files.

- [ ] **Step 7: Verify no other tests regressed**

```bash
cd K:/Capstone-Project/auditly-project/omr-service
pytest tests/ -q --deselect tests/test_integration_fallback.py::TestPageCornerFallbackSmoke::test_img5319_reaches_confidence_gate_not_fiducial_detection --deselect tests/test_integration_fallback.py::TestPageCornerFallbackSmoke::test_img4828crop_reaches_confidence_gate_not_fiducial_detection
```

Expected: all remaining tests pass (modulo the pre-existing flaky `test_page_rejection_returns_specific_error` which may or may not be passing on any given run; both states are pre-existing and unrelated to this slice).

- [ ] **Step 8: Commit**

```bash
cd K:/Capstone-Project/auditly-project
git add omr-service/constants.py omr-service/confidence.py
git commit -m "$(cat <<'EOF'
refactor(omr): remove sharpness gate, keep as non-gating diagnostic

The whole-image Laplacian-variance gate (CONF_SHARPNESS_MIN = 80) had no
documented empirical basis (original 2026-05-29 spec recorded "ok" without
a numerical value), was diluted ~38% by including the blank header region,
and was depressed ~50% by the crop-path warp interpolation. It rejected
three known-good captures (IMG_5319, IMG_5323, IMG_4828CROP) whose bubbles
read correctly per the investigation.

`classifiable` (metric #7, threshold 0.85) directly measures per-question
mark-or-blank separation and is unaffected by header dilution or warp
interpolation. IMG_4828CROP at sharpness 32.9 with classifiable 1.000
is the direct counterexample showing whole-image sharpness does not
predict grading risk.

This commit:
- Deletes CONF_SHARPNESS_MIN from constants.py
- Removes the rejection check from confidence.py
- Preserves the cv2.Laplacian call and m["sharpness"] write so the
  metric continues to appear in ConfidenceResult.metrics for diagnostic
  use by benchmark reports and future investigations

Two integration smoke tests now fail because they assert the old
confidence_gate outcome on IMG_5319 and IMG_4828CROP. They are re-purposed
in the next commit.

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>
EOF
)"
```

---

## Task 2: Re-purpose the two stale integration tests

**Files:**
- Modify: `omr-service/tests/test_integration_fallback.py:33-80`

The two stale tests were originally written for the fiducial-fallback slice to verify that IMG_5319 and IMG_4828CROP "reach" the confidence gate rather than dying at fiducial detection. The next slice (column-2 fix) and this slice (sharpness removal) together move them past confidence rejection entirely. The tests are re-purposed to assert acceptance.

- [ ] **Step 1: Replace `test_img5319_reaches_confidence_gate_not_fiducial_detection`**

Open `omr-service/tests/test_integration_fallback.py`. The test currently reads:

```python
    def test_img5319_reaches_confidence_gate_not_fiducial_detection(self):
        """
        IMG_5319 is a loosely-framed scan where:
          - detect_page returns crop
          - primary fiducial detection finds only the 2 bottom fiducials
          - page-corner fallback provides the 2 estimated top positions

        After this fix, the pipeline must reach the confidence gate rather than
        failing at fiducial_detection.
        """
        path = _skip_if_missing("IMG_5319.JPG")
        from processor import process_image
        with open(path, "rb") as f:
            result = process_image(f.read(), sheet_id="smoke_5319")

        assert result.failed_stage != "fiducial_detection", (
            "IMG_5319 still failing at fiducial_detection — "
            "page-corner fallback did not engage"
        )
        assert result.failed_stage == "confidence_gate", (
            f"Expected confidence_gate, got failed_stage={result.failed_stage!r}  "
            f"error={result.processing_error!r}"
        )
```

Replace the entire method with:

```python
    def test_img5319_accepts_with_correct_answers(self):
        """
        IMG_5319 is a loosely-framed scan (crop path, page-corner fallback
        for fiducials) that was historically rejected at fiducial detection
        (pre 2026-06-06), then at confidence_gate on col_spacing_diff (pre
        2026-06-07 col-2 fix), then at confidence_gate on sharpness (pre
        2026-06-08 sharpness-gate removal).

        With all three blockers resolved, this scan must accept. failed_stage
        is either None (clean accept) or "ocr" (accept with the
        low_ocr_confidence flag, the same path the all-A reference scans
        take).

        Expected ≥ 72/75 answers (the col-2-correction probe measured 72;
        3 questions have faint or absent marks). The dominant fill pattern
        is "A".
        """
        path = _skip_if_missing("IMG_5319.JPG")
        from processor import process_image
        with open(path, "rb") as f:
            result = process_image(f.read(), sheet_id="smoke_5319")

        assert result.failed_stage in (None, "ocr"), (
            f"IMG_5319 should accept after sharpness-gate removal; "
            f"got failed_stage={result.failed_stage!r}  "
            f"error={result.processing_error!r}"
        )
        n_answers = sum(1 for v in result.answers.values() if v is not None)
        assert n_answers >= 72, (
            f"Expected >= 72 answers; got {n_answers}.  "
            f"failed_stage={result.failed_stage!r}"
        )
        a_count = sum(1 for v in result.answers.values() if v == "A")
        assert a_count >= 30, (
            f"Expected predominantly A pattern (>= 30); got A={a_count}. "
            f"counts: B={sum(1 for v in result.answers.values() if v == 'B')}, "
            f"C={sum(1 for v in result.answers.values() if v == 'C')}, "
            f"D={sum(1 for v in result.answers.values() if v == 'D')}, "
            f"E={sum(1 for v in result.answers.values() if v == 'E')}"
        )
```

- [ ] **Step 2: Replace `test_img4828crop_reaches_confidence_gate_not_fiducial_detection`**

The test currently reads:

```python
    def test_img4828crop_reaches_confidence_gate_not_fiducial_detection(self):
        """
        IMG_4828CROP is a manually cropped version of IMG_4828 where:
          - detect_page returns crop
          - 0 real fiducials are detected
          - page-corner fallback provides all 4 estimated positions

        After this fix, the pipeline must reach the confidence gate.
        """
        path = _skip_if_missing("IMG_4828CROP.JPG")
        from processor import process_image
        with open(path, "rb") as f:
            result = process_image(f.read(), sheet_id="smoke_4828crop")

        assert result.failed_stage != "fiducial_detection", (
            "IMG_4828CROP still failing at fiducial_detection — "
            "page-corner fallback did not engage"
        )
        assert result.failed_stage == "confidence_gate", (
            f"Expected confidence_gate, got failed_stage={result.failed_stage!r}  "
            f"error={result.processing_error!r}"
        )
```

Replace the entire method with:

```python
    def test_img4828crop_accepts_with_partial_fills(self):
        """
        IMG_4828CROP is a manually cropped IMG_4828 where page detection
        succeeds but all 4 fiducials come from page-corner estimation.
        Historically blocked at fiducial detection (pre 2026-06-06), then at
        confidence_gate on sharpness (pre 2026-06-08; classifiable was
        already 1.000 so the sharpness gate was the sole blocker).

        After sharpness-gate removal this scan must accept. The student
        filled fewer than 75 questions on the original sheet; the
        investigation measured 49 answers extracted, all classifiable.
        """
        path = _skip_if_missing("IMG_4828CROP.JPG")
        from processor import process_image
        with open(path, "rb") as f:
            result = process_image(f.read(), sheet_id="smoke_4828crop")

        assert result.failed_stage in (None, "ocr"), (
            f"IMG_4828CROP should accept after sharpness-gate removal; "
            f"got failed_stage={result.failed_stage!r}  "
            f"error={result.processing_error!r}"
        )
        n_answers = sum(1 for v in result.answers.values() if v is not None)
        assert n_answers >= 49, (
            f"Expected >= 49 answers (investigation measurement); "
            f"got {n_answers}. failed_stage={result.failed_stage!r}"
        )
```

- [ ] **Step 3: Update the module docstring**

The file's docstring at the top mentions the old acceptance criteria:

```python
"""
Integration smoke tests for the fiducial page-corner fallback.

These tests require physical scan files from benchmark_dataset/ (gitignored).
They are automatically skipped if the files are not present.

Acceptance criteria tested:
  - IMG_5319 reaches confidence_gate (was fiducial_detection before this fix)
  - IMG_4828CROP reaches confidence_gate (was fiducial_detection before this fix)
  - IMG_4828 fails at page_detection (page=reject — out of scope, no regression)
"""
```

Replace with:

```python
"""
Integration smoke tests for the OMR end-to-end pipeline on real scans.

These tests require physical scan files from benchmark_dataset/ (gitignored).
They are automatically skipped if the files are not present.

Acceptance criteria tested:
  - IMG_5319 accepts with predominantly-A answers (was rejected at
    fiducial_detection pre 2026-06-06, at col_spacing_diff pre 2026-06-07,
    at sharpness pre 2026-06-08)
  - IMG_4828CROP accepts with partial fills (was rejected at
    fiducial_detection pre 2026-06-06, at sharpness pre 2026-06-08)
  - IMG_4828 still fails at page_detection (page=reject — out of scope,
    intentional reject)
"""
```

- [ ] **Step 4: Verify the integration tests now pass**

If the benchmark/upload files are present locally:

```bash
cd K:/Capstone-Project/auditly-project/omr-service
pytest tests/test_integration_fallback.py -v
```

Expected: all 3 tests pass.

If the files are absent, the tests will SKIP (not fail). That is acceptable — the assertions are correct for whoever has the files.

- [ ] **Step 5: Verify the rest of the suite is still green**

```bash
cd K:/Capstone-Project/auditly-project/omr-service
pytest tests/ -q
```

Expected: all tests pass (modulo the pre-existing flaky `test_page_rejection_returns_specific_error` which is unrelated to this slice).

- [ ] **Step 6: Commit**

```bash
cd K:/Capstone-Project/auditly-project
git add omr-service/tests/test_integration_fallback.py
git commit -m "$(cat <<'EOF'
test(omr): update integration tests for accepting IMG_5319 / IMG_4828CROP

The two integration tests in test_integration_fallback.py were calibrated
during the fiducial-fallback slice to assert that IMG_5319 and IMG_4828CROP
reach the confidence_gate (rather than dying at fiducial_detection). The
subsequent col-2 fix and sharpness-gate removal together moved these scans
past confidence rejection entirely. The tests are now re-purposed to assert
the new acceptance behaviour.

  test_img5319_reaches_confidence_gate_not_fiducial_detection
    -> test_img5319_accepts_with_correct_answers
       asserts failed_stage in (None, "ocr"), >= 72 answers, >= 30 A's

  test_img4828crop_reaches_confidence_gate_not_fiducial_detection
    -> test_img4828crop_accepts_with_partial_fills
       asserts failed_stage in (None, "ocr"), >= 49 answers

The third test test_img4828_fails_at_page_detection is unchanged.

Module docstring is updated to reflect the new acceptance criteria.

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>
EOF
)"
```

---

## Task 3: Add regression guard against re-introducing a sharpness gate

**Files:**
- Modify: `omr-service/tests/test_confidence.py:73` (append after existing tests)

This test locks in the no-gating behaviour. It constructs a confidence-gate input that passes every other metric but has dramatically low whole-image Laplacian variance. With the sharpness gate gone, `ok` must be True.

- [ ] **Step 1: Verify the new test would have FAILED before Task 1**

Sanity check the test design: if `CONF_SHARPNESS_MIN = 80` were still active, a blurred image would produce sharpness < 80 and reject. The current code has no such gate, so the test should pass. To convince yourself this test would have failed pre-Task-1, you can mentally re-add the rejection: a Gaussian-blurred sharp test image will have Laplacian variance below 80.

(No actual git-checkout needed; this is conceptual verification before writing.)

- [ ] **Step 2: Append the regression test to `test_confidence.py`**

Open `omr-service/tests/test_confidence.py`. The file currently ends at line 75 with the closing of `test_rejects_ambiguous_fills`. Append the following test method as the final method inside `class TestAssessConfidence:`:

```python
    def test_low_whole_image_sharpness_alone_does_not_reject(self):
        """Regression guard: locks in the 2026-06-08 sharpness-gate removal.

        A confidence-gate input that passes every other metric must accept
        even when whole-image Laplacian variance is very low. If a future
        change re-introduces a sharpness rejection (whether against the
        whole image, the bubble region, or a different metric), this test
        will FAIL — making the reintroduction visible to reviewers.
        """
        # Start with the sharp baseline that other tests use.
        gray = _sharp_gray()
        # Heavy Gaussian blur drops Laplacian variance well below any
        # plausible historical threshold. Verify it really is low.
        blurred = cv2.GaussianBlur(gray, (31, 31), 10)
        sharpness = float(cv2.Laplacian(blurred, cv2.CV_64F).var())
        assert sharpness < 50, (
            f"Test setup failure: expected blurred sharpness < 50, got {sharpness}. "
            f"Adjust the Gaussian blur kernel/sigma."
        )

        r = assess_confidence(blurred, _good_fit(), _good_fit(),
                              _even_centers(), _clear_matrix())
        assert r.ok, (
            f"Sharpness alone must not reject. "
            f"r.ok={r.ok!r} r.reason={r.reason!r} metrics={r.metrics}"
        )
        # Diagnostic preservation: sharpness must still appear in metrics
        # even though it no longer gates.
        assert "sharpness" in r.metrics, (
            f"sharpness key missing from metrics dict (diagnostic should be "
            f"preserved). Got keys: {sorted(r.metrics.keys())}"
        )
        assert r.metrics["sharpness"] < 50, (
            f"Reported sharpness should match the blurred image. "
            f"Got metrics['sharpness']={r.metrics['sharpness']}"
        )
```

- [ ] **Step 3: Run the new test in isolation**

```bash
cd K:/Capstone-Project/auditly-project/omr-service
pytest tests/test_confidence.py::TestAssessConfidence::test_low_whole_image_sharpness_alone_does_not_reject -v
```

Expected: PASS. If FAIL, check the assertion details — most likely the Gaussian blur kernel/sigma produces a sharpness above 50, in which case increase the kernel size or sigma.

- [ ] **Step 4: Run the full `test_confidence.py` suite**

```bash
cd K:/Capstone-Project/auditly-project/omr-service
pytest tests/test_confidence.py -v
```

Expected: 8/8 tests pass (the 7 pre-existing tests plus the new one).

- [ ] **Step 5: Commit**

```bash
cd K:/Capstone-Project/auditly-project
git add omr-service/tests/test_confidence.py
git commit -m "$(cat <<'EOF'
test(omr): regression guard against re-introducing a sharpness gate

Adds test_low_whole_image_sharpness_alone_does_not_reject in
test_confidence.py. A Gaussian-blurred image (whole-image Laplacian
variance < 50) is passed through assess_confidence with all other
metrics satisfied. The test asserts r.ok == True and that the
"sharpness" key remains in the metrics dict for diagnostic use.

If a future change re-introduces a sharpness rejection (whole image,
bubble region, or any other variant) this test will FAIL, making the
reintroduction visible to reviewers.

Co-Authored-By: Claude Opus 4.7 <noreply@anthropic.com>
EOF
)"
```

---

## Task 4: Full validation

**Files:** (none modified)

Final cross-check that the slice satisfies the spec's acceptance criteria.

- [ ] **Step 1: Run the full test suite**

```bash
cd K:/Capstone-Project/auditly-project/omr-service
pytest tests/ -q
```

Expected: all tests pass (modulo the pre-existing flaky `test_page_rejection_returns_specific_error`; both pass and fail are pre-existing on master and unrelated to this slice).

- [ ] **Step 2: Manual probe of the four probe scans**

Run this script from the omr-service directory:

```bash
cd K:/Capstone-Project/auditly-project/omr-service
python - <<'PY'
import os, sys
sys.path.insert(0, ".")
from processor import process_image

scans = [
    ("IMG_5319",         "benchmark_dataset/IMG_5319.JPG"),
    ("IMG_5323",         "benchmark_dataset/IMG_5323.JPG"),
    ("IMG_4828CROP",     "benchmark_dataset/IMG_4828CROP.JPG"),
    ("IMG_4828",         "benchmark_dataset/IMG_4828.JPG"),
    ("ref_721a1abe",     "../uploads/omr/cmpfoyt430001cgxc3ae8yd2m/721a1abe-b77a-4ea8-85e4-a282914e5730.JPG"),
    ("PT_allA_571cef62", "../uploads/omr/cmpdtrul30001jfor1g0lz4kf/571cef62-bd5f-4e0f-96ef-c7f953d6b115.JPG"),
]
print(f"{'scan':<20} {'failed_stage':<22} {'ans/75':>7} {'sharpness':>10}")
for label, path in scans:
    if not os.path.exists(path):
        print(f"{label:<20} (file missing)"); continue
    with open(path, "rb") as f:
        r = process_image(f.read(), label)
    n_ans = sum(1 for v in (r.answers or {}).values() if v is not None)
    # sharpness is in processing_error only on failure; for accepted scans
    # we lose visibility of it from the public API. Just report what we have.
    print(f"{label:<20} {str(r.failed_stage):<22} {n_ans:>7}")
PY
```

Expected output (within reason for the probe scans):

```
IMG_5319             ocr                         72
IMG_5323             ocr                         75
IMG_4828CROP         ocr                         49
IMG_4828             page_detection               0
ref_721a1abe         ocr                         75
PT_allA_571cef62     ocr                         75
```

(`failed_stage="ocr"` indicates `low_ocr_confidence` — the scan is accepted and answers are returned; the OCR confidence flag is informational.)

Specifically verify:
- IMG_5319, IMG_5323, IMG_4828CROP no longer show `confidence_gate` (they now show `ocr` or `None`).
- IMG_4828 still shows `page_detection` (out of scope; unchanged).
- ref_721a1abe and PT_allA_571cef62 still accept (unchanged from prior slice).

If any probe scan files are absent locally, skip the unavailable rows — this probe is informational, not a gating check.

- [ ] **Step 3: Verify the commit history is exactly the three commits planned**

```bash
cd K:/Capstone-Project/auditly-project
git log --oneline -4
```

Expected the top 3 commits are (in order):

```
<sha> test(omr): regression guard against re-introducing a sharpness gate
<sha> test(omr): update integration tests for accepting IMG_5319 / IMG_4828CROP
<sha> refactor(omr): remove sharpness gate, keep as non-gating diagnostic
<sha> docs(omr): design spec for sharpness gate removal
```

If commits are different (extra commits, mis-ordering), stop and investigate before proceeding.

- [ ] **Step 4: Verify the metrics dict still includes `sharpness` on accepted scans**

This is a sanity check that the diagnostic preservation worked.

```bash
cd K:/Capstone-Project/auditly-project/omr-service
python - <<'PY'
import os, sys
sys.path.insert(0, ".")
import cv2, numpy as np
from page_detect import detect_page, crop_to_page_bbox
from fiducial import detect_fiducials_with_fallback, warp_to_canonical
from normalize import flat_field
from grid import detect_row_anchors, detect_column_centers, build_bubble_grid
from bubbles import sample_all_bubbles
from confidence import assess_confidence

# Use ref_721a1abe — it accepts and goes all the way through assess_confidence
path = "../uploads/omr/cmpfoyt430001cgxc3ae8yd2m/721a1abe-b77a-4ea8-85e4-a282914e5730.JPG"
if not os.path.exists(path):
    print("Probe file missing; skipping sharpness-key check")
    sys.exit(0)

img = cv2.imread(path)
page = detect_page(img)
xs = [c[0] for c in page.corners]; ys = [c[1] for c in page.corners]
img_f = crop_to_page_bbox(img, page.corners)
lpc = [(c[0]-min(xs), c[1]-min(ys)) for c in page.corners]
fid = detect_fiducials_with_fallback(img_f, lpc)
warped = warp_to_canonical(img_f, fid.corners)
flat = flat_field(warped); gray = cv2.cvtColor(warped, cv2.COLOR_BGR2GRAY)
det = detect_row_anchors(flat)
col = detect_column_centers(flat, det.anchors)
grid = build_bubble_grid(det.anchors, col)
matrix = sample_all_bubbles(gray, grid)
conf = assess_confidence(gray, det.left_fit, det.right_fit, col, matrix)
print(f"ok={conf.ok}")
print(f"metrics keys: {sorted(conf.metrics.keys())}")
assert "sharpness" in conf.metrics, "sharpness MISSING from metrics — diagnostic preservation failed"
print(f"sharpness value: {conf.metrics['sharpness']}")
print("OK: sharpness diagnostic is preserved.")
PY
```

Expected: `sharpness` is present in the metrics dict with a numeric value. If the probe scan is missing, the script exits cleanly; the unit-test step 3 already confirmed the key is preserved via `_sharp_gray` + `_clear_matrix`.

---

## Self-review against spec

| Spec section | Covered by task |
|---|---|
| §1 Problem statement | (context only — no implementation) |
| §2 Architecture (8 metrics → 7 gating + 1 diagnostic) | Task 1 |
| §3.1 Delete `CONF_SHARPNESS_MIN` from constants.py | Task 1 Step 2 |
| §3.2 Remove `CONF_SHARPNESS_MIN` from confidence.py imports | Task 1 Step 3 |
| §3.2 Update metric #8 comment | Task 1 Step 4 |
| §3.2 Delete the 2-line rejection check, keep computation | Task 1 Step 4 |
| §4.1 Re-purpose `test_img5319_...` | Task 2 Step 1 |
| §4.1 Re-purpose `test_img4828crop_...` | Task 2 Step 2 |
| §4.1 Keep `test_img4828_fails_at_page_detection` unchanged | (no task — explicitly not modified) |
| §4.2 Add `test_low_whole_image_sharpness_alone_does_not_reject` | Task 3 |
| §4.3 Other tests pass unchanged | Task 1 Step 7, Task 4 Step 1 |
| §5 User-visible behaviour change | Task 4 Step 2 |
| §6 Scope confirmation | (out-of-scope items are explicitly NOT touched in any task) |
| §7 Three commits, independently revertable | Tasks 1, 2, 3 each commit once |
| §8.1 Algorithmic correctness — new test + existing pass | Tasks 3, 4 |
| §8.2 Real-scan behaviour | Task 4 Step 2 |
| §8.3 Diagnostic preservation — `sharpness` in metrics dict | Task 3 Step 2 (test), Task 4 Step 4 (probe) |
