# OMR Column-2 Detection Fix and Sharpness Gate Evaluation

**Date:** 2026-06-07
**Status:** Design — implementation deferred pending user approval
**Predecessors:** `2026-05-29-omr-normalize-confidence-pipeline-design.md`,
`2026-06-05-omr-paper-first-detection-design.md`,
`2026-06-06-omr-fiducial-page-corner-fallback-design.md`

This document proposes an implementation strategy for two issues identified by
the column-detection and sharpness investigations. The investigations themselves
are not reproduced here — they have been delivered separately as evidence
memos. This document presumes the user has reviewed them and presents only the
design.

---

## 1. Problem statement

Three known-good student answer-sheet captures (IMG_5319, IMG_5323,
IMG_4828CROP) and one calibration scan (ref_721a1abe) are being rejected at
the confidence gate even though their bubbles are visually intact and the
underlying extraction would produce correct grades.

Two independent root causes are responsible:

**Cause 1 — column-band detection misalignment.** `detect_column_bands` in
`grid.py` merges the row-number text printed adjacent to column 2 into the
column-2 bubble band. The merge is triggered when the gap between the row-text
segment and the column-2-A bubble segment is `< COL_BAND_MERGE_GAP` (= 120 px).
On crop-path scans of the PUP-Lopez BSA template this gap measures
**119 px**. On pass-through scans of the same template it measures **120 px**.
The merge threshold is set 1 px above the value where the merge becomes a bug.

When the merge fires, the column-2 band widens to ~470 px (true band is
~324 px). The detector then partitions the wide band into 5 evenly-spaced
"choice" positions. The leftmost two land on row text and gap, not on bubbles.
Column-2 bubble sampling reads off-bubble content for choices A–D (max offset
148 px against a 18-px sample radius). Downstream `col_spacing_diff` then
reports `0.16` instead of `0.003`, exceeding the 0.08 threshold.

**Cause 2 — sharpness gate calibrated against an unrepresentative sample.**
`CONF_SHARPNESS_MIN = 80` was introduced in the confidence-pipeline slice on
2026-05-29 with no recorded measurement. The design spec's calibration table
records "ok" against the all-A reference scan but does not give a number. The
metric (`cv2.Laplacian(gray_warped, CV_64F).var()`) is computed over the whole
canonical image, which includes ~500 px of mostly-white header. The crop-path
warp depresses this metric by ~50% because `cv2.warpPerspective` applies
bilinear interpolation that low-pass-filters the output. Pass-through scans
lose only ~35%. The 80 threshold was set against a number that did not account
for the crop-path warp loss.

The two causes interact: the column-detection fix alone moves the reference
scan from `confidence_reject` to `accept`. For IMG_5319 and IMG_5323 it
removes the `col_spacing_diff` failure but exposes the sharpness gate as the
next blocker. Both issues need to be addressed for the product workflow to
function on these captures.

---

## 2. Column-2 detection fix

### 2.1 Three candidate approaches

#### Approach A — Tighten `COL_BAND_MERGE_GAP`

Lower the constant from 120 to a value safely below the row-text-to-bubble
gap (119) and safely above the within-band sub-segment gap (6–9 px observed).
A value of ~80 sits in the middle of this corridor.

```python
COL_BAND_MERGE_GAP = 80  # was 120
```

Nothing else changes. The five A–E sub-segments of each page-column stay
merged (their gaps are 6–9 px); the row-text-to-bubble gap of 119 no longer
triggers the merge; the row-text segment fails the `COL_BAND_MIN_WIDTH = 180`
filter and is discarded.

**Implementation complexity:** trivial. One constant change. No new code paths
to test.

**Expected robustness:** depends entirely on whether real-world scans
preserve the 6–9 px / 119 px separation. Investigation shows it on every
crop-path scan tested, but the data set is small (3 scans). Could fail if a
future capture has a wider within-band gap (e.g., heavy noise breaks a bubble
into two large fragments separated by > 80 px).

**Regression risk:** low-to-medium. Existing crop-path scans behave better.
Pass-through scans where the gap is exactly 120 are unaffected. Risk concentrated
in hypothetical future scans whose within-column noise gap exceeds 80; no such
scans are in the available dataset.

