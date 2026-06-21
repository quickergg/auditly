# CNN Bubble Classifier Design

**Date:** 2026-06-21  
**Status:** Approved — ready for implementation plan

---

## 1. Overview

This spec describes a **hybrid bubble classifier** for the PUP-Lopez BSA OMR service. The existing fill-ratio heuristic remains the primary classifier — it is deterministic, fast, and easily debugged. A lightweight CNN augments the heuristic exclusively for **gray-zone bubbles**: those whose fill ratio falls in the ambiguous range where the heuristic is statistically uncertain.

The CNN is fully optional, gated behind `OMR_USE_CNN=true`. When the flag is absent or false, the system behaves identically to its current state. The CNN model file can be absent from the deployment and the service will continue to function.

### Thesis narrative

> The CNN is not replacing geometric reasoning. It is modeling human-like ambiguity in visual marking — the class of cases where even a human scorer would need to look twice.

---

## 2. Design Goals

1. **Maintain deterministic heuristic behavior.** `OMR_USE_CNN=false` (the default) produces bit-for-bit identical results to the pre-CNN system.
2. **Keep the CNN fully optional.** Feature flag gating, lazy loading, and a standalone model file ensure the CNN can be enabled, disabled, or removed without touching the pipeline.
3. **Improve robustness for faint, erased, and shadowed bubbles.** These are precisely the gray-zone cases: fill ratios between `GRAY_ZONE_LOW` and `GRAY_ZONE_HIGH`, where the heuristic's accuracy degrades.
4. **Increase tolerance to real-world scan variability without pipeline dependency.** Existing `soft_crop` and reduced `FIDUCIAL_MIN_AREA` already handle geometry robustness (see §8). The CNN work is scoped exclusively to bubble classification.

---

## 3. Architecture Overview

```
processor.py
    │
    ├─ OMR_USE_CNN=false  →  sample_all_bubbles()          [unchanged]
    │
    └─ OMR_USE_CNN=true   →  sample_all_bubbles_hybrid()
                                    │
                                    ├─ fill_ratio < GRAY_ZONE_LOW  →  final_score = fill_ratio  (empty, fast)
                                    ├─ fill_ratio > GRAY_ZONE_HIGH →  final_score = fill_ratio  (filled, fast)
                                    └─ GRAY_ZONE_LOW ≤ fr ≤ GRAY_ZONE_HIGH  →  cnn_prob = CNN(roi)
                                                                                final_score = cnn_prob
                                    │
                                    └─ matrix[q, c] = final_score  →  answers.py (unchanged)
```

**Signal separation (critical):** `fill_ratio` (geometric pixel density) and `cnn_prob` (learned classification probability) are distinct variables. `final_score` is the value written to the matrix — it is either `fill_ratio` or `cnn_prob`, never an overwrite that would confuse semantics or debugging. `answers.py` receives a `(75, 5)` float32 array and applies `FILL_THRESHOLD` as today; its interface is unchanged.

### New files

```
omr-service/cnn/
  __init__.py
  model.py          # BubbleCNN definition
  dataset.py        # BubbleDataset + ROI extraction helpers
  train.py          # training loop
  evaluate.py       # three-way + oracle evaluation; emits threshold recommendations
  export_dataset.py # standalone: benchmark labels + upload pseudo-labels → disk ROIs
  inference.py      # lazy-load singleton: load_model(), classify_gray_zone()
```

### Changes to existing files (minimal)

| File | Change |
|---|---|
| `omr-service/bubbles.py` | Add `sample_all_bubbles_hybrid()`; `sample_all_bubbles()` untouched |
| `omr-service/constants.py` | Add `GRAY_ZONE_LOW`, `GRAY_ZONE_HIGH` (empirical, from `evaluate.py`) |
| `omr-service/processor.py` | Branch on `OMR_USE_CNN` env var; call hybrid or original |

---

## 4. Dataset Strategy

### 4.1 Primary labels — benchmark dataset

`export_dataset.py` runs each scan in `omr-service/benchmark_dataset/` through the pipeline up to `build_bubble_grid()`, then extracts a `36×36 px` grayscale square centered on each bubble's `(cx, cy)` — the identical region `compute_fill_ratio()` samples. This guarantees feature alignment between heuristic and CNN at inference time.

