"""
Integration smoke tests for the fiducial page-corner fallback.

These tests require physical scan files from benchmark_dataset/ (gitignored).
They are automatically skipped if the files are not present.

Acceptance criteria tested:
  - IMG_5319 reaches confidence_gate (was fiducial_detection before this fix)
  - IMG_4828CROP reaches confidence_gate (was fiducial_detection before this fix)
  - IMG_4828 fails at page_detection (page=reject — out of scope, no regression)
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

    def test_img4828_fails_at_page_detection(self):
        """
        IMG_4828 (original, not cropped): detect_page returns reject due to
        rectangularity < 0.90.  No fiducial fallback is possible; the pipeline
        must fail at page_detection.  This is the correct, expected behaviour
        for this scan — it is explicitly out of scope for this fix.
        """
        path = _skip_if_missing("IMG_4828.JPG")
        from processor import process_image
        with open(path, "rb") as f:
            result = process_image(f.read(), sheet_id="smoke_4828")

        assert result.failed_stage == "page_detection", (
            f"Expected page_detection, got failed_stage={result.failed_stage!r}  "
            f"error={result.processing_error!r}"
        )