**Generalization beyond this sheet template:** weak. The numerical relationship
"row-text gap = 119, within-band gap < 9" is a property of the PUP-Lopez BSA
sheet at canonical 2550×3300. A different sheet template, or a different
canonical resolution, would require re-tuning.

#### Approach B — Peak-strength filtering within merged bands

Keep the merge step. After the band is formed, walk its constituent
sub-segments and discard those whose `peak_dark` (max profile value within the
sub-segment) is below 50% of the strongest sub-segment in the same band. Then
recompute the band extent as `[leftmost_strong_sub.lo, rightmost_strong_sub.hi]`.

```python
# inside detect_column_bands, after merge_step and before width filter:
for i, (a, b) in enumerate(merged):
    subs = [(sa, sb) for (sa, sb) in segments if sa >= a and sb <= b]
    if len(subs) <= 1:
        continue
    peaks = [profile[sa:sb+1].max() for sa, sb in subs]
    strongest = max(peaks)
    strong = [sub for sub, p in zip(subs, peaks) if p >= strongest * 0.5]
    if strong:
        merged[i] = [strong[0][0], strong[-1][1]]
```

**Implementation complexity:** modest. ~10 lines of new code inside the
existing band-detection function. One new constant (the 0.5 ratio) — though
it could remain inline. Adds a second pass over the segment list per band.

**Expected robustness:** high. The signal-strength contrast between row-number
text (`peak_dark ≈ 140–200`) and column-2 bubbles (`peak_dark ≈ 400–450`) is
3× — well above any threshold within `[0.4, 0.7]`. Investigation tested 50%
across all four crop-path scans and all three columns: the row-text sub-segment
is correctly excluded every time, and no bubble sub-segments are wrongly
dropped.

**Regression risk:** low. The filter only fires when a band has multiple
sub-segments AND the weakest is < 50% of the strongest. Single-segment bands
(the normal case) are untouched. Bands with sub-segments of comparable
strength (the within-column-fragments case) preserve all sub-segments.

**Generalization beyond this sheet template:** good. The principle —
"text annotations near bubble columns are weaker than the bubbles" — is true
for any printed sheet where bubbles are dark filled circles and annotations
are small text. The 0.5 ratio is a soft cutoff with a 2× margin in both
directions.

#### Approach C — Enforce 5-fold periodicity per page-column

Each page-column should contain exactly 5 evenly-spaced bubble sub-segments
at the canonical pitch (~68 px). After segments are detected, scan for runs of
5 consecutive segments with pitch within `[60, 75]` px and aspect compatible
with a bubble (~58 × 65 px each). Reject any segment that doesn't participate
in such a run.

```python
# After segment detection, before merge:
def find_bubble_runs(segments, pitch_lo=60, pitch_hi=75):
    bubble_segs = []
    for i in range(len(segments) - 4):
        run = segments[i:i+5]
        centers = [(a + b) / 2 for a, b in run]
        pitches = [centers[j+1] - centers[j] for j in range(4)]
        if all(pitch_lo <= p <= pitch_hi for p in pitches):
            bubble_segs.extend(run)
    return bubble_segs
```

The detected bubble segments are then merged as before, but the row-text
segment (which is alone, with neighbours outside the pitch range) is excluded
from the start.

**Implementation complexity:** higher. ~25 lines of new code plus two new
constants (pitch bounds). Requires choosing the pitch search bounds robustly;
the current confidence-gate `CONF_COL_PITCH_MIN`/`MAX` (55/80) suggest a
working range.

**Expected robustness:** very high. Directly models the sheet structure — the
fact that bubbles come in groups of 5 with uniform pitch. Cannot be fooled by
any non-bubble dark element regardless of its strength.

**Regression risk:** medium. The constraint is strong; a scan with heavy noise
or motion blur that fragments a bubble into two sub-segments would
break the 5-fold pattern and cause the column to fail to detect. The current
merge-then-filter approach is more forgiving of degraded segmentations.

**Generalization beyond this sheet template:** very good. Any 5-choice
multiple-choice sheet works. Different choice counts (e.g., 4-choice T/F
sheets) would need the constant `5` to become a parameter.

