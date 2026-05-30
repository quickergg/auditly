# OMR Validation & Benchmarking Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a stratified benchmark harness that runs the OMR pipeline against a labelled dataset, emits a per-condition Markdown report with measurable exit criteria, and saves per-failure diagnostic artifacts — producing the evidence to decide CV-vs-ML.

**Architecture:** A single module `omr-service/benchmark.py` owns pure scoring (sheet-outcome + per-question verdict classification), CSV manifest parsing, an aggregator that stratifies metrics by condition tags, a Markdown report generator with the spec's 7 sections and exit-criteria assessment, a per-failure artifact writer, and a `run_benchmark` orchestrator that calls the existing OMR pipeline stages directly so it has the intermediates (warp, grid, matrix) needed for artifacts. No service-side changes.

**Tech Stack:** Python 3.12, pytest, `csv` stdlib, the existing OMR modules (`fiducial`, `normalize`, `grid`, `bubbles`, `confidence`, `answers`, `processor._draw_bubble_overlay`).

**Reference spec:** `docs/superpowers/specs/2026-05-29-omr-validation-benchmark-design.md`.

**Working directory for all commands:** `K:\Capstone-Project\auditly-project\omr-service` unless stated otherwise.

---

## File Structure

- **Create `omr-service/benchmark.py`** — single CLI module. Pure: `classify_sheet_outcome`, `score_question`. Data: `ManifestRow`, `SheetReportEntry`, `Report`. I/O: `parse_manifest`, `write_failure_artifacts`, `run_benchmark`, CLI `__main__`. Reuses `processor._draw_bubble_overlay`.
- **Create `omr-service/tests/test_benchmark.py`** — unit tests for the pure scoring + manifest parsing, plus end-to-end smoke test against a synthetic manifest.
- **Create `omr-service/benchmark_dataset/README.md`** — committed guide: taxonomy, how to capture sheets, how to add rows to the manifest.
- **Create `omr-service/benchmark_dataset/manifest.csv`** — committed header + 0 starter rows (user fills as the dataset grows).
- **Modify `omr-service/.gitignore`** (create if absent) — ignore the dataset JPEGs and the per-run results folder.

---

## Task 1: Sheet-outcome classifier (`classify_sheet_outcome`)

Pure 3-bool → string function. The 5-bucket classifier per spec.

**Files:**
- Create: `omr-service/benchmark.py`
- Create: `omr-service/tests/test_benchmark.py`

- [ ] **Step 1: Write the failing tests**

Create `omr-service/tests/test_benchmark.py`:

```python
import pytest
from benchmark import classify_sheet_outcome


class TestClassifySheetOutcome:
    def test_should_accept_accepted_all_correct(self):
        assert classify_sheet_outcome(True, True, True) == "correctly_accepted"

    def test_should_accept_accepted_wrong(self):
        assert classify_sheet_outcome(True, True, False) == "accepted_wrong"

    def test_should_accept_rejected(self):
        assert classify_sheet_outcome(True, False, True) == "false_reject"
        assert classify_sheet_outcome(True, False, False) == "false_reject"

    def test_should_not_accept_accepted(self):
        # should_accept=0 + accepted -> false_accept regardless of answer correctness
        assert classify_sheet_outcome(False, True, True) == "false_accept"
        assert classify_sheet_outcome(False, True, False) == "false_accept"

    def test_should_not_accept_rejected(self):
        assert classify_sheet_outcome(False, False, True) == "correctly_rejected"
        assert classify_sheet_outcome(False, False, False) == "correctly_rejected"
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `python -m pytest tests/test_benchmark.py -q`
Expected: FAIL with `ImportError: cannot import name 'classify_sheet_outcome' from 'benchmark'` (module doesn't exist yet).

- [ ] **Step 3: Create `benchmark.py` with `classify_sheet_outcome`**

Create `omr-service/benchmark.py`:

```python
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
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `python -m pytest tests/test_benchmark.py -q`
Expected: PASS (6 passed).

- [ ] **Step 5: Commit**

```bash
git add omr-service/benchmark.py omr-service/tests/test_benchmark.py
git commit -m "feat(omr): sheet-outcome classifier for the benchmark"
```

---

## Task 2: Per-question verdict (`score_question`)

Pure (predicted, expected) → verdict. Six verdicts per spec.

**Files:**
- Modify: `omr-service/benchmark.py`
- Modify: `omr-service/tests/test_benchmark.py`

- [ ] **Step 1: Write failing tests**

Append to `omr-service/tests/test_benchmark.py`:

```python
from benchmark import score_question


class TestScoreQuestion:
    def test_correct_choice(self):
        assert score_question("A", "A", faint=False) == "correct"

    def test_correct_blank(self):
        # Both blank -> correct (predicted None matches expected '_').
        assert score_question(None, "_", faint=False) == "correct"

    def test_wrong_choice(self):
        assert score_question("B", "A", faint=False) == "wrong_choice"

    def test_missed_mark(self):
        # Expected a choice, predicted blank.
        assert score_question(None, "C", faint=False) == "missed_mark"

    def test_spurious_mark(self):
        # Expected blank, predicted a choice.
        assert score_question("D", "_", faint=False) == "spurious_mark"

    def test_double_correct(self):
        # Expected double-mark, predicted None with the double flagged via the BubbleIssue.
        # `score_question` receives predicted=None and a `double_flagged=True` signal.
        assert score_question(None, "X", faint=False, double_flagged=True) == "double_correct"

    def test_double_missed_silent_pick(self):
        # Expected double, predicted a single answer (the dangerous case).
        assert score_question("A", "X", faint=False) == "double_missed"

    def test_double_missed_silent_blank(self):
        # Expected double, predicted blank and no double flag -> double_missed.
        assert score_question(None, "X", faint=False) == "double_missed"

    def test_faint_flag_does_not_change_verdict(self):
        # faint is informational; the verdict only depends on choice match.
        assert score_question("A", "A", faint=True) == "correct"
        assert score_question("B", "A", faint=True) == "wrong_choice"
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `python -m pytest tests/test_benchmark.py::TestScoreQuestion -q`
Expected: FAIL — `ImportError: cannot import name 'score_question' from 'benchmark'`.

- [ ] **Step 3: Implement `score_question`**

Append to `omr-service/benchmark.py`:

```python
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
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `python -m pytest tests/test_benchmark.py::TestScoreQuestion -q`
Expected: PASS (9 passed).

