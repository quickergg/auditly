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