### 2.2 Approach comparison summary

| Dimension | A — Tighten gap | B — Peak filter | C — 5-fold check |
|---|---|---|---|
| Lines of code | 1 | ~10 | ~25 |
| New constants | 0 (changes 1) | 0 or 1 | 2 |
| Robustness on tested scans | proven | proven | proven (in simulation) |
| Robustness on heavily noised future scans | depends on noise gap | preserves valid sub-segments | might over-reject |
| Regression risk | low–medium | low | medium |
| Generalization to other sheets | weak | good | very good |
| Diagnostic clarity (why a band was kept/dropped) | implicit | explicit per sub-segment | explicit per run |
| Sensitivity to canonical pixel scale | strong | none | low |

### 2.3 Recommendation for column-2 fix

**Approach B (peak-strength filtering).** Rationale:

- It is the only approach whose decision rule is grounded in measured signal
  characteristics of this sheet (`bubble peak ≈ 420` vs `text peak ≈ 160`) with
  a 2× safety margin in either direction.
- It does not require choosing a numerical threshold against the sheet's
  pixel geometry (Approach A) or modelling its layout (Approach C).
- It preserves the existing merge step, which handles within-column
  fragmentation correctly. Approach A risks breaking that. Approach C
  abandons it.
- Approach B applies the filter uniformly to all 3 page-columns. If the
  row-text issue ever appeared in column 1 or column 3 (it doesn't in the
  current sheet but could in a different template), the same fix handles it.
- The 0.5 ratio is a soft cutoff. The data shows it has 2× headroom on both
  sides of the actual signal contrast, which means small variations in print
  quality, lighting, or warp loss across scans will not destabilize it.

### 2.4 Implementation outline (for Approach B)

Single edit to `omr-service/grid.py`, inside `detect_column_bands` between
the merge step and the width filter. ~10 lines added; no existing logic
removed. One named constant — `COL_BAND_PEAK_RATIO = 0.5` — added to
`constants.py` so the value is documented and tunable.

The change is purely additive: scans where the merge produces single-segment
bands (the common case on uncontaminated images) pass through unchanged.
Scans where the merge produces multi-segment bands are filtered. The function
signature, return type, and downstream consumers are unchanged.

---

## 3. Validation plan

### 3.1 Benchmark set