- [ ] **Step 5: Commit**

```bash
git add omr-service/benchmark.py omr-service/tests/test_benchmark.py
git commit -m "feat(omr): per-question verdict scoring"
```

---

## Task 3: `ManifestRow` + `parse_manifest`

CSV parsing with schema validation per spec.

**Files:**
- Modify: `omr-service/benchmark.py`
- Modify: `omr-service/tests/test_benchmark.py`

- [ ] **Step 1: Write failing tests**

Append to `omr-service/tests/test_benchmark.py`:

```python
import io
import textwrap
from benchmark import parse_manifest, ManifestRow


def _csv(text):
    return io.StringIO(textwrap.dedent(text).lstrip())


class TestParseManifest:
    def test_parses_valid_row(self):
        rows = parse_manifest(_csv("""
            filename,should_accept,answers,conditions,notes
            flat_01.jpg,1,""" + "A" * 75 + """,lighting=even;angle=topdown;content=single=A,clean
        """))
        assert len(rows) == 1
        r = rows[0]
        assert r.filename == "flat_01.jpg"
        assert r.should_accept is True
        assert r.answers == "A" * 75
        assert r.conditions == ["lighting=even", "angle=topdown", "content=single=A"]
        assert r.notes == "clean"

    def test_rejects_wrong_answer_length(self):
        with pytest.raises(ValueError, match="75"):
            parse_manifest(_csv("""
                filename,should_accept,answers,conditions,notes
                short.jpg,1,ABC,lighting=even,
            """))

    def test_rejects_illegal_answer_char(self):
        bad = "A" * 74 + "Z"
        with pytest.raises(ValueError, match="answer"):
            parse_manifest(_csv("""
                filename,should_accept,answers,conditions,notes
                bad.jpg,1,""" + bad + """,lighting=even,
            """))

    def test_accepts_blank_and_double_markers(self):
        ans = ("A" * 30) + ("_" * 30) + ("X" * 15)
        rows = parse_manifest(_csv("""
            filename,should_accept,answers,conditions,notes
            mixed.jpg,1,""" + ans + """,content=mixed;hasBlanks;hasDoubles,
        """))
        assert rows[0].answers == ans

    def test_rejects_unknown_condition_key(self):
        with pytest.raises(ValueError, match="condition"):
            parse_manifest(_csv("""
                filename,should_accept,answers,conditions,notes
                bad.jpg,1,""" + "A" * 75 + """,nonsense=value,
            """))

    def test_accepts_additive_tags(self):
        rows = parse_manifest(_csv("""
            filename,should_accept,answers,conditions,notes
            f.jpg,1,""" + "A" * 75 + """,hasBlanks;hasDoubles,
        """))
        assert "hasBlanks" in rows[0].conditions
        assert "hasDoubles" in rows[0].conditions

    def test_should_accept_zero_parses_as_false(self):
        rows = parse_manifest(_csv("""
            filename,should_accept,answers,conditions,notes
            bad.jpg,0,""" + "_" * 75 + """,lighting=uneven,
        """))
        assert rows[0].should_accept is False

    def test_missing_required_column_rejected(self):
        with pytest.raises(ValueError, match="column"):
            parse_manifest(_csv("""
                filename,answers,conditions,notes
                x.jpg,""" + "A" * 75 + """,lighting=even,
            """))
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `python -m pytest tests/test_benchmark.py::TestParseManifest -q`
Expected: FAIL — `ImportError: cannot import name 'parse_manifest' from 'benchmark'`.

- [ ] **Step 3: Implement `ManifestRow` and `parse_manifest`**

Append to `omr-service/benchmark.py`:

```python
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
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `python -m pytest tests/test_benchmark.py::TestParseManifest -q`
Expected: PASS (8 passed).

- [ ] **Step 5: Commit**

```bash
git add omr-service/benchmark.py omr-service/tests/test_benchmark.py
git commit -m "feat(omr): manifest parsing with taxonomy validation"
```

---

## Task 4: Report data structures + aggregator

The `Report` accumulates per-sheet entries and computes stratified counts.

**Files:**
- Modify: `omr-service/benchmark.py`
- Modify: `omr-service/tests/test_benchmark.py`

- [ ] **Step 1: Write failing tests**

Append to `omr-service/tests/test_benchmark.py`:

```python
from benchmark import Report, SheetReportEntry


def _entry(filename, outcome, conditions, num_correct=75, faint_count=0,
           confidence_metrics=None, num_questions_classified=75,
           verdict_counts=None):
    return SheetReportEntry(
        filename=filename,
        outcome=outcome,
        conditions=list(conditions),
        num_correct=num_correct,
        num_questions_classified=num_questions_classified,
        faint_count=faint_count,
        confidence_metrics=confidence_metrics or {},
        verdict_counts=verdict_counts or {},
    )


class TestReportAggregation:
    def test_outcome_counts(self):
        r = Report()
        r.add(_entry("a.jpg", "correctly_accepted", ["lighting=even"]))
        r.add(_entry("b.jpg", "accepted_wrong", ["lighting=even"], num_correct=70))
        r.add(_entry("c.jpg", "false_reject", ["lighting=shadowed"]))
        assert r.outcome_counts()["correctly_accepted"] == 1
        assert r.outcome_counts()["accepted_wrong"] == 1
        assert r.outcome_counts()["false_reject"] == 1
        assert r.outcome_counts()["correctly_rejected"] == 0
        assert r.outcome_counts()["false_accept"] == 0

    def test_per_condition_counts(self):
        r = Report()
        r.add(_entry("a.jpg", "correctly_accepted", ["lighting=even"]))
        r.add(_entry("b.jpg", "correctly_accepted", ["lighting=even"]))
        r.add(_entry("c.jpg", "accepted_wrong", ["lighting=shadowed"], num_correct=70))
        per_cond = r.per_condition_outcome_counts()
        assert per_cond["lighting=even"]["correctly_accepted"] == 2
        assert per_cond["lighting=shadowed"]["accepted_wrong"] == 1

    def test_question_level_totals_only_count_accepted(self):
        r = Report()
        r.add(_entry("a.jpg", "correctly_accepted", [], num_correct=75))
        r.add(_entry("b.jpg", "accepted_wrong", [], num_correct=70))
        # Rejected sheets do NOT contribute to question-level totals.
        r.add(_entry("c.jpg", "false_reject", [], num_correct=0,
                     num_questions_classified=0))
        total = r.question_level_totals()
        assert total["accepted_sheets"] == 2
        assert total["total_questions"] == 150
        assert total["total_correct"] == 145

    def test_verdict_counts_aggregate_across_accepted_sheets(self):
        r = Report()
        r.add(_entry("a.jpg", "correctly_accepted", [],
                     verdict_counts={"correct": 75}))
        r.add(_entry("b.jpg", "accepted_wrong", [], num_correct=72,
                     verdict_counts={"correct": 72, "wrong_choice": 2,
                                     "double_missed": 1}))
        # Rejected sheets contribute 0 to verdict aggregation.
        r.add(_entry("c.jpg", "false_reject", [], num_correct=0,
                     num_questions_classified=0))
        v = r.verdict_totals()
        assert v["correct"] == 147
        assert v["wrong_choice"] == 2
        assert v["double_missed"] == 1
        assert v["missed_mark"] == 0   # zero-init for verdicts never seen
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `python -m pytest tests/test_benchmark.py::TestReportAggregation -q`
Expected: FAIL — `ImportError: cannot import name 'Report' from 'benchmark'`.

- [ ] **Step 3: Implement `SheetReportEntry` and `Report`**

Append to `omr-service/benchmark.py`:

```python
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
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `python -m pytest tests/test_benchmark.py::TestReportAggregation -q`
Expected: PASS (3 passed).

- [ ] **Step 5: Commit**

```bash
git add omr-service/benchmark.py omr-service/tests/test_benchmark.py
git commit -m "feat(omr): report aggregator with per-condition stratification"
```

---

## Task 5: Exit-criteria check + Markdown report

`Report.exit_criteria()` returns the pass/fail table from the spec; `Report.to_markdown()` emits the 7-section report.

**Files:**
- Modify: `omr-service/benchmark.py`
- Modify: `omr-service/tests/test_benchmark.py`

- [ ] **Step 1: Write failing tests**

Append to `omr-service/tests/test_benchmark.py`:

```python
class TestExitCriteriaAndMarkdown:
    def test_perfect_run_passes_all_criteria(self):
        r = Report()
        for i in range(10):
            r.add(_entry(f"a{i}.jpg", "correctly_accepted", ["lighting=even"]))
        r.add(_entry("bad.jpg", "correctly_rejected", ["curve=crumpled"],
                     num_correct=0, num_questions_classified=0))
        result = r.exit_criteria()
        assert all(c["passed"] for c in result), result

    def test_silent_wrong_fails_criterion(self):
        r = Report()
        r.add(_entry("a.jpg", "correctly_accepted", []))
        r.add(_entry("b.jpg", "accepted_wrong", [], num_correct=70))
        result = {c["name"]: c for c in r.exit_criteria()}
        assert not result["accepted_wrong_count"]["passed"]

    def test_double_missed_fails_criterion(self):
        r = Report()
        r.add(_entry("a.jpg", "correctly_accepted", [],
                     verdict_counts={"correct": 74, "double_missed": 1}))
        result = {c["name"]: c for c in r.exit_criteria()}
        assert not result["double_missed_count"]["passed"]

    def test_markdown_contains_required_sections(self):
        r = Report()
        r.add(_entry("a.jpg", "correctly_accepted", ["lighting=even"]))
        md = r.to_markdown()
        for heading in (
            "## Overview",
            "## Sheet-level outcomes",
            "## Per-condition stratified tables",
            "## Question-level breakdown",
            "## Confidence-metric distribution",
            "## Exit-criteria assessment",
            "## Failure index",
            "## CV-vs-ML recommendation",
        ):
            assert heading in md, f"missing section: {heading}"
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `python -m pytest tests/test_benchmark.py::TestExitCriteriaAndMarkdown -q`
Expected: FAIL — `AttributeError: 'Report' object has no attribute 'exit_criteria'`.

- [ ] **Step 3: Implement exit criteria + Markdown emission**

Append to `omr-service/benchmark.py`:

```python
from datetime import datetime


def _pct(num: int, den: int) -> float:
    return (num / den * 100.0) if den else 0.0


