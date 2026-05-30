# OMR Validation & Benchmarking Slice — Design

**Date:** 2026-05-29
**Status:** Approved (design phase)
**Component:** `omr-service/`
**Builds on:** `2026-05-29-omr-normalize-confidence-pipeline-design.md`

## Goal

Produce evidence to answer: **is the current CV-based OMR pipeline reliable
enough for real grading, or is ML warranted?** Output is a reproducible
benchmark — labelled dataset + harness + report — that stratifies metrics by
real-world capture conditions and surfaces investigable failure artifacts.

**Not in scope:** training or evaluating any ML model, OCR (student-number)
evaluation, CI integration, auto-generating ground truth, multi-rater stats.

## Approach (Approach B from brainstorming)

Stratified benchmark + diagnostic artifacts + auto-emitted analysis.

## Dataset

**Target size:** ~30–50 scans (formal scope, picked during brainstorming).

**Location:**
- Scans live at `omr-service/benchmark_dataset/*.jpg`. **Gitignored** (phone
  JPEGs are large; ~150 MB at scale).
- `omr-service/benchmark_dataset/manifest.csv` is **committed** so the
  benchmark is reproducible against any rebuild of the dataset.
- `omr-service/benchmark_results/` is **gitignored** (per-run output).

**Manifest schema (CSV):**

| column | meaning | example |
|---|---|---|
| `filename` | path relative to dataset dir | `flat_evenlit_01.jpg` |
| `should_accept` | 0/1 — should the pipeline accept this scan? | `1` (or `0` for deliberately-bad captures) |
| `answers` | 75-char string, one per question: A/B/C/D/E for marks, `_` blank, `X` double-mark | `AB_CDEXAB…` (75 chars) |
| `conditions` | semicolon-list of tags from the fixed taxonomy | `lighting=shadowed;angle=tilted;curve=slight` |
| `notes` | free text | `right-side glare` |

**Condition taxonomy** (fixed vocabulary for clean stratification):
- `lighting=` even / shadowed / uneven
- `angle=` topdown / tilted / rotated
- `curve=` flat / slight / crumpled
- `fill=` light / full / mixed
- `content=` single=A / single=B / single=C / single=D / single=E / mixed
- `hasBlanks` (additive — sheet contains intentional blanks)
- `hasDoubles` (additive — sheet contains intentional double-marks)
- `camera=` free text, e.g. `iphone15`, `pixel8` (lets stratification span devices)

A row with `should_accept=0` is a deliberately-bad capture; the benchmark
scores it correct only if the pipeline rejects it.

## Harness

A single CLI script `omr-service/benchmark.py`:

```
python benchmark.py [--manifest benchmark_dataset/manifest.csv]
                    [--out benchmark_results/]
```

For each manifest row:
1. Load scan bytes.
2. Run `process_image(bytes)` → `SheetResult`.
3. Classify sheet outcome (5 buckets, below).
4. Compute per-question breakdown.
5. Capture all 8 confidence metrics + the accept/reject decision.
6. If the outcome is anything other than `correctly_accepted` or
   `correctly_rejected`, write per-sheet diagnostic artifacts to
   `benchmark_results/<filename_stem>/`.

No service-side changes; the harness exercises the existing pipeline as-is.

## Metric definitions

### Sheet-level outcomes (5 mutually-exclusive categories)

| Outcome | Definition | Notes |
|---|---|---|
| `correctly_accepted` | `should_accept=1`, accepted, **all** answers match expected | the win |
| `accepted_wrong` | accepted but ≥1 answer doesn't match expected | **silent-wrong: worst outcome** |
| `false_accept` | `should_accept=0` but accepted | trusted a bad scan |
| `correctly_rejected` | `should_accept=0`, rejected | the other win |
| `false_reject` | `should_accept=1` but rejected | over-strict gate |

### Per-question verdicts (within accepted sheets)

For each of the 75 questions per sheet:

- `correct` — predicted choice equals expected
- `wrong_choice` — predicted non-null choice ≠ expected
- `missed_mark` — expected a choice, got blank
- `spurious_mark` — expected blank, got a choice
- `double_correct` — expected `X` (double), got flagged as double issue
- `double_missed` — expected `X`, got a single answer (**dangerous: silent pick**)

Faint-recovered answers are scored on correctness but **tracked separately**
so the report can quantify how much faint recovery contributes.

### Aggregations

- **Overall:** counts and rates for the 5 sheet outcomes; question-level rates
  across all accepted sheets.
- **Per-condition (stratified):** every metric also broken down by each tag in
  the taxonomy (e.g. `lighting=shadowed` row in every table).
- **Confidence-metric distribution:** for each of the 8 confidence metrics,
  the mean / min / max / threshold, plus highlighting any
  near-threshold cases worth inspecting (helps calibrate thresholds).

## Report