The 31-row `benchmark_dataset/manifest.csv` benchmark currently has 29 of 31
files missing (the `.JPEG` files lost during this slice's investigation).
**Before the implementation lands, the missing files must be restored.** If
they cannot be restored from the user's phone or backup, validation must use
the smaller available set.

Available scans for validation:

| Set | Scans | Purpose |
|---|---|---|
| Crop-path probe | IMG_5319, IMG_5323, IMG_4828CROP, ref_721a1abe | Column-2 fix must move at least the reference scan to ACCEPT. The other 3 must show corrected column-2 detection regardless of whether the sharpness gate accepts. |
| Pass-through accept | PT_allA_571cef62 (unique scan; 9 byte-identical copies) | Must remain accepted; col-1, col-2, col-3 pitches unchanged. |
| Page-rejected | IMG_4828 | Must continue to fail at `page_detection`. |
| Crop-rejected (curl) | b6ed3474 | Must continue to fail at `fiducial_detection` (at T=60) or `confidence_gate` (at T=100). |
| 31-row benchmark | (29 currently missing) | Restored set must show false_accept = 0 and false_reject not worse than baseline 13. |

### 3.2 Acceptance criteria

**Functional acceptance:**

1. **Reference scan** (ref_721a1abe via crop path) moves from
   `confidence_reject` to **ACCEPT**, extracting 75/75 B answers with
   classifiable ≥ 0.95.
2. **IMG_5319** column-2 detection produces 5 choice X-centers within ±5 px of
   the reference values `[1135, 1202, 1269, 1336, 1403]` and intra-column pitch
   within `[60, 75]` px.
3. **IMG_5323** column-2 detection meets the same criterion.
4. **PT_allA_571cef62** continues to detect column-2 at the same X-centers as
   today (`[1135, 1202, 1269, 1336, 1403]`). Whole pipeline still accepts with
   classifiable ≥ 0.95 and 75/75 A answers.
5. **Column-2 bubble sampling** lands on the bubble: for each scan with
   detected column-2 centers, the sampled gray value at each choice position
   either reflects the bubble fill (when student marked it) or the bubble
   interior white (when blank) — never row-text gray.

**Regression checks:**

1. The 22 existing fiducial tests (`tests/test_fiducial.py`) continue to pass.
2. The 3 integration smoke tests (`tests/test_integration_fallback.py`)
   continue to pass.
3. All-A pass-through scans (10 uploads) continue to extract 75/75 A.
4. IMG_4828 continues to fail at page detection.
5. b6ed3474 continues to fail at fiducial detection (T=60).

**Explicit column-2 verification:**

Add an integration test `tests/test_column_band_correction.py` that:

- Loads ref_721a1abe (or any synthetic equivalent if reference is unavailable),
- Runs the full pipeline,
- Asserts column-2 choice X-centers match the known-good values within ±5 px,
- Asserts col_spacing_diff < 0.03,
- Asserts classifiable ≥ 0.95.

This test is the single most important addition. It directly verifies the
investigation's main finding and prevents future regressions to the row-text
merge behaviour.

### 3.3 Validation order

Execute in this order, halting on the first failure:

1. Unit tests: `pytest omr-service/tests/ -v` — all green.
2. New column-band integration test — green.
3. Probe scans through processor: IMG_5319, IMG_5323, IMG_4828CROP,
   ref_721a1abe, PT_allA_571cef62. Verify outcomes against §3.2.
4. (If benchmark is restored) `python benchmark.py` — false_accept = 0,
   false_reject ≤ 13 (baseline).
5. (If benchmark is restored) Compare per-row outcomes against the previously
   committed `benchmark_results/report.md` to confirm no row regresses from
   accept to reject.

---

## 4. Sharpness gate evaluation

This slice deliberately does not propose a sharpness threshold change. The
evidence base is small enough that any specific number would be guesswork.
Instead, this section evaluates four structural options for the gate so the
user can choose the direction first.

### 4.1 Evidence summary

The investigation established:

- `CONF_SHARPNESS_MIN = 80` has no documented measurement; the spec records
  "ok" for the all-A scan without a number.
- Whole-image Laplacian variance is dominated by ~500 px of mostly-blank
  header that depresses the metric by 38% on average.
- Crop-path warp interpolation depresses the metric by ~50%; pass-through warp
  by ~35%. The threshold did not account for crop-path loss.
- Bubble-region Laplacian variance is consistently 1.5–1.7× the whole-image
  value on every scan tested.
- `classifiable` is ≥ 0.97 on every scan with sharpness ≥ 30 — including
  IMG_4828CROP at sharpness 32.9 (classifiable 1.0).
- `classifiable` directly measures the per-question fill separation; sharpness
  is an indirect proxy for the same property.

### 4.2 Option 1 — Keep unchanged

**Effect:** IMG_5319 and IMG_5323 remain blocked even after column-2 is fixed.

**Pros:** zero implementation cost; no regression risk; the gate continues
to provide nominal defense-in-depth against truly blurry captures.

**Cons:** continues blocking scans whose answers extract correctly.
`classifiable = 0.973` and 72–75 valid answers are direct evidence that
sharpness is misclassifying these. Forces the product to reject student
captures that a faculty grader would accept.

**Evidence base:** none of the measured scans support the 80 value as a
quality boundary. The threshold was a placeholder; keeping it means accepting
the original arbitrariness.

### 4.3 Option 2 — Recalibrate (lower threshold)

**Effect:** depending on the new value, IMG_5319 and IMG_5323 accept.

**Pros:** one-line change. Preserves the existing gate machinery. Avoids
debate about the metric itself.

**Cons:** the metric is still whole-image Laplacian variance, which is known
to be diluted by the header region and warped-path interpolation. Any numerical
threshold inherits these problems. Without an explicit recalibration corpus
(the 29 missing benchmark scans), the new number is no better than the old.

**Evidence base:** would require collecting sharpness measurements across
flat captures (high sharpness, accept), borderline captures (the
investigation's IMG_5319/5323 sit here), and truly blurry captures (none
exist in the available dataset). The investigation has the first two but
not the third — there is no known good "should-reject-for-blur" example to
anchor the lower end.

### 4.4 Option 3 — Replace with bubble-region sharpness metric

**Effect:** the metric becomes `cv2.Laplacian(gray_warped[bub_y1:bub_y2,
bub_x1:bub_x2]).var()` over the canonical bubble region only. The threshold is
re-derived.

**Pros:** the metric measures the region whose quality actually affects
grading. Eliminates the header-dilution problem (38% improvement in measured
value). Less sensitive to warp interpolation in non-bubble areas. Conceptually
cleaner: "are the bubbles sharp enough to grade?"

**Cons:** more invasive change. Adds region constants to `confidence.py`.
Requires re-measuring all scans to derive a new threshold. The new threshold
would still need a calibration corpus.

**Evidence base:** the bubble-region values measured during the investigation
(IMG_5319: 113.6; IMG_5323: 120.2; ref: 196.3; PT: 438.0; IMG_4828CROP: 52.4)
form a clearer distribution than whole-image values. A threshold around 50
would accept all blocking scans and still reject very-low-sharpness captures.
But: only 5 unique data points, no documented "should-reject" example.

### 4.5 Option 4 — Remove the sharpness gate; rely on classifiable

**Effect:** `assess_confidence` returns `ok=True` if all other gates pass,
regardless of Laplacian variance. `classifiable ≥ 0.85` continues to act as
the blur guard.

**Pros:** the strongest evidence-based option. `classifiable` directly
measures per-question fill separation, which is the actual property a blur
gate is trying to protect. Every scan tested with classifiable ≥ 0.85 produces
correct answer extraction. Every scan that *would* truly be too blurry to grade
would fail `classifiable` first (no clear mark-or-blank decisions). Removes a
metric that has no documented calibration and a known whole-image dilution bug.
Reduces metric count and surface area.

**Cons:** loses a defense-in-depth layer. Philosophically: a metric removed is
a metric that can't catch new failure modes. Pragmatically: no failure mode in
the available evidence shows sharpness catching something classifiable
missed.

**Evidence base:** the strongest. IMG_4828CROP at sharpness 32.9 (well below
any reasonable threshold) has classifiable = 1.0 and reads bubbles correctly.
IMG_5319 and IMG_5323 at sharpness 69–76 have classifiable = 0.973 and read
correctly. PT and ref at sharpness 280+ have classifiable 0.987–1.0 and read
correctly. Across every observed case, sharpness adds no decision power that
classifiable doesn't already provide.

### 4.6 Comparison summary

| Dimension | Option 1: Keep | Option 2: Recalibrate | Option 3: Bubble-region | Option 4: Remove |
|---|---|---|---|---|
| IMG_5319/5323 accept after col fix | No | Depends on new value | Yes | Yes |
| New code | None | 1 line | ~10 lines | ~3 lines (deletion) |
| Calibration data needed | None | "Should-reject" examples | "Should-reject" examples | None |
| Quality protection on truly blurry scans | Same as today | Same as today | Better | Same (via classifiable) |
| Documented justification | No measurement | New number needs corpus | New number needs corpus | Classifiable already justified by §59 of original spec |
| Risk to false_accept count | Unchanged | Unchanged | Unchanged | Unchanged (classifiable handles) |
| Diagnostic clarity ("why was this rejected?") | Whole-image Laplacian — opaque | Same — opaque | Bubble-region — clear | Classifiable — directly answers extraction quality |

---

## 5. Recommendation

If this were production software I'd ship and need to support, I would
implement **Approach B (peak-strength sub-segment filtering)** for the
column-2 fix and **Option 4 (remove the sharpness gate)** for the confidence
gate.

### 5.1 Why Approach B for column detection

The investigation produced direct measurements of the row-text-vs-bubble peak
contrast (140 vs 420; a 3× ratio) on three independent scans. A filter at 50%
of the strongest sub-segment sits in the middle of that contrast with 2×
headroom on either side. No other approach is supported by data this clean.
Approach A relies on a 1-pixel calibration margin that is provably fragile —
the same margin that produced the current bug. Approach C is more powerful in
principle but introduces brittleness on degraded scans and requires modelling
the sheet's structure as code; we already know one sheet template, and that
template happens to have row-text columns that disrupt detection, so the
real-world correlation between "sheets that produce dark column-adjacent text"
and "sheets we will encounter" is high — but it's a stronger claim than the
evidence supports. Approach B treats the row text as what it actually is: a
weaker dark signal next to a stronger one, and discards it on signal strength.

### 5.2 Why Option 4 for sharpness

The single clearest data point from the sharpness investigation is
IMG_4828CROP: a scan with sharpness 32.9 (less than half the current
threshold) that reads bubbles perfectly with classifiable = 1.0. This proves
sharpness is not measuring grading risk. The gate's stated purpose (catching
blur) is fully covered by `classifiable`, whose threshold of 0.85 is itself
documented in the original confidence-pipeline spec as the blur catcher
(spec §59: "Fill separation … catches blur/ambiguity"). The whole-image
Laplacian variance metric was a redundant second blur gate, calibrated
against an undocumented value, dilated by header whitespace, and depressed
~50% by the crop-path warp.

