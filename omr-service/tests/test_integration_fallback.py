"""
Integration smoke tests for the OMR end-to-end pipeline on real scans.

These tests require physical scan files from benchmark_dataset/ (gitignored).
They are automatically skipped if the files are not present.

Acceptance criteria tested:
  - IMG_5319 accepts with predominantly-A answers (was rejected at
    fiducial_detection pre 2026-06-06, at col_spacing_diff pre 2026-06-07,
    at sharpness pre 2026-06-08)
  - IMG_4828CROP rejects at confidence_gate. The failing metric inside the
    gate has shifted from sharpness (pre 2026-06-08) to classifiable
    (2026-06-08+); the gate-level assertion remains the same.
  - IMG_4828 (original) gets soft_crop from page_detection (rectangularity
    0.799, glare-blob merge) and proceeds to fiducial_detection where it
    fails — the glare contour prevents reliable fiducial recovery.
"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, os.path.dirname(__file__))

from _helpers import skip_if_missing  # noqa: E402

_DATASET = os.path.join(os.path.dirname(__file__), "..", "benchmark_dataset")


def _path(fname: str) -> str:
    return os.path.join(_DATASET, fname)


def _skip_if_missing(fname: str) -> str:
    """Thin wrapper preserving the existing call site signature."""
    return skip_if_missing(_path(fname),
                           purpose="page-corner fallback smoke test")


class TestPageCornerFallbackSmoke:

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

        Expected >= 70 answers (post-implementation production measurement);
        dominant fill pattern is "A".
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
        assert n_answers >= 70, (
            f"Expected >= 70 answers; got {n_answers}.  "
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

    def test_img4828crop_reaches_confidence_gate_not_fiducial_detection(self):
        """
        IMG_4828CROP is a manually cropped version of IMG_4828 where:
          - detect_page returns crop
          - 0 real fiducials are detected
          - page-corner fallback provides all 4 estimated positions

        After the page-corner fallback fix (2026-06-06), the pipeline must
        reach the confidence gate. The exact failing metric inside that gate
        has evolved as upstream issues were resolved:
          - pre 2026-06-07: sharpness 32.9 < 80
          - pre 2026-06-08 (col-2 fix landed): still sharpness
          - 2026-06-08+ (sharpness removed): classifiable 0.827 < 0.85

        The 0.827 reflects genuinely ambiguous bubbles (multiple close fills
        per question — see investigation findings). Whether to lower
        CONF_MIN_CLASSIFIABLE is a separate calibration question outside
        the sharpness-removal slice's scope. This test continues to assert
        confidence_gate because that is the gate that fires.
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

    def test_img4828_gets_soft_crop_and_fails_at_fiducial_detection(self):
        """
        IMG_4828 (original, not cropped): detect_page returns soft_crop due to
        rectangularity 0.799 (glare blob merges with page contour, inflating
        the bounding rect). With soft_crop implemented (2026-06-09), the
        pipeline proceeds past page_detection and attempts fiducial detection
        using the best-effort quad corners, but fails there because the
        glare-merged contour prevents reliable fiducial marker recovery.
        """
        path = _skip_if_missing("IMG_4828.JPG")
        from processor import process_image
        with open(path, "rb") as f:
            result = process_image(f.read(), sheet_id="smoke_4828")

        assert result.failed_stage != "page_detection", (
            f"IMG_4828 should pass page_detection via soft_crop; "
            f"got failed_stage={result.failed_stage!r}  "
            f"error={result.processing_error!r}"
        )
        assert result.failed_stage == "fiducial_detection", (
            f"Expected fiducial_detection after soft_crop, "
            f"got failed_stage={result.failed_stage!r}  "
            f"error={result.processing_error!r}"
        )

    def test_b914b582_reaches_past_page_detection(self):
        """b914b582 (shape_ratio 0.8433, rectangularity 0.8847) was rejected at
        page_detection with reason=aspect_implausible before 2026-06-08, then
        with reason=not_rectangular_enough between 2026-06-08 and 2026-06-09.
        After the rectangularity recalibration to 0.80, it must pass
        page_detection entirely (failed_stage != 'page_detection')."""
        path = skip_if_missing(
            os.path.join(os.path.dirname(__file__), "..", "..",
                         "uploads", "omr", "cmpfoyt430001cgxc3ae8yd2m",
                         "b914b582-1edf-4c83-861b-559eeda04765.JPG"),
            purpose="shape_ratio recalibration regression for b914b582",
        )
        from processor import process_image
        with open(path, "rb") as f:
            result = process_image(f.read(), sheet_id="smoke_b914b582")

        assert result.failed_stage not in ("page_detection", "decode", "validate", "unknown"), (
            f"b914b582 (rect=0.8847) should pass page_detection after "
            f"rectangularity recalibration to 0.80. "
            f"failed_stage={result.failed_stage!r} "
            f"processing_error={result.processing_error!r}"
        )

    def test_cd8ff3f4_reaches_past_page_detection(self):
        """cd8ff3f4 (shape_ratio 0.8511, rectangularity 0.8913) was rejected at
        page_detection with reason=aspect_implausible before 2026-06-08, then
        with reason=not_rectangular_enough between 2026-06-08 and 2026-06-09.
        After the rectangularity recalibration to 0.80, it must pass
        page_detection entirely (failed_stage != 'page_detection')."""
        path = skip_if_missing(
            os.path.join(os.path.dirname(__file__), "..", "..",
                         "uploads", "omr", "cmpfoyt430001cgxc3ae8yd2m",
                         "cd8ff3f4-9f61-4075-9e1c-556338ebdfb2.JPG"),
            purpose="shape_ratio recalibration regression for cd8ff3f4",
        )
        from processor import process_image
        with open(path, "rb") as f:
            result = process_image(f.read(), sheet_id="smoke_cd8ff3f4")

        assert result.failed_stage not in ("page_detection", "decode", "validate", "unknown"), (
            f"cd8ff3f4 (rect=0.8913) should pass page_detection after "
            f"rectangularity recalibration to 0.80. "
            f"failed_stage={result.failed_stage!r} "
            f"processing_error={result.processing_error!r}"
        )