**Labeling from `manifest.csv`:**

| Answer char | Meaning | ROI label |
|---|---|---|
| `A`–`E` | That choice is filled | `filled` for matching choice, `empty` for the other 4 |
| `_` | Intentionally blank | All 5 choices → `empty` |
| `X` | Double-marked | **Excluded entirely** (ambiguous ground truth) |

Scans with `should_accept=0` are **included** — bad-lighting, rotated, and shadowed captures are the primary source of gray-zone training signal. They are tagged in `meta.csv` for per-condition ablation.

### 4.2 Pseudo-labels — production uploads

Only bubbles outside a conservative exclusion window contribute pseudo-labels:

```
fill_ratio < 0.08  →  pseudo-label "empty"   (heuristic very confident)
fill_ratio > 0.55  →  pseudo-label "filled"   (heuristic very confident)
0.08 ≤ fill_ratio ≤ 0.55  →  excluded         (gray zone: CNN's job, not a training source)
```

The exclusion window aligns with `GRAY_ZONE_LOW` / `GRAY_ZONE_HIGH` (0.10 / 0.50) while maintaining a ~0.02 safety margin on each side — conservative enough to guarantee label quality while reducing the "wasted data band" between pseudo-label confidence and gray-zone boundary.

Additionally, a **neighbor-consistency filter** rejects bubbles whose pseudo-label is inconsistent with row-level context (e.g., a single "filled" pseudo-label in a row where all other four choices are near-zero). This avoids ink-bleed artifacts and partial-occlusion misalignment.

Pseudo-label thresholds are deliberately tighter than `GRAY_ZONE_LOW` / `GRAY_ZONE_HIGH` so pseudo-labels never contaminate the gray zone.

### 4.3 Dataset layout

```
omr-service/cnn_dataset/
  filled/          # PNG files: <scan>_q<N>_<choice>.png
  empty/           # PNG files: <scan>_q<N>_<choice>.png
  meta.csv         # filename, label, source_image, question, choice,
                   #   fill_ratio, source (benchmark|upload), should_accept,
                   #   cnn_confidence (populated post-training for error analysis)
```

### 4.4 Train / validation split

Split by **source image**, not by individual bubble. All 375 ROIs from a given scan stay in the same partition. 80% of scans → train, 20% → validation. This prevents the model from memorizing scan-level lighting or focus patterns.

### 4.5 Augmentation (train set only)

| Transform | Range | Rationale |
|---|---|---|
| Random brightness/contrast | ±20% | Phone lighting variation |
| Gaussian noise | σ ≤ 5 | Sensor and JPEG compression noise |
| Horizontal flip | 30% | Bubble circles are symmetric; reduced from 50% to avoid layout bias |
| Small rotation | ±5° | Residual warp misalignment (do not increase; soft_crop corrects larger angles upstream) |
| Mild elastic distortion | very slight | Paper curvature in close-angle phone captures |

No vertical flip (bubble-row direction carries spatial meaning).

### 4.6 Class imbalance

Empty outnumbers filled roughly 4:1 (4 empty choices per answered question). `BCEWithLogitsLoss` with `pos_weight = 4.0` corrects this without resampling.

---

## 5. CNN Architecture

### 5.1 BubbleCNN

```
Input:  (1, 36, 36)  — grayscale, normalized to [0, 1]

Conv2d(1→16,  3×3, padding=1) + BatchNorm2d(16)  + ReLU  →  (16, 36, 36)
MaxPool2d(2×2)                                              →  (16, 18, 18)
Conv2d(16→32, 3×3, padding=1) + BatchNorm2d(32)  + ReLU  →  (32, 18, 18)
MaxPool2d(2×2)                                              →  (32,  9,  9)
Conv2d(32→64, 3×3, padding=1) + BatchNorm2d(64)  + ReLU  →  (64,  9,  9)
AdaptiveAvgPool2d(1×1)                                     →  (64,  1,  1)
Linear(64 → 1)                                             →  logit
                                                               ↓ sigmoid → P(filled)
```

~26 K parameters. No dropout (BatchNorm provides regularization; dataset is small). `AdaptiveAvgPool2d` avoids flatten sensitivity to input size variation. Saved as `omr-service/cnn/bubble_cnn.pt` (~104 KB).

