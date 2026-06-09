# OMR Fiducial Soft-Crop and Min-Area Recalibration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Lower `FIDUCIAL_MIN_AREA` from 4,000 to 2,800 canonical px² (so all four corner fiducials are detectable in cropped images) and add a `soft_crop` action to `detect_page()` so scans with a valid near-quad contour receive a crop-and-try rather than a hard page_detection reject.

**Architecture:** Two independent constant/logic changes, one pipeline change. Task 1 is pure calibration (same pattern as Phase 1). Task 2 adds a new `detect_page()` output action. Task 3 wires that action into `processor.py` and updates the one integration test that asserts IMG_4828 fails at `page_detection` (it now proceeds further).

**Tech Stack:** Python 3.11, pytest, OpenCV (`cv2`) — no new dependencies.

---

## File Map

| File | Change |
|---|---|
| `omr-service/constants.py` line 41 | `FIDUCIAL_MIN_AREA` 4000 → 2800; update comment block |
| `omr-service/tests/test_fiducial.py` | Add `TestFiducialMinAreaThreshold` with small-fiducial boundary test |
| `omr-service/page_detect.py` line 215 | Replace final `return PageDetection("reject",…)` with soft_crop branch |
| `omr-service/tests/test_page_detect.py` | Tighten circle test; add `test_soft_crop_returned_for_near_quad_below_rectangularity` |
| `omr-service/processor.py` lines 205–217 | Merge `soft_crop` into the `crop` branch with a warning log |
| `omr-service/tests/test_integration_fallback.py` lines 114–130 | Rename `test_img4828_fails_at_page_detection` → `test_img4828_no_longer_rejected_at_page_detection`; update assertion |

---

## Task 1: Recalibrate FIDUCIAL_MIN_AREA

**Files:**
- Modify: `omr-service/constants.py` (lines 35–42)
- Modify: `omr-service/tests/test_fiducial.py` (add class after existing tests)

- [ ] **Step 1: Confirm baseline — all tests pass**

```
cd K:\Capstone-Project\auditly-project\omr-service
pytest tests/ -q 2>&1 | tail -3
```

Expected: all pass.

- [ ] **Step 2: Write the failing boundary test**

In `omr-service/tests/test_fiducial.py`, add this class after the existing `TestWarpToCanonical` class:

```python
class TestFiducialMinAreaThreshold:
    def test_small_fiducials_detected_with_new_threshold(self):
        """
        Fiducials of ~289 px² at test-image scale correspond to ~3 325 canonical px²
        (289 / scale, where scale = 750*975 / 2550*3300 ≈ 0.0869).
        This is ABOVE the new threshold (2 800) but BELOW the old threshold (4 000)
        at this scale:
          new min_area = 2800 * 0.0869 ≈ 243 px²  →  289 > 243  ✓  detected
          old min_area = 4000 * 0.0869 ≈ 348 px²  →  289 < 348  ✗  would miss

        With FIDUCIAL_MIN_AREA=2800, all four 17×17 fiducials must be found.
        """
        width, height = 750, 975
        margin, size = 30, 17
        img = np.ones((height, width, 3), dtype=np.uint8) * 255  # white background
        # Draw 4 black fiducial squares near corners
        corners_xy = [
            (margin, margin),
            (width - margin - size, margin),
            (margin, height - margin - size),
            (width - margin - size, height - margin - size),
        ]
        for (x, y) in corners_xy:
            cv2.rectangle(img, (x, y), (x + size, y + size), (0, 0, 0), -1)

        result = detect_fiducials(img)
        assert result is not None, (
            "detect_fiducials returned None for 17×17 fiducials — "
            "FIDUCIAL_MIN_AREA may still be 4000 (too high for these fiducials)"
        )
        assert len(result) == 4
```

- [ ] **Step 3: Run the new test — confirm it FAILS**

```
cd K:\Capstone-Project\auditly-project\omr-service
pytest tests/test_fiducial.py::TestFiducialMinAreaThreshold::test_small_fiducials_detected_with_new_threshold -v
```

Expected: FAIL (detect_fiducials returns None because 289 < 348 = old scaled threshold).

- [ ] **Step 4: Replace the FIDUCIAL_MIN_AREA block in constants.py**

In `omr-service/constants.py`, find and replace lines 35–41:

```python
# ── Fiducial squares ─────────────────────────────────────────────────
# ~8 mm black squares at each corner.
# Min/max area in CANONICAL space — scaled down for the actual input
# image size by detect_fiducials() before filtering.
# Timing marks (~3×5 mm, area ≈ 1 600–2 200 px² canonical) fall
# BELOW FIDUCIAL_MIN_AREA and are excluded automatically.
FIDUCIAL_MIN_AREA = 4000   # px² canonical  (timing marks: ≤ 2 200)
```

