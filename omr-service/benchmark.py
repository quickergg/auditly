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


QUESTION_VERDICTS = (
    "correct",
    "wrong_choice",
    "missed_mark",
    "spurious_mark",
    "double_correct",
    "double_missed",
)


def score_question(
    predicted: str | None,
    expected: str,
    faint: bool,
    double_flagged: bool = False,
) -> str:
    """Bucket a single question result into one of the six verdicts.

    Args:
        predicted: extracted answer letter A-E, or None if blank.
        expected: ground-truth char: A-E, '_' for blank, 'X' for double.
        faint: whether the predicted answer was recovered via the faint
            fallback (informational; does not change the verdict).
        double_flagged: whether the pipeline raised a "double" BubbleIssue
            for this question. Required to distinguish a correctly-detected
            double (`double_correct`) from a silent single pick (`double_missed`).
    """
    if expected == "X":
        return "double_correct" if double_flagged and predicted is None else "double_missed"
    if expected == "_":
        return "spurious_mark" if predicted is not None else "correct"
    # expected is A-E
    if predicted is None:
        return "missed_mark"
    return "correct" if predicted == expected else "wrong_choice"