Removing the gate (rather than recalibrating or replacing it) has the
strongest evidence base because we never had calibration data to support the
metric in the first place. Adding a new metric (Option 3) or a new number
(Option 2) without "should-reject" examples is just re-introducing the same
calibration problem. The honest engineering action is to remove the gate
whose existence depends on a number nobody measured.

### 5.3 Risk if I'm wrong about Option 4

The risk is a future scan whose `classifiable` reads ≥ 0.85 but whose actual
bubble grading is wrong because of motion blur or similar. The investigation
did not exhibit this case — no scan with classifiable ≥ 0.85 produced wrong
extraction. If such a scan emerges, the appropriate response is to upgrade
the `classifiable` metric (e.g., raise the threshold, or add per-bubble blur
detection) rather than re-introduce a redundant whole-image metric.

If you prefer defense in depth, Option 3 (bubble-region sharpness) is the
weaker but safer second choice. It carries the calibration risk discussed in
§4.4 but at least uses a region that is grading-relevant. I would not
recommend Option 2 (recalibrate the whole-image metric); the metric's design
problems aren't fixed by a different number.

### 5.4 Recommended slice scope

If you approve, the slice would be:

1. **`grid.py`** — add peak-strength sub-segment filter inside
   `detect_column_bands` (Approach B). Add `COL_BAND_PEAK_RATIO = 0.5` to
   `constants.py`.