Auto-emitted to `benchmark_results/report.md`:

1. **Overview** — run date, dataset size, runtime
2. **Sheet-level outcomes** — single 5-row table with counts + rates
3. **Per-condition stratified tables** — one per condition axis (lighting,
   angle, curve, fill, content, camera)
4. **Question-level breakdown** — accuracy / wrong / missed / spurious /
   double-correct / double-missed rates across accepted sheets
5. **Confidence-metric distribution** — mean / range vs. threshold per metric
6. **Exit-criteria assessment** — pass/fail per criterion (table below)
7. **Failure index** — one line per non-correct outcome with link to its
   `benchmark_results/<sheet>/` artifacts folder

### Per-sheet diagnostic artifacts (any non-correct outcome)

`benchmark_results/<filename_stem>/`:
- `diag_overlay.jpg` — grid overlay (filled vs empty circles at detected positions)
- `confidence.json` — all 8 metrics + decision
- `comparison.txt` — expected vs predicted, per question, mismatches highlighted

## Exit criteria — the "CV is sufficient" bar

Each criterion is measurable and binary; the report flags pass/fail per row.

| Criterion | Threshold | Rationale |
|---|---|---|
| Question accuracy on `correctly_accepted` sheets | **≥ 95%** | stated bar |
| `accepted_wrong` count (silent wrong grades) | **= 0** | wrong grades catastrophic |
| `false_accept` rate (`should_accept=0` accepted) | **= 0** | gate must catch all bad scans |
| `double_missed` rate | **= 0** | doubles must not silently resolve |
| Accept rate on `should_accept=1` (good captures) | **≥ 90%** | most well-captured sheets should pass |
| `false_reject` rate | **≤ 10%** | <10% over-strict rejection is tolerable UX |

## CV-vs-ML analysis

The harness emits a decision-tree assessment in the report based on which
criteria failed:

- **All criteria met** → *"CV pipeline meets the production bar. No evidence
  ML is needed; recommend ship as-is."*
- **Some failures in specific conditions** → *"CV sufficient under conditions
  X; fails specifically on Y. Targeted CV improvements are the next step;
  ML would only help if applied specifically to Y, with uncertain payoff."*
- **Broad failures** → *"CV approach has structural limits; ML evaluation
  warranted. Suggested ML scope: per-bubble CNN classifier on the bubble
  crops the harness already extracts, trained on the labelled dataset that
  already exists from this benchmark."*

The user writes the final 1-paragraph recommendation; the harness gives the
evidence in one place.

## Components

- **`omr-service/benchmark.py`** — CLI + scoring + report + artifacts.
  Public:
  - `classify_sheet_outcome(should_accept: bool, accepted: bool, all_correct: bool) -> str` (one of the 5 buckets)
  - `score_question(predicted: str|None, expected: str, faint: bool) -> str` (one of the 6 verdicts)
  - `parse_manifest(path) -> list[ManifestRow]`
  - `run_benchmark(manifest_rows, dataset_dir, out_dir) -> Report`
  - `Report.to_markdown() -> str`
- **`omr-service/benchmark_dataset/manifest.csv`** — committed; documents the
  dataset.
- **`omr-service/benchmark_dataset/README.md`** — committed; describes the
  taxonomy, how to fill new sheets, and the workflow for adding to the
  manifest.
- **`omr-service/tests/test_benchmark.py`** — unit tests for scoring +
  manifest parsing + smoke test of the end-to-end harness against a tiny
  synthetic manifest.

## Testing

- **Unit tests** (`tests/test_benchmark.py`):
  - `classify_sheet_outcome` covers all 8 input combinations.
  - `score_question` produces each of the 6 verdicts for the matching input
    pair.
  - `parse_manifest` accepts a valid row, rejects rows with malformed
    `answers` (not 75 chars), unknown condition tags, missing required
    columns.
- **Smoke test** of the harness end-to-end: a synthetic manifest with 1 sheet
  built from `make_synthetic_sheet_bytes(filled={...})` (and
  `should_accept=1`) → assert that the report file exists, contains the
  required sections, and the per-failure artifacts folder is created only
  when there is a mismatch.

## Out of scope (explicit)

- Student-number OCR evaluation.
- CI integration / auto-run.
- Any ML training, evaluation, or model.
- Auto-generating ground truth — the user fills sheets + manifest manually.
- Multi-rater agreement / inter-rater reliability.
- Dataset versioning / multi-snapshot tooling — assume one manifest snapshot
  per benchmark run.

## Follow-ups (not blocking)

- If the report shows specific failing conditions: try targeted CV
  improvements (e.g. better-tuned column-band thresholds for shadowed
  lighting), then re-run the benchmark.
- If the report shows broad failures: a separate ML-evaluation slice using
  this benchmark's labelled dataset as its training/eval set.
- A small CI subset (~3 sheets) once a remote/CI is configured.
