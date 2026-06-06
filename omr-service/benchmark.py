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
from datetime import datetime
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



def _pct(num: int, den: int) -> float:
    return (num / den * 100.0) if den else 0.0


@dataclass
class SheetReportEntry:
    filename: str
    outcome: str
    conditions: list[str]
    num_correct: int
    num_questions_classified: int
    faint_count: int
    confidence_metrics: dict
    verdict_counts: dict[str, int] = field(default_factory=dict)
    artifact_dir: str | None = None
    warp_source: str | None = None      # "fiducials" | "page_corners" | None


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
                ws = f" (warp={e.warp_source})" if e.warp_source else ""
                lines.append(f"- {link} — {e.outcome}{ws}")
        lines.append("")

        lines.append("## CV-vs-ML recommendation")
        lines.append("")
        lines.append(self._cv_vs_ml_verdict(criteria))
        lines.append("")
        lines.append("_Write your final 1-paragraph human recommendation below._")
        lines.append("")
        return "\n".join(lines)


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


from fiducial import detect_fiducials_with_fallback, warp_to_canonical
from normalize import flat_field
from grid import detect_row_anchors, detect_column_centers, build_bubble_grid
from bubbles import sample_all_bubbles
from confidence import assess_confidence
from answers import extract_answers


def _run_one_sheet(image_bytes: bytes):
    """Run the OMR pipeline on a single image. Returns a dict with the
    SheetResult-like fields plus the intermediates needed for artifacts.
    Mirrors processor.process_image (Stages 2.5–6c) including page detection."""
    from page_detect import detect_page as _detect_page
    from page_detect import crop_to_page_bbox as _crop_to_page_bbox

    arr = _np.frombuffer(image_bytes, dtype=_np.uint8)
    img = _cv2.imdecode(arr, _cv2.IMREAD_COLOR)
    if img is None:
        return {"accepted": False, "reason": "decode_failed", "answers": {},
                "issues": [], "metrics": {}, "warp_source": None}

    # ── Mirror processor.py Stage 2.5 ────────────────────────────────────────
    page = _detect_page(img)
    if page.action == "crop":
        xs = [c[0] for c in page.corners]
        ys = [c[1] for c in page.corners]
        x_min, y_min = min(xs), min(ys)
        img_for_fid = _crop_to_page_bbox(img, page.corners)
        local_page_corners = [
            (c[0] - x_min, c[1] - y_min) for c in page.corners
        ]
    elif page.action == "pass_through":
        img_for_fid = img
        local_page_corners = None
    else:  # reject
        return {"accepted": False, "reason": f"page_not_detected:{page.reason}",
                "answers": {}, "issues": [], "metrics": {}, "warp_source": None}
    # ─────────────────────────────────────────────────────────────────────────

    fid_result = detect_fiducials_with_fallback(img_for_fid, local_page_corners)
    if fid_result is None:
        return {"accepted": False, "reason": "no_fiducials", "answers": {},
                "issues": [], "metrics": {}, "warp_source": None}

    warp_source = fid_result.source
    warped = warp_to_canonical(img_for_fid, fid_result.corners)
    flat = flat_field(warped)
    gray = _cv2.cvtColor(warped, _cv2.COLOR_BGR2GRAY)

    det = detect_row_anchors(flat)
    if det.anchors is None:
        return {"accepted": False, "reason": f"grid: {det.reason}", "answers": {},
                "issues": [], "metrics": {}, "warped": warped,
                "warp_source": warp_source}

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
                "warped": warped, "matrix": matrix, "grid": grid,
                "warp_source": warp_source}

    answers, issues = extract_answers(matrix)
    return {"accepted": True, "reason": "ok", "answers": answers,
            "issues": issues, "metrics": conf.metrics,
            "warped": warped, "matrix": matrix, "grid": grid,
            "warp_source": warp_source}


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
            warp_source=result.get("warp_source"),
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