Replace with:

```python
# ── Fiducial squares ─────────────────────────────────────────────────
# ~8 mm black squares at each corner.
# Min/max area in CANONICAL space — scaled down for the actual input
# image size by detect_fiducials() before filtering.
# Timing marks (~3×5 mm, area ≈ 1 600–2 200 px² canonical) fall
# BELOW FIDUCIAL_MIN_AREA and are excluded automatically.
#
# Empirical recalibration 2026-06-09 against real 3024×4032 captures:
#   largest fiducial (BL):  ~4 916 px² at scale≈1.0 (after page crop)
#   smallest fiducial (TR): ~3 100–3 308 px² at scale≈1.0
# 4 000 put TR below threshold; primary detection found only 2–3
# fiducials and relied on the page-corner fallback for the rest.
# 2 800 admits all four fiducials with ~10% safety margin below 3 100.
# Timing marks (≤ 2 200 px²) remain well below the new threshold.
FIDUCIAL_MIN_AREA = 2800   # px² canonical  (timing marks: ≤ 2 200)
```

- [ ] **Step 5: Run the boundary test — confirm it PASSES**

```
cd K:\Capstone-Project\auditly-project\omr-service
pytest tests/test_fiducial.py::TestFiducialMinAreaThreshold::test_small_fiducials_detected_with_new_threshold -v
```

Expected: PASS.

- [ ] **Step 6: Run full suite — confirm all pass**

```
cd K:\Capstone-Project\auditly-project\omr-service
pytest tests/ -q 2>&1 | tail -3
```

Expected: all pass.

- [ ] **Step 7: Commit**

```bash
git -C "K:/Capstone-Project/auditly-project" add omr-service/constants.py omr-service/tests/test_fiducial.py
git -C "K:/Capstone-Project/auditly-project" commit -m "$(cat <<'EOF'
refactor(omr): lower fiducial min-area threshold from 4000 to 2800 canonical px²

Empirical sweep of real 3024×4032 captures shows TR fiducials as small as
~3 100 px² after crop, below the old 4 000 threshold. Primary detection
found 2–3 fiducials and relied on page-corner fallback for the rest.
2 800 admits all four corners (~10% margin) while keeping timing marks
(≤ 2 200 px²) excluded.

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
EOF
)"
```

---

## Task 2: Add soft_crop action to page_detect.py

**Files:**
- Modify: `omr-service/page_detect.py` (line 215 — final return in `detect_page()`)
- Modify: `omr-service/tests/test_page_detect.py` (tighten circle test; add soft_crop test to `TestDetectPage`)

- [ ] **Step 1: Tighten the circle test assertion**

In `omr-service/tests/test_page_detect.py`, find `test_no_quadrilateral_returns_reject`
(lines 252–261). The current assertion `d.reason in ("no_quadrilateral", "not_rectangular_enough")`
must be tightened: after the soft_crop change, `not_rectangular_enough` with a valid quad
returns `soft_crop`, not `reject`. A circle always produces `no_quadrilateral` (its contour
cannot be reduced to 4 convex vertices by approxPolyDP). Tighten to:

```python
    def test_no_quadrilateral_returns_reject(self):
        # Big white CIRCLE on dark background -> not a quad.
        # A circle's approxPolyDP never reduces to exactly 4 convex vertices,
        # so detect_page must return reject with reason no_quadrilateral.
        img = np.full((2000, 2000, 3), 30, np.uint8)
        cv2.circle(img, (1000, 1000), 600, (255, 255, 255), -1)
        d = detect_page(img)
        assert d.action == "reject"
        assert d.corners is None
        assert d.reason == "no_quadrilateral"
```

- [ ] **Step 2: Run the circle test to confirm it still passes**

```
cd K:\Capstone-Project\auditly-project\omr-service
pytest tests/test_page_detect.py::TestDetectPage::test_no_quadrilateral_returns_reject -v
```

Expected: PASS (the circle produces `no_quadrilateral`, which is still correct).

- [ ] **Step 3: Write the failing soft_crop test**

A diamond (kite) shape on a dark background has rectangularity ≈ 0.50 and
shape_ratio ≈ 0.72 — it passes shape_ratio and area_fraction gates but fails
`not_rectangular_enough`. With a valid 4-vertex convex approx, this must return
`soft_crop` after the change.

Add this method to `TestDetectPage` in `omr-service/tests/test_page_detect.py`,
after `test_no_quadrilateral_returns_reject`:

```python
    def test_soft_crop_returned_for_near_quad_below_rectangularity(self):
        """A diamond (kite) shape on dark background: passes area_fraction and
        shape_ratio gates, has a valid 4-vertex convex approx, but fails
        rectangularity (~0.50 << 0.80). detect_page must return soft_crop.

        Geometry (3000x4000 image):
          vertices: (1500,200), (2800,1500), (1500,3800), (200,1500)
          area ≈ 4 680 000 px²  (= d1*d2/2 = 3600*2600/2)
          minAreaRect ≈ 2600×3600 = 9 360 000 px²
          rectangularity ≈ 0.50  <  PAGE_RECTANGULARITY_MIN (0.80)  ✓ fails gate
          shape_ratio ≈ 0.72  ∈ [0.65, 0.90]  ✓ passes gate
          area_fraction ≈ 0.39  >  0.15  ✓ passes gate
        """
        img = np.full((4000, 3000, 3), 30, np.uint8)
        pts = np.array(
            [[1500, 200], [2800, 1500], [1500, 3800], [200, 1500]],
            dtype=np.int32,
        )
        cv2.fillPoly(img, [pts], (255, 255, 255))
        d = detect_page(img)
        assert d.action == "soft_crop", (
            f"Expected soft_crop for low-rectangularity quad, "
            f"got action={d.action!r} reason={d.reason!r} metrics={d.metrics}"
        )
        assert d.corners is not None
        assert len(d.corners) == 4
        assert d.reason == "not_rectangular_enough"
```

- [ ] **Step 4: Run the soft_crop test — confirm it FAILS**

```
cd K:\Capstone-Project\auditly-project\omr-service
pytest tests/test_page_detect.py::TestDetectPage::test_soft_crop_returned_for_near_quad_below_rectangularity -v
```

