"""
OMR validation & benchmarking harness.

See docs/superpowers/specs/2026-05-29-omr-validation-benchmark-design.md
"""

SHEET_OUTCOMES = (
    "correctly_accepted",
    "accepted_wrong",
    "false_accept",
    "correctly_rejected",
    "false_reject",
)


def classify_sheet_outcome(should_accept: bool, accepted: bool, all_correct: bool) -> str:
    """Bucket a sheet result into one of the five outcomes from the spec.

    `all_correct` is ignored when should_accept=False (a bad scan that was
    accepted is `false_accept` regardless of how its answers look).
    """
    if should_accept and accepted and all_correct:
        return "correctly_accepted"
    if should_accept and accepted:
        return "accepted_wrong"
    if should_accept and not accepted:
        return "false_reject"
    if not should_accept and accepted:
        return "false_accept"
    return "correctly_rejected"