2. **`confidence.py`** — remove metric #8 (sharpness check). Remove
   `cv2.Laplacian` call. Remove `CONF_SHARPNESS_MIN` from imports.
3. **`constants.py`** — delete or comment out `CONF_SHARPNESS_MIN`.
4. **`tests/test_column_band_correction.py`** — new integration test for the
   column-2 fix (per §3.2).
5. **`tests/test_confidence_gate.py`** — update any sharpness-related test
   assertions (if they exist) to remove the metric expectation.

Estimated implementation: 15 lines added, 10 lines deleted, 1 new test file.

The slice does **not** include:

- Sharpness recalibration or bubble-region sharpness — Option 4 makes them
  moot.
- Threshold changes to col_spacing_diff, col_pitch, classifiable, pitch_diff,
  or any other gate.
- BINARIZE_THRESHOLD change — investigation showed it does not improve
  outcomes.
- Page detection changes — IMG_4828 page rejection is out of scope.
- UI/error-message changes.

---

## 6. Open questions for user decision

1. **Approve Approach B for column-2 fix, or prefer a different approach?**
2. **Approve Option 4 (remove sharpness gate), or prefer a different option?**
3. **Will the 29 missing benchmark `.JPEG` files be restored before this
   slice ships, or should the slice proceed against the reduced validation
   set in §3.1?**
4. **Should a `.gitignore` rule for `.JPEG` (uppercase, no case-fold
   dependency) be added as part of this slice, or kept as a separate
   housekeeping change?**