Expected: FAIL — `detect_page` returns `reject`, not `soft_crop` (the soft_crop logic
doesn't exist yet).

- [ ] **Step 5: Add soft_crop logic to detect_page()**

In `omr-service/page_detect.py`, find line 215 — the final return statement:

```python
    metrics = _metrics_to_dict(best_failed_metrics) if best_failed_metrics else {}
    return PageDetection("reject", None, best_failed_reason, metrics)
```

Replace with:

```python
    metrics = _metrics_to_dict(best_failed_metrics) if best_failed_metrics else {}
    if (best_failed_metrics is not None
            and best_failed_metrics.approx is not None
            and best_failed_reason == "not_rectangular_enough"):
        corners = _order_corners(best_failed_metrics.approx.reshape(-1, 2).tolist())
        return PageDetection("soft_crop", corners, best_failed_reason, metrics)
    return PageDetection("reject", None, best_failed_reason, metrics)
```

- [ ] **Step 6: Run the soft_crop test — confirm it PASSES**

```
cd K:\Capstone-Project\auditly-project\omr-service
pytest tests/test_page_detect.py::TestDetectPage::test_soft_crop_returned_for_near_quad_below_rectangularity -v
```

Expected: PASS.

- [ ] **Step 7: Run full suite — confirm all pass**

```
cd K:\Capstone-Project\auditly-project\omr-service
pytest tests/ -q 2>&1 | tail -3
```

Expected: all pass. Specifically verify that `test_implausible_aspect_returns_reject`
still passes — a narrow rectangle (aspect_implausible) must still return `reject`
because `aspect_implausible != "not_rectangular_enough"` and is not caught by soft_crop.

- [ ] **Step 8: Commit**

```bash
git -C "K:/Capstone-Project/auditly-project" add omr-service/page_detect.py omr-service/tests/test_page_detect.py
git -C "K:/Capstone-Project/auditly-project" commit -m "$(cat <<'EOF'
feat(omr): add soft_crop action for near-quad page-detection failures

When detect_page() finds a valid 4-vertex convex quad that fails only the
rectangularity gate, return soft_crop (with corners) instead of reject.
Scans like IMG_4828 (rect=0.799) get a best-effort crop-and-try rather than
a hard reject. Aspect-implausible shapes (phones, credit cards) remain
hard-rejected since they fail a different gate.

Also tighten test_no_quadrilateral_returns_reject to assert exactly
"no_quadrilateral" — a circle cannot approximate to 4 convex vertices.

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
EOF
)"
```

---

## Task 3: Handle soft_crop in processor.py and update IMG_4828 integration test

**Files:**
- Modify: `omr-service/processor.py` (lines 205–217)
- Modify: `omr-service/tests/test_integration_fallback.py` (rename + update `test_img4828_fails_at_page_detection`)

- [ ] **Step 1: Update the IMG_4828 integration test**

In `omr-service/tests/test_integration_fallback.py`, find `test_img4828_fails_at_page_detection`
(lines 114–130). Replace the entire method (name + docstring + body):

```python
    def test_img4828_no_longer_rejected_at_page_detection(self):
        """
        IMG_4828 (rect=0.799) previously failed at page_detection with
        reason=not_rectangular_enough. After the soft_crop change (2026-06-09),
        its near-quad contour is used as a best-effort crop hint and the scan
        proceeds to fiducial detection.

        IMG_4828 has a glare blob that partially merges with the page contour
        (inflating the bounding rect → low rectangularity) and an obscured TL
        fiducial. It will still fail downstream (fiducial_detection or
        confidence_gate), but no longer at page_detection. The exact downstream
        stage is not asserted — it may evolve as later gates are tuned.
        """
        path = _skip_if_missing("IMG_4828.JPG")
        from processor import process_image
        with open(path, "rb") as f:
            result = process_image(f.read(), sheet_id="smoke_4828")

        assert result.failed_stage not in (
            "page_detection", "decode", "validate", "unknown"
        ), (
            f"IMG_4828 should pass page_detection after soft_crop change. "
            f"failed_stage={result.failed_stage!r} "
            f"processing_error={result.processing_error!r}"
        )
```

- [ ] **Step 2: Run the updated integration test — confirm it FAILS (or skips)**

```
cd K:\Capstone-Project\auditly-project\omr-service
pytest tests/test_integration_fallback.py::TestPageCornerFallbackSmoke::test_img4828_no_longer_rejected_at_page_detection -v
```

Expected: either SKIP (if IMG_4828.JPG is not on disk) or FAIL (processor still
hard-rejects at page_detection because `soft_crop` isn't handled yet). If it skips,
proceed to the next step regardless.

- [ ] **Step 3: Update Stage 2.5 in processor.py**

In `omr-service/processor.py`, find this block (lines 205–217):

```python
        if page.action == "crop":
            img_for_fiducial = crop_to_page_bbox(img, page.corners)
            if DEBUG_OMR:
                _save_artifact("02c_page_cropped", img_for_fiducial, tag)
            xs = [c[0] for c in page.corners]
            ys = [c[1] for c in page.corners]
            x_min, y_min = min(xs), min(ys)
            local_page_corners = [
                (c[0] - x_min, c[1] - y_min) for c in page.corners
            ]
        else:
            img_for_fiducial = img
            local_page_corners = None
```

Replace with:

```python
        if page.action in ("crop", "soft_crop"):
            if page.action == "soft_crop":
                logger.warning(
                    "[%s] soft_crop — page quad failed '%s' (rect<0.80); "
                    "attempting fiducial detection on best-effort crop",
                    tag, page.reason,
                )
            img_for_fiducial = crop_to_page_bbox(img, page.corners)
            if DEBUG_OMR:
                _save_artifact("02c_page_cropped", img_for_fiducial, tag)
            xs = [c[0] for c in page.corners]
            ys = [c[1] for c in page.corners]
            x_min, y_min = min(xs), min(ys)
            local_page_corners = [
                (c[0] - x_min, c[1] - y_min) for c in page.corners
            ]
        else:
            img_for_fiducial = img
            local_page_corners = None
```

- [ ] **Step 4: Run the full test suite — confirm all pass**

```
cd K:\Capstone-Project\auditly-project\omr-service
pytest tests/ -q 2>&1 | tail -3
```

Expected: all pass (integration tests may skip if image files are absent — that's fine).

- [ ] **Step 5: Commit**

```bash
git -C "K:/Capstone-Project/auditly-project" add omr-service/processor.py omr-service/tests/test_integration_fallback.py
git -C "K:/Capstone-Project/auditly-project" commit -m "$(cat <<'EOF'
feat(omr): route soft_crop scans through fiducial detection; update IMG_4828 test

Merge soft_crop into the crop branch in processor.py Stage 2.5. Scans whose
page quad fails only the rectangularity gate now receive a best-effort crop
and proceed to fiducial detection (with page-corner fallback available) rather
than hard-rejecting at page_detection.

Update test_img4828_fails_at_page_detection → test_img4828_no_longer_rejected_
at_page_detection. IMG_4828 (rect=0.799) now receives soft_crop and proceeds
past page_detection.

Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
EOF
)"
```

---

## Validation

After all three tasks:

- [ ] `pytest omr-service/tests/ -q` — all pass
- [ ] `grep FIDUCIAL_MIN_AREA omr-service/constants.py` → `FIDUCIAL_MIN_AREA = 2800`
- [ ] `git -C "K:/Capstone-Project/auditly-project" log --oneline -3` shows the three commits
- [ ] Confirm `test_implausible_aspect_returns_reject` still passes (aspect_implausible → hard reject, not soft_crop)
- [ ] Confirm `test_no_quadrilateral_returns_reject` now asserts `d.reason == "no_quadrilateral"` (tightened)