class Report(Report):  # extend the class defined above
    def exit_criteria(self) -> list[dict]:
        oc = self.outcome_counts()
        q = self.question_level_totals()

        accepted_total = oc["correctly_accepted"] + oc["accepted_wrong"]
        intended_good = oc["correctly_accepted"] + oc["accepted_wrong"] + oc["false_reject"]
        intended_bad = oc["correctly_rejected"] + oc["false_accept"]

        accuracy_pct = _pct(q["total_correct"], q["total_questions"])
        accept_rate_good = _pct(accepted_total, intended_good)
        false_reject_rate = _pct(oc["false_reject"], intended_good)
        false_accept_rate = _pct(oc["false_accept"], intended_bad)

        verdicts = self.verdict_totals()

        return [
            {
                "name": "question_accuracy",
                "threshold": ">= 95% on accepted sheets",
                "value": f"{accuracy_pct:.1f}%",
                "passed": accuracy_pct >= 95.0,
            },
            {
                "name": "accepted_wrong_count",
                "threshold": "= 0 silent-wrong grades",
                "value": str(oc["accepted_wrong"]),
                "passed": oc["accepted_wrong"] == 0,
            },
            {
                "name": "false_accept_rate",
                "threshold": "= 0% of intended-bad scans accepted",
                "value": f"{false_accept_rate:.1f}%",
                "passed": oc["false_accept"] == 0,
            },
            {
                "name": "double_missed_count",
                "threshold": "= 0 silently-resolved doubles",
                "value": str(verdicts["double_missed"]),
                "passed": verdicts["double_missed"] == 0,
            },
            {
                "name": "accept_rate_on_good",
                "threshold": ">= 90% of intended-good scans accepted",
                "value": f"{accept_rate_good:.1f}%",
                "passed": accept_rate_good >= 90.0,
            },
            {
                "name": "false_reject_rate",
                "threshold": "<= 10% of intended-good scans rejected",
                "value": f"{false_reject_rate:.1f}%",
                "passed": false_reject_rate <= 10.0,
            },
        ]

    def _cv_vs_ml_verdict(self, criteria: list[dict]) -> str:
        passed = [c for c in criteria if c["passed"]]
        failed = [c for c in criteria if not c["passed"]]
        if not failed:
            return ("**All criteria met.** No evidence ML is needed; "
                    "recommend ship the CV pipeline as-is.")
        if len(failed) <= 2:
            return ("**Some criteria failed: "
                    + ", ".join(c["name"] for c in failed) + ".** "
                    "CV is sufficient under most conditions but struggles "
                    "in specific cases. Targeted CV improvements are the "
                    "next step; ML would only help if applied specifically "
                    "to the failing conditions, with uncertain payoff.")
        return ("**Broad failures across criteria.** "
                "The CV approach has structural limits at the dataset's "
                "real-world variation. An ML-evaluation slice (per-bubble "
                "CNN classifier on the bubble crops, trained on this "
                "labelled dataset) is warranted as the next step.")

    def to_markdown(self) -> str:
        oc = self.outcome_counts()
        per_cond = self.per_condition_outcome_counts()
        q = self.question_level_totals()
        criteria = self.exit_criteria()
        total_sheets = len(self.entries)

        lines: list[str] = []
        lines.append(f"# OMR Benchmark Report")
        lines.append("")
        lines.append("## Overview")
        lines.append("")
        lines.append(f"- Run at: {datetime.now().isoformat(timespec='seconds')}")
        lines.append(f"- Total sheets: {total_sheets}")
        lines.append("")

        lines.append("## Sheet-level outcomes")
        lines.append("")
        lines.append("| Outcome | Count | Rate |")
        lines.append("|---|---:|---:|")
        for o in SHEET_OUTCOMES:
            rate = _pct(oc[o], total_sheets)
            lines.append(f"| {o} | {oc[o]} | {rate:.1f}% |")
        lines.append("")

        lines.append("## Per-condition stratified tables")
        lines.append("")
        if not per_cond:
            lines.append("_(no condition tags recorded)_")
        else:
            lines.append("| Condition | " + " | ".join(SHEET_OUTCOMES) + " |")
            lines.append("|---|" + "---:|" * len(SHEET_OUTCOMES))
            for tag in sorted(per_cond):
                row = per_cond[tag]
                lines.append("| " + tag + " | "
                             + " | ".join(str(row[o]) for o in SHEET_OUTCOMES) + " |")
        lines.append("")

        lines.append("## Question-level breakdown")
        lines.append("")
        accuracy_pct = _pct(q["total_correct"], q["total_questions"])
        lines.append(f"- Accepted sheets contributing: {q['accepted_sheets']}")
        lines.append(f"- Total questions: {q['total_questions']}")
        lines.append(f"- Correct: {q['total_correct']} ({accuracy_pct:.1f}%)")
        lines.append(f"- Of which faint-recovered: {q['total_faint']}")
        lines.append("")
        verdicts = self.verdict_totals()
        lines.append("| Verdict | Count | Rate |")
        lines.append("|---|---:|---:|")
        for v in QUESTION_VERDICTS:
            count = verdicts[v]
            rate = _pct(count, q["total_questions"])
            lines.append(f"| {v} | {count} | {rate:.1f}% |")
        lines.append("")

        lines.append("## Confidence-metric distribution")
        lines.append("")
        keys: set[str] = set()
        for e in self.entries:
            keys.update(e.confidence_metrics.keys())
        if not keys:
            lines.append("_(no confidence metrics recorded)_")
        else:
            lines.append("| Metric | Min | Mean | Max |")
            lines.append("|---|---:|---:|---:|")
            for k in sorted(keys):
                vals = [float(e.confidence_metrics[k])
                        for e in self.entries
                        if k in e.confidence_metrics
                        and isinstance(e.confidence_metrics[k], (int, float))]
                if not vals:
                    continue
                lines.append(f"| {k} | {min(vals):.3f} "
                             f"| {sum(vals)/len(vals):.3f} | {max(vals):.3f} |")
        lines.append("")

        lines.append("## Exit-criteria assessment")
        lines.append("")
        lines.append("| Criterion | Threshold | Value | Passed |")
        lines.append("|---|---|---:|:---:|")
        for c in criteria:
            mark = "PASS" if c["passed"] else "FAIL"
            lines.append(f"| {c['name']} | {c['threshold']} | {c['value']} | {mark} |")
        lines.append("")

        lines.append("## Failure index")
        lines.append("")
        failed = [e for e in self.entries
                  if e.outcome not in ("correctly_accepted", "correctly_rejected")]
        if not failed:
            lines.append("_(no failures)_")
        else:
            for e in failed:
                link = f"[{e.filename}]({e.artifact_dir})" if e.artifact_dir else e.filename
                lines.append(f"- {link} — {e.outcome}")
        lines.append("")

        lines.append("## CV-vs-ML recommendation")
        lines.append("")
        lines.append(self._cv_vs_ml_verdict(criteria))
        lines.append("")
        lines.append("_Write your final 1-paragraph human recommendation below._")
        lines.append("")
        return "\n".join(lines)
