"""
Integration test for the column-2 detection fix.

T5: ref_721a1abe (a known-good capture from the calibration upload set)
must move from confidence_reject to ACCEPT after the column-2 fix is
applied. Of the four probe scans investigated, this is the only one whose
acceptance status changes in this slice — IMG_5319, IMG_5323 and
IMG_4828CROP still reject at the confidence gate (on the sharpness metric,
which is intentionally out of scope for this slice).

If the reference upload file is not present, the test skips with a clear
message indicating what verification was deferred.
"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, os.path.dirname(__file__))

from _helpers import skip_if_missing  # noqa: E402


_REF_SCAN_PATH = os.path.join(
    os.path.dirname(__file__), "..", "..",
    "uploads", "omr", "cmpfoyt430001cgxc3ae8yd2m",
    "721a1abe-b77a-4ea8-85e4-a282914e5730.JPG",
)


class TestColumnBandCorrection:

    def test_reference_scan_accepts_after_column2_fix(self):
        """T5 — BEHAVIORAL DIFF: ref_721a1abe moves reject → accept.

        Before the column-2 fix:
          - col_spacing_diff = 0.1618 (> CONF_COL_SPACING_DIFF_MAX = 0.08)
          - failed_stage = "confidence_gate"
          - 0 answers returned

        After the column-2 fix:
          - col_spacing_diff drops below 0.01 (all gates pass)
          - All-B fill pattern reads cleanly: 75/75 B answers
          - failed_stage is None (accept) OR failed_stage == "ocr"
            (accept with low_ocr_confidence flag; same path as the all-A
             pass-through scans currently take)
        """
        path = skip_if_missing(
            _REF_SCAN_PATH,
            purpose="ref_721a1abe acceptance after column-2 fix",
        )
        from processor import process_image
        with open(path, "rb") as f:
            result = process_image(f.read(), sheet_id="col2_correction_ref")

        # The reference scan should NOT reject at confidence_gate any more.
        assert result.failed_stage != "confidence_gate", (
            f"Reference scan still rejecting at confidence_gate; column-2 fix "
            f"did not take effect. failed_stage={result.failed_stage!r}  "
            f"error={result.processing_error!r}"
        )

        # The scan must produce 75 answers (either fully accepted, or accepted
        # with a low_ocr_confidence flag — same code path as the all-A scans).
        n_answers = sum(1 for v in (result.answers or {}).values()
                        if v is not None)
        assert n_answers == 75, (
            f"Expected 75/75 answers extracted; got {n_answers}.  "
            f"failed_stage={result.failed_stage!r}  "
            f"error={result.processing_error!r}"
        )

        # The reference is the all-B fill pattern.
        b_count = sum(1 for v in result.answers.values() if v == "B")
        assert b_count == 75, (
            f"Expected 75 B answers (reference is all-B fill); got {b_count}. "
            f"Other counts: A={sum(1 for v in result.answers.values() if v == 'A')}, "
            f"C={sum(1 for v in result.answers.values() if v == 'C')}, "
            f"D={sum(1 for v in result.answers.values() if v == 'D')}, "
            f"E={sum(1 for v in result.answers.values() if v == 'E')}"
        )
