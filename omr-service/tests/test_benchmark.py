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