```

> NOTE: the `class Report(Report):` pattern in the new code is just a Python
> way to extend the class previously defined in the same module. The
> implementer can instead append these methods directly inside the original
> class body — both yield identical behaviour. Pick whichever is cleaner.

- [ ] **Step 4: Run tests to verify they pass**

Run: `python -m pytest tests/test_benchmark.py::TestExitCriteriaAndMarkdown -q`
Expected: PASS (3 passed).

- [ ] **Step 5: Commit**

```bash
git add omr-service/benchmark.py omr-service/tests/test_benchmark.py
git commit -m "feat(omr): exit-criteria check + Markdown report"
```

---

## Task 6: Per-failure artifact writer

`write_failure_artifacts(out_dir, filename, warped, matrix, grid, predicted, expected, conf_metrics, accepted)` saves overlay + JSON + comparison.

**Files:**
- Modify: `omr-service/benchmark.py`
- Modify: `omr-service/tests/test_benchmark.py`

- [ ] **Step 1: Write failing test**

Append to `omr-service/tests/test_benchmark.py`:

```python
import json
import os
import numpy as np
from benchmark import write_failure_artifacts


def test_writes_overlay_json_and_comparison(tmp_path):
    # Tiny synthetic inputs: 100x100 warped, dummy matrix + grid, mismatched answers.
    warped = np.full((100, 100, 3), 255, np.uint8)
    matrix = np.zeros((75, 5), dtype=np.float32)
    grid = np.zeros((75, 5, 2), dtype=np.float32)
    # Place grid points inside the image so the overlay draw doesn't crash.
    for q in range(75):
        for c in range(5):
            grid[q, c] = (50, 50)
    predicted = {str(q): None for q in range(1, 76)}
    predicted["1"] = "B"
    expected = ("A" * 75)

    out = write_failure_artifacts(
        out_dir=str(tmp_path),
        filename="x.jpg",
        warped=warped, matrix=matrix, grid=grid,
        predicted_answers=predicted, expected_answers=expected,
        confidence_metrics={"pitch_diff": 0.0, "spacing_diff": 0.0},
        accepted=True,
    )

    assert os.path.isdir(out)
    assert os.path.isfile(os.path.join(out, "diag_overlay.jpg"))
    with open(os.path.join(out, "confidence.json")) as f:
        cj = json.load(f)
    assert cj["accepted"] is True
    assert cj["metrics"]["pitch_diff"] == 0.0
    with open(os.path.join(out, "comparison.txt")) as f:
        body = f.read()
    assert "Q01" in body and "B" in body and "MISMATCH" in body
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python -m pytest tests/test_benchmark.py::test_writes_overlay_json_and_comparison -q`
Expected: FAIL — `ImportError: cannot import name 'write_failure_artifacts' from 'benchmark'`.

- [ ] **Step 3: Implement `write_failure_artifacts`**

Append to `omr-service/benchmark.py`:

```python
import json as _json
import os as _os

import cv2 as _cv2
import numpy as _np

from processor import _draw_bubble_overlay


def write_failure_artifacts(
    out_dir: str,
    filename: str,
    warped: _np.ndarray,
    matrix: _np.ndarray,
    grid: _np.ndarray,
    predicted_answers: dict[str, str | None],
    expected_answers: str,
    confidence_metrics: dict,
    accepted: bool,
) -> str:
    """Write diag_overlay.jpg, confidence.json, comparison.txt to a per-sheet folder.

    Returns the path of the folder. Reuses processor._draw_bubble_overlay.
    """
    stem = _os.path.splitext(_os.path.basename(filename))[0]
    folder = _os.path.join(out_dir, stem)
    _os.makedirs(folder, exist_ok=True)

    overlay = _draw_bubble_overlay(warped, matrix, grid)
    _cv2.imwrite(_os.path.join(folder, "diag_overlay.jpg"), overlay)

    with open(_os.path.join(folder, "confidence.json"), "w") as f:
        _json.dump({"accepted": accepted, "metrics": confidence_metrics}, f, indent=2)

    lines = [f"sheet: {filename}", f"accepted: {accepted}", ""]
    for q_idx in range(75):
        exp = expected_answers[q_idx]
        pred = predicted_answers.get(str(q_idx + 1))
        pred_disp = pred if pred is not None else "_"
        marker = "" if pred_disp == exp else "  <-- MISMATCH"
        lines.append(f"Q{q_idx+1:02d}: expected={exp}  predicted={pred_disp}{marker}")
    with open(_os.path.join(folder, "comparison.txt"), "w") as f:
        f.write("\n".join(lines))

    return folder
```

- [ ] **Step 4: Run test to verify it passes**

Run: `python -m pytest tests/test_benchmark.py::test_writes_overlay_json_and_comparison -q`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add omr-service/benchmark.py omr-service/tests/test_benchmark.py
git commit -m "feat(omr): per-failure diagnostic artifact writer"
```

---

## Task 7: `run_benchmark` orchestrator

Runs the pipeline per manifest row and accumulates the report.

**Files:**
- Modify: `omr-service/benchmark.py`
- Modify: `omr-service/tests/test_benchmark.py`

- [ ] **Step 1: Write failing smoke test**

Append to `omr-service/tests/test_benchmark.py`:

```python
from benchmark import run_benchmark, ManifestRow as MR


def test_run_benchmark_accepts_synthetic_all_A(tmp_path):
    """End-to-end: a synthetic all-A sheet must classify as correctly_accepted."""
    import cv2
    from test_helpers import make_synthetic_sheet_bytes
    dataset_dir = tmp_path / "dataset"
    out_dir = tmp_path / "out"
    dataset_dir.mkdir()

    # Build a synthetic sheet with all-A and write it.
    img_bytes = make_synthetic_sheet_bytes(filled={q: 0 for q in range(75)})
    (dataset_dir / "synth_all_A.jpg").write_bytes(img_bytes)

    rows = [MR(
        filename="synth_all_A.jpg",
        should_accept=True,
        answers="A" * 75,
        conditions=["lighting=even", "content=single=A"],
        notes="",
    )]
    report = run_benchmark(rows, str(dataset_dir), str(out_dir))
    counts = report.outcome_counts()
    assert counts["correctly_accepted"] == 1, report.outcome_counts()
    # No artifact folder for the happy path.
    assert not (out_dir / "synth_all_A").exists()


def test_run_benchmark_writes_artifacts_on_mismatch(tmp_path):
    """An all-A sheet labelled all-B should be 'accepted_wrong' with artifacts."""
    from test_helpers import make_synthetic_sheet_bytes
    dataset_dir = tmp_path / "dataset"
    out_dir = tmp_path / "out"
    dataset_dir.mkdir()
    img_bytes = make_synthetic_sheet_bytes(filled={q: 0 for q in range(75)})
    (dataset_dir / "mislabeled.jpg").write_bytes(img_bytes)
    rows = [MR(
        filename="mislabeled.jpg",
        should_accept=True,
        answers="B" * 75,
        conditions=[], notes="",
    )]
    report = run_benchmark(rows, str(dataset_dir), str(out_dir))
    assert report.outcome_counts()["accepted_wrong"] == 1
    assert (out_dir / "mislabeled" / "diag_overlay.jpg").exists()
    assert (out_dir / "mislabeled" / "comparison.txt").exists()
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `python -m pytest tests/test_benchmark.py::test_run_benchmark_accepts_synthetic_all_A tests/test_benchmark.py::test_run_benchmark_writes_artifacts_on_mismatch -q`
Expected: FAIL — `ImportError: cannot import name 'run_benchmark' from 'benchmark'`.

- [ ] **Step 3: Implement `run_benchmark`**

Append to `omr-service/benchmark.py`:

```python
from fiducial import detect_fiducials, warp_to_canonical
from normalize import flat_field
from grid import detect_row_anchors, detect_column_centers, build_bubble_grid
from bubbles import sample_all_bubbles
from confidence import assess_confidence
from answers import extract_answers


def _run_one_sheet(image_bytes: bytes):
    """Run the OMR pipeline on a single image. Returns a dict with the
    SheetResult-like fields plus the intermediates needed for artifacts.
    Mirrors processor.process_image but exposes warp/grid/matrix."""
    arr = _np.frombuffer(image_bytes, dtype=_np.uint8)
    img = _cv2.imdecode(arr, _cv2.IMREAD_COLOR)
    if img is None:
        return {"accepted": False, "reason": "decode_failed", "answers": {},
                "issues": [], "metrics": {}}

    corners = detect_fiducials(img)
    if corners is None:
        return {"accepted": False, "reason": "no_fiducials", "answers": {},
                "issues": [], "metrics": {}}

    warped = warp_to_canonical(img, corners)
    flat = flat_field(warped)
    gray = _cv2.cvtColor(warped, _cv2.COLOR_BGR2GRAY)

    det = detect_row_anchors(flat)
    if det.anchors is None:
        return {"accepted": False, "reason": f"grid: {det.reason}", "answers": {},
                "issues": [], "metrics": {}, "warped": warped}

    column_centers = detect_column_centers(flat, det.anchors)
    matrix = None
    grid = None
    if column_centers is not None:
        grid = build_bubble_grid(det.anchors, column_centers)
        matrix = sample_all_bubbles(gray, grid)

    conf = assess_confidence(gray, det.left_fit, det.right_fit, column_centers, matrix)
    if not conf.ok:
        return {"accepted": False, "reason": "confidence_gate",
                "answers": {}, "issues": [], "metrics": conf.metrics,
                "warped": warped, "matrix": matrix, "grid": grid}

    answers, issues = extract_answers(matrix)
    return {"accepted": True, "reason": "ok", "answers": answers,
            "issues": issues, "metrics": conf.metrics,
            "warped": warped, "matrix": matrix, "grid": grid}


def _score_sheet(predicted: dict[str, str | None],
                 expected: str,
                 issues) -> tuple[bool, int, int, dict[str, int]]:
    """Return (all_correct, num_correct, faint_count, verdict_counts)."""
    double_qs = {iss.question for iss in issues if iss.issue_type == "double"}
    faint_qs = {iss.question for iss in issues if iss.issue_type == "faint"}
    counts: dict[str, int] = {v: 0 for v in QUESTION_VERDICTS}
    num_correct = 0
    for i in range(75):
        verdict = score_question(
            predicted.get(str(i + 1)),
            expected[i],
            faint=(i + 1) in faint_qs,
            double_flagged=(i + 1) in double_qs,
        )
        counts[verdict] += 1
        if verdict in ("correct", "double_correct"):
            num_correct += 1
    return num_correct == 75, num_correct, len(faint_qs), counts


def run_benchmark(rows: list[ManifestRow], dataset_dir: str, out_dir: str) -> Report:
    _os.makedirs(out_dir, exist_ok=True)
    report = Report()
    for row in rows:
        path = _os.path.join(dataset_dir, row.filename)
        with open(path, "rb") as f:
            data = f.read()
        result = _run_one_sheet(data)
        accepted = result["accepted"]

        if accepted:
            all_correct, num_correct, faint_count, verdict_counts = _score_sheet(
                result["answers"], row.answers, result["issues"]
            )
            num_q = 75
        else:
            all_correct, num_correct, faint_count, verdict_counts = (False, 0, 0, {})
            num_q = 0

        outcome = classify_sheet_outcome(row.should_accept, accepted, all_correct)

        entry = SheetReportEntry(
            filename=row.filename,
            outcome=outcome,
            conditions=row.conditions,
            num_correct=num_correct,
            num_questions_classified=num_q,
            faint_count=faint_count,
            confidence_metrics=result.get("metrics", {}),
            verdict_counts=verdict_counts,
        )

        # Write artifacts for any non-correct outcome AND when we have
        # warped/matrix/grid available (artifacts need the intermediates).
        if outcome not in ("correctly_accepted", "correctly_rejected") \
                and result.get("warped") is not None \
                and result.get("matrix") is not None \
                and result.get("grid") is not None:
            entry.artifact_dir = write_failure_artifacts(
                out_dir=out_dir,
                filename=row.filename,
                warped=result["warped"],
                matrix=result["matrix"],
                grid=result["grid"],
                predicted_answers=result["answers"],
                expected_answers=row.answers,
                confidence_metrics=result.get("metrics", {}),
                accepted=accepted,
            )

        report.add(entry)
    return report
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `python -m pytest tests/test_benchmark.py::test_run_benchmark_accepts_synthetic_all_A tests/test_benchmark.py::test_run_benchmark_writes_artifacts_on_mismatch -q`
Expected: PASS (2 passed).

