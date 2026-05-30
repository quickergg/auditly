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


import csv
from dataclasses import dataclass, field
from typing import TextIO


# Allowed condition keys (the value side is free-form so the user can record
# camera models / fill descriptions without code changes).
_CONDITION_KEYS = {"lighting", "angle", "curve", "fill", "content", "camera"}
# Additive tags that appear bare (no `key=value`).
_ADDITIVE_TAGS = {"hasBlanks", "hasDoubles"}

_REQUIRED_COLUMNS = ("filename", "should_accept", "answers", "conditions", "notes")
_ALLOWED_ANSWER_CHARS = set("ABCDE_X")


@dataclass
class ManifestRow:
    filename: str
    should_accept: bool
    answers: str                       # exactly 75 chars from {A,B,C,D,E,_,X}
    conditions: list[str] = field(default_factory=list)
    notes: str = ""


def _validate_conditions(raw: str, row_no: int) -> list[str]:
    tags = [t.strip() for t in raw.split(";") if t.strip()]
    for tag in tags:
        if tag in _ADDITIVE_TAGS:
            continue
        if "=" not in tag:
            raise ValueError(
                f"row {row_no}: condition tag {tag!r} is not a known additive "
                f"tag and is not in key=value form"
            )
        key = tag.split("=", 1)[0]
        if key not in _CONDITION_KEYS:
            raise ValueError(
                f"row {row_no}: unknown condition key {key!r} in tag {tag!r}; "
                f"allowed keys: {sorted(_CONDITION_KEYS)} or additive "
                f"tags {sorted(_ADDITIVE_TAGS)}"
            )
    return tags


def parse_manifest(source: TextIO) -> list[ManifestRow]:
    """Parse a manifest CSV; raise ValueError on schema violations.

    `source` is a file-like with the CSV contents.
    """
    reader = csv.DictReader(source)
    fields = reader.fieldnames or []
    missing = [c for c in _REQUIRED_COLUMNS if c not in fields]
    if missing:
        raise ValueError(f"manifest missing required column(s): {missing}")

    rows: list[ManifestRow] = []
    for i, raw in enumerate(reader, start=2):  # header is row 1
        ans = (raw.get("answers") or "").strip()
        if len(ans) != 75:
            raise ValueError(f"row {i}: answers must be 75 chars, got {len(ans)}")
        bad = [c for c in ans if c not in _ALLOWED_ANSWER_CHARS]
        if bad:
            raise ValueError(
                f"row {i}: illegal answer char(s) {sorted(set(bad))}; "
                f"allowed: A B C D E _ X"
            )
        should_accept_raw = (raw.get("should_accept") or "").strip()
        if should_accept_raw not in ("0", "1"):
            raise ValueError(
                f"row {i}: should_accept must be 0 or 1, got {should_accept_raw!r}"
            )
        conditions = _validate_conditions(raw.get("conditions") or "", i)
        rows.append(ManifestRow(
            filename=(raw.get("filename") or "").strip(),
            should_accept=(should_accept_raw == "1"),
            answers=ans,
            conditions=conditions,
            notes=(raw.get("notes") or "").strip(),
        ))
    return rows


from collections import Counter


@dataclass
class SheetReportEntry:
    filename: str
    outcome: str
    conditions: list[str]
    num_correct: int                    # questions matching expected
    num_questions_classified: int       # 75 if accepted, 0 if rejected
    faint_count: int                    # questions answered via faint recovery
    confidence_metrics: dict
    verdict_counts: dict[str, int] = field(default_factory=dict)
    artifact_dir: str | None = None     # set when failure artifacts were written


class Report:
    def __init__(self) -> None:
        self.entries: list[SheetReportEntry] = []

    def add(self, entry: SheetReportEntry) -> None:
        self.entries.append(entry)

    def outcome_counts(self) -> dict[str, int]:
        counts: dict[str, int] = {o: 0 for o in SHEET_OUTCOMES}
        for e in self.entries:
            counts[e.outcome] = counts.get(e.outcome, 0) + 1
        return counts

    def per_condition_outcome_counts(self) -> dict[str, dict[str, int]]:
        """For each condition tag, count outcomes among entries that carry it."""
        result: dict[str, dict[str, int]] = {}
        for e in self.entries:
            for tag in e.conditions:
                bucket = result.setdefault(tag, {o: 0 for o in SHEET_OUTCOMES})
                bucket[e.outcome] += 1
        return result

    def question_level_totals(self) -> dict[str, int]:
        accepted = [e for e in self.entries if e.num_questions_classified > 0]
        return {
            "accepted_sheets": len(accepted),
            "total_questions": sum(e.num_questions_classified for e in accepted),
            "total_correct": sum(e.num_correct for e in accepted),
            "total_faint": sum(e.faint_count for e in accepted),
        }

    def verdict_totals(self) -> dict[str, int]:
        """Sum each per-question verdict across accepted sheets, zero-initialised."""
        totals: dict[str, int] = {v: 0 for v in QUESTION_VERDICTS}
        for e in self.entries:
            if e.num_questions_classified == 0:
                continue
            for v, n in e.verdict_counts.items():
                totals[v] = totals.get(v, 0) + n
        return totals