### 5.2 Training

- **Loss:** `BCEWithLogitsLoss(pos_weight=4.0)`
- **Optimizer:** Adam, `lr=1e-3`, weight decay `1e-4`
- **Epochs:** up to 80, with early stopping on validation loss (patience = 10)
- **Batch size:** 64
- **Checkpoint:** save best validation-loss model as `bubble_cnn.pt`

---

## 6. Inference Integration

### 6.1 Lazy-load singleton (`inference.py`)

```python
_model: BubbleCNN | None = None

def load_model() -> BubbleCNN:
    global _model
    if _model is None:
        path = Path(__file__).parent / "bubble_cnn.pt"
        m = BubbleCNN()
        m.load_state_dict(torch.load(path, map_location="cpu"))
        m.eval()
        _model = m
    return _model

def classify_gray_zone(roi_gray: np.ndarray) -> float:
    """Return P(filled) for a 36×36 grayscale ROI. Requires OMR_USE_CNN=true."""
    m = load_model()
    t = torch.from_numpy(roi_gray.astype(np.float32) / 255.0).unsqueeze(0).unsqueeze(0)
    with torch.no_grad():
        return float(torch.sigmoid(m(t)).item())
```

Model loads on first gray-zone call. Absent `bubble_cnn.pt` → `FileNotFoundError` at first gray-zone call, not at startup. Service operator must enable `OMR_USE_CNN=true` only after model is validated and placed.

### 6.2 `sample_all_bubbles_hybrid()` in `bubbles.py`

```python
def sample_all_bubbles_hybrid(img: np.ndarray, grid: np.ndarray) -> np.ndarray:
    use_cnn = os.getenv("OMR_USE_CNN", "false").lower() == "true"
    debug   = use_cnn and os.getenv("OMR_DEBUG_CNN", "false").lower() == "true"
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY) if img.ndim == 3 else img
    matrix = np.zeros((75, 5), dtype=np.float32)

    for q in range(75):
        for c in range(5):
            cx = int(round(grid[q, c, 0]))
            cy = int(round(grid[q, c, 1]))
            fill_ratio = compute_fill_ratio(gray, cx, cy, BUBBLE_SAMPLE_RADIUS)

            if use_cnn and GRAY_ZONE_LOW <= fill_ratio <= GRAY_ZONE_HIGH:
                roi = gray[max(0, cy - 18):min(gray.shape[0], cy + 18),
                           max(0, cx - 18):min(gray.shape[1], cx + 18)]
                # Center-pad to 36×36 preserves spatial alignment for edge-clamped bubbles
                if roi.shape != (36, 36):
                    padded = np.zeros((36, 36), dtype=np.uint8)
                    y_off = (36 - roi.shape[0]) // 2
                    x_off = (36 - roi.shape[1]) // 2
                    padded[y_off:y_off + roi.shape[0], x_off:x_off + roi.shape[1]] = roi
                    roi = padded
                cnn_prob    = classify_gray_zone(roi)
                final_score = cnn_prob
                zone = "gray"
            else:
                cnn_prob    = None
                final_score = fill_ratio
                zone = "low" if fill_ratio < GRAY_ZONE_LOW else "high"

            if debug:
                logger.debug(
                    "q%d c%d zone=%-4s fill_ratio=%.3f cnn_prob=%-5s final=%.3f",
                    q + 1, c, zone, fill_ratio,
                    f"{cnn_prob:.3f}" if cnn_prob is not None else "N/A",
                    final_score,
                )

            matrix[q, c] = final_score

    return matrix
```

`processor.py` change — one branch added, original call preserved:

```python
matrix = (
    sample_all_bubbles_hybrid(warped, grid)
    if os.getenv("OMR_USE_CNN", "false").lower() == "true"
    else sample_all_bubbles(warped, grid)
)
```

### 6.3 Debug mode

`OMR_DEBUG_CNN=true` (only active when `OMR_USE_CNN=true`) logs per-bubble:

- `fill_ratio` — raw heuristic measurement
- `cnn_prob` — CNN output, or `N/A` if heuristic handled it
- `final_score` — the value written to the matrix
- `zone` — `low` / `gray` / `high`