- [ ] **Step 5: Commit**

```bash
git add omr-service/benchmark.py omr-service/tests/test_benchmark.py
git commit -m "feat(omr): run_benchmark orchestrator with artifact dumping"
```

---

## Task 8: CLI entry point + smoke test

`benchmark.py` runnable as `python benchmark.py`; emits `report.md` to `out_dir`.

**Files:**
- Modify: `omr-service/benchmark.py`
- Modify: `omr-service/tests/test_benchmark.py`

- [ ] **Step 1: Write failing test**

Append to `omr-service/tests/test_benchmark.py`:

```python
import subprocess
import sys


def test_cli_writes_report_md(tmp_path):
    """Running `python benchmark.py --manifest ... --out ...` writes report.md."""
    from test_helpers import make_synthetic_sheet_bytes
    dataset = tmp_path / "ds"
    out = tmp_path / "out"
    dataset.mkdir()
    (dataset / "synth.jpg").write_bytes(
        make_synthetic_sheet_bytes(filled={q: 0 for q in range(75)})
    )
    manifest = tmp_path / "manifest.csv"
    manifest.write_text(
        "filename,should_accept,answers,conditions,notes\n"
        f"synth.jpg,1,{'A'*75},lighting=even;content=single=A,\n"
    )

    # Run the CLI from the omr-service directory so its imports resolve.
    cwd = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # .../omr-service
    proc = subprocess.run(
        [sys.executable, "benchmark.py",
         "--manifest", str(manifest),
         "--dataset", str(dataset),
         "--out", str(out)],
        cwd=cwd, capture_output=True, text=True,
    )
    assert proc.returncode == 0, proc.stderr
    report_md = out / "report.md"
    assert report_md.exists()
    body = report_md.read_text()
    assert "# OMR Benchmark Report" in body
    assert "## Sheet-level outcomes" in body
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python -m pytest tests/test_benchmark.py::test_cli_writes_report_md -q`
Expected: FAIL — `benchmark.py` has no `__main__` block / CLI.

- [ ] **Step 3: Add the CLI entry point**

Append to `omr-service/benchmark.py`:

```python
def main(argv: list[str] | None = None) -> int:
    import argparse
    parser = argparse.ArgumentParser(description="OMR benchmark harness")
    parser.add_argument("--manifest", required=True,
                        help="path to manifest CSV")
    parser.add_argument("--dataset",
                        default=_os.path.join(_os.path.dirname(__file__),
                                              "benchmark_dataset"),
                        help="directory containing the scan files")
    parser.add_argument("--out",
                        default=_os.path.join(_os.path.dirname(__file__),
                                              "benchmark_results"),
                        help="output directory for report + artifacts")
    args = parser.parse_args(argv)

    with open(args.manifest) as f:
        rows = parse_manifest(f)
    print(f"Running benchmark on {len(rows)} sheet(s)...")
    report = run_benchmark(rows, args.dataset, args.out)

    _os.makedirs(args.out, exist_ok=True)
    md = report.to_markdown()
    with open(_os.path.join(args.out, "report.md"), "w") as f:
        f.write(md)

    counts = report.outcome_counts()
    print("\nOutcome summary:")
    for o in SHEET_OUTCOMES:
        print(f"  {o}: {counts[o]}")
    print(f"\nReport: {_os.path.join(args.out, 'report.md')}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
```

- [ ] **Step 4: Run test to verify it passes**

Run: `python -m pytest tests/test_benchmark.py::test_cli_writes_report_md -q`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add omr-service/benchmark.py omr-service/tests/test_benchmark.py
git commit -m "feat(omr): benchmark CLI entry point + smoke test"
```

---

## Task 9: Dataset skeleton + README + gitignore

The committed dataset stub the user grows.

**Files:**
- Create: `omr-service/benchmark_dataset/README.md`
- Create: `omr-service/benchmark_dataset/manifest.csv`
- Create or modify: `omr-service/.gitignore`

- [ ] **Step 1: Create `manifest.csv` with only the header**

Create `omr-service/benchmark_dataset/manifest.csv`:

```csv
filename,should_accept,answers,conditions,notes
```

- [ ] **Step 2: Create the dataset README**

Create `omr-service/benchmark_dataset/README.md`:

````markdown
# OMR Benchmark Dataset

This folder holds the scans + the labelled manifest used by `benchmark.py`.

- **`manifest.csv`** is committed. Each row labels one scan: its expected
  answers, the capture conditions, and whether the pipeline should accept it.
- **Scan files (`*.jpg`, `*.png`, …) are gitignored** because they are large
  phone photos. Add them locally to this folder and commit the manifest row.

## Workflow to add a sheet

1. Print and fill an answer sheet with the bubbles you want.
2. Photograph it with your phone (any conditions — that's the point).
3. Save the image to `omr-service/benchmark_dataset/<filename>.jpg`.
4. Append a row to `manifest.csv` (schema below).
5. Run the benchmark: `python benchmark.py --manifest benchmark_dataset/manifest.csv`.

## Manifest columns

| column | meaning |
|---|---|
| `filename` | filename inside this dataset folder |
| `should_accept` | `1` if the scan is good enough that the pipeline *should* accept it; `0` for deliberately-bad captures (the pipeline should reject these) |
| `answers` | exactly 75 characters: `A`/`B`/`C`/`D`/`E` for marks, `_` for blank, `X` for an intentional double-mark |
| `conditions` | semicolon-separated condition tags (see taxonomy below) |
| `notes` | free text |

## Condition taxonomy

Use these tags so the report can stratify metrics by condition. Multi-tag
allowed.

| Tag | Allowed values |
|---|---|
| `lighting=` | `even`, `shadowed`, `uneven` |
| `angle=` | `topdown`, `tilted`, `rotated` |
| `curve=` | `flat`, `slight`, `crumpled` |
| `fill=` | `light`, `full`, `mixed` |
| `content=` | `single=A`, `single=B`, `single=C`, `single=D`, `single=E`, `mixed` |
| `camera=` | free text — e.g. `iphone15`, `pixel8` |
| `hasBlanks` | additive tag (no value) |
| `hasDoubles` | additive tag (no value) |

Example manifest row:

```
flat_evenlit_01.jpg,1,AB_CDEXAB...(75 chars total),lighting=even;angle=topdown;curve=flat;fill=full;content=mixed;hasBlanks;camera=iphone15,clean capture
```

## Output

`benchmark.py` writes `omr-service/benchmark_results/report.md` plus, for each
non-correct outcome, a `benchmark_results/<filename_stem>/` folder containing
`diag_overlay.jpg`, `confidence.json`, and `comparison.txt`.
````

- [ ] **Step 3: Add the gitignore entries**

If `omr-service/.gitignore` does not exist, create it with:

```
benchmark_dataset/*.jpg
benchmark_dataset/*.jpeg
benchmark_dataset/*.png
benchmark_dataset/*.JPG
benchmark_results/
```

If it already exists, append those five lines to the end.

- [ ] **Step 4: Verify the manifest parses (empty manifest is valid)**

Run: `python -c "from benchmark import parse_manifest; print(parse_manifest(open('benchmark_dataset/manifest.csv')))"`
Expected: prints `[]` (no rows yet) with no errors.

- [ ] **Step 5: Commit**

```bash
git add omr-service/benchmark_dataset/manifest.csv omr-service/benchmark_dataset/README.md omr-service/.gitignore
git commit -m "feat(omr): dataset skeleton + README + gitignore"
```

---

## Task 10: Final verification + manual try

Verify the full suite, then run the harness against the existing all-A and all-B real reference scans as a sanity check.

**Files:** verification only.

- [ ] **Step 1: Run the full test suite**

Run: `python -m pytest tests/ -q`
Expected: ALL pass.

- [ ] **Step 2: Hand-create a 2-row reference manifest and run the harness**

Find the real all-A and all-B scans:

```bash
ls ../uploads/omr/cmpfoyt430001cgxc3ae8yd2m/5fffe4cc-32a0-4dc1-a3ed-0f356b9905be.JPG
ls ../uploads/omr/cmpfoyt430001cgxc3ae8yd2m/b6ed3474-5612-492f-8371-1834513bcf31.JPG
```

Copy them into the dataset folder:

```bash
cp ../uploads/omr/cmpfoyt430001cgxc3ae8yd2m/5fffe4cc-32a0-4dc1-a3ed-0f356b9905be.JPG benchmark_dataset/ref_allA.jpg
cp ../uploads/omr/cmpfoyt430001cgxc3ae8yd2m/b6ed3474-5612-492f-8371-1834513bcf31.JPG benchmark_dataset/ref_allB.jpg
```

Hand-edit `benchmark_dataset/manifest.csv` to:

```csv
filename,should_accept,answers,conditions,notes
ref_allA.jpg,1,AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA,lighting=even;angle=topdown;curve=flat;fill=full;content=single=A,Chaba Mac reference
ref_allB.jpg,0,BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB,curve=crumpled;angle=tilted;content=single=B,intentionally crumpled - should reject
```

> `ref_allB.jpg` has `should_accept=0` because the pipeline correctly
> rejects it at the confidence gate — that's the documented intended
> behaviour.

Run:

```bash
python benchmark.py --manifest benchmark_dataset/manifest.csv
```

Expected output (rough):
- ref_allA → `correctly_accepted` (the pipeline reads ≥70 of 75 correct; if a few are flagged faint, that's expected with our reference scan)
- ref_allB → `correctly_rejected`
- `benchmark_results/report.md` exists and the `## Exit-criteria assessment`
  section is rendered.

> If ref_allA classifies as `accepted_wrong` because of faint-flagged
> blanks that didn't recover, that's expected: the pipeline reads
> ~71/75. The single artifact folder for it will show exactly which
> questions diverged. This is informational; it confirms the harness is
> doing what it should.

- [ ] **Step 3: Tear down the reference scans (the user provides real data later)**

```bash
rm benchmark_dataset/ref_allA.jpg benchmark_dataset/ref_allB.jpg
# Manually restore manifest.csv to header-only:
echo "filename,should_accept,answers,conditions,notes" > benchmark_dataset/manifest.csv
```

- [ ] **Step 4: Run the test suite one last time to confirm the cleanup didn't break anything**

Run: `python -m pytest tests/ -q`
Expected: ALL pass.

- [ ] **Step 5: Commit (only if the manifest reset caused a diff — likely a no-op)**

```bash
git status --short
# If only benchmark_results/ shows untracked (gitignored) and manifest.csv is
# unchanged, no commit is needed. The implementation slice is done.
```

---

## Notes for the implementer

- **Do not modify any OMR pipeline file** (`processor.py`, `grid.py`, `bubbles.py`, `confidence.py`, etc.). The benchmark only consumes them.
- **`processor._draw_bubble_overlay`** is reused by the artifact writer. Its signature is `(warped, matrix, grid) -> np.ndarray`.
- **`test_helpers.make_synthetic_sheet_bytes(filled={...})`** produces a sheet that passes the pipeline; reuse it for any synthetic test fixtures.
- **Task 5's `class Report(Report):` pattern** is a stylistic choice — feel free to instead append the methods inside the original class body in Task 4's file. The tests don't care which approach you use.