This provides the per-bubble decision trace needed for the capstone results chapter and for calibrating gray-zone boundaries post-deployment.

---

## 7. Evaluation

`evaluate.py` runs all three classifiers on the benchmark validation split and reports:

### 7.1 Primary comparison table

| Method | Overall acc | Gray-zone acc | Clear-case acc | F1 | AUC-ROC |
|---|---|---|---|---|---|
| Heuristic-only | baseline | weak | strong | — | — |
| CNN-only | — | strong | medium | — | — |
| Hybrid | target | strong | strong | — | — |
| Oracle CNN (gray zone only) | — | upper bound | — | — | insight |

The **oracle** row evaluates CNN performance only on the subset of bubbles that fall in the gray zone, establishing whether the CNN is genuinely learning ambiguous cases vs. averaging across the easy ones.

### 7.1.1 Gray-zone reduction rate

`evaluate.py` also reports the **percentage of bubbles that required CNN inference** across the validation set:

```
gray-zone reduction rate = (bubbles in gray zone) / (total bubbles) × 100
```

Expected outcome on well-calibrated thresholds: **5–15%** of bubbles invoke the CNN. A well-performing hybrid system is one where the heuristic resolves the vast majority of cases and the CNN is a targeted corrective layer — not a dominant path. This metric appears in the evaluation chapter as evidence that the system is efficient and that the heuristic is doing most of the work.

### 7.2 Condition breakdown

Each method is also evaluated per condition from `meta.csv`:

| Dimension | Values |
|---|---|
| Scan quality | `should_accept=1` vs `should_accept=0` |
| Lighting | `lighting=even` / `uneven` / `shadowed` |
| Fill condition | `fill=full` / `mixed` |
| Answer pattern | `hasBlanks`, `hasDoubles`, single-letter, mixed |

### 7.3 Threshold recommendation

`evaluate.py` also computes `GRAY_ZONE_LOW` and `GRAY_ZONE_HIGH` from the benchmark label distribution:

- Plots fill-ratio histograms for filled vs. empty bubbles
- Identifies the overlap region where both classes coexist
- Prints recommended constant values for `constants.py`
- Initial values are conservative priors derived from heuristic behavior; final thresholds are recomputed from empirical fill-ratio distribution separation in `evaluate.py` and are expected to shift inward after calibration.

---

## 8. Geometry Robustness (existing coverage)

The following geometry-robustness concerns raised during design review are already addressed by Phase 2 and do **not** require new work in this CNN spec:

- `soft_crop` action handles weak page contour (rectangularity below `PAGE_RECTANGULARITY_MIN`) by attempting a best-effort perspective warp from the best near-quad contour found.
- `FIDUCIAL_MIN_AREA` lowered from 4 000 to 2 800 px² canonical admits all four corner fiducials on real 3024×4032 captures (smallest observed: ~3 100 px²).
- Page-corner fallback supplies fiducials when primary detection returns fewer than 4 candidates.

The CNN work is scoped exclusively to bubble classification.

---

## 9. Constants Added to `constants.py`

```python
# ── CNN gray-zone thresholds ──────────────────────────────────────────
# Empirical from benchmark fill-ratio distribution (evaluate.py).
# Bubbles with fill_ratio < GRAY_ZONE_LOW are immediately classified
# as empty by the heuristic (no CNN). Bubbles with fill_ratio >
# GRAY_ZONE_HIGH are immediately classified as filled. Only bubbles
# in [GRAY_ZONE_LOW, GRAY_ZONE_HIGH] are passed to the CNN.
# Initial values are estimates; update from evaluate.py output before
# enabling OMR_USE_CNN=true in production.
GRAY_ZONE_LOW  = 0.10   # conservative prior; recompute from evaluate.py before production
GRAY_ZONE_HIGH = 0.50   # conservative prior; recompute from evaluate.py before production
```

---

## 10. Environment Variables

| Variable | Default | Effect |
|---|---|---|
| `OMR_USE_CNN` | `false` | Enable hybrid classifier (requires `bubble_cnn.pt` present) |
| `OMR_DEBUG_CNN` | `false` | Log per-bubble fill_ratio / cnn_prob / zone (only when USE_CNN=true) |
