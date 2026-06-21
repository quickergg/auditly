# CNN Bubble Classifier Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a hybrid CNN bubble classifier to the OMR service that augments the fill-ratio heuristic for gray-zone bubbles, fully gated behind `OMR_USE_CNN=true`.

**Architecture:** A `cnn/` package under `omr-service/` contains `BubbleCNN` (~26K params), a lazy-load inference singleton, and offline training/evaluation scripts. The existing `sample_all_bubbles()` is untouched; a new `sample_all_bubbles_hybrid()` replaces it in `processor.py` when `OMR_USE_CNN=true`. `answers.py` interface is unchanged.

**Tech Stack:** Python 3.12, PyTorch (CPU-only), OpenCV, NumPy, pytest. PyTorch is an optional dependency via `requirements-cnn.txt`; it is never imported at service startup.

**Spec:** `docs/superpowers/specs/2026-06-21-cnn-bubble-classifier-design.md`

---

## File Map

| File | Action | Responsibility |
|---|---|---|
| `omr-service/constants.py` | Modify | Add `GRAY_ZONE_LOW`, `GRAY_ZONE_HIGH` |
| `omr-service/cnn/__init__.py` | Create | Package init (empty) |
| `omr-service/cnn/model.py` | Create | `BubbleCNN` definition |
| `omr-service/cnn/inference.py` | Create | Lazy-load singleton; `classify_gray_zone()` |
| `omr-service/cnn/dataset.py` | Create | ROI extraction utils + `BubbleDataset` |
| `omr-service/cnn/export_dataset.py` | Create | Benchmark labels + pseudo-labels → `cnn_dataset/` |
| `omr-service/cnn/train.py` | Create | Training loop; saves `bubble_cnn.pt` |
| `omr-service/cnn/evaluate.py` | Create | Three-way + oracle evaluation |
| `omr-service/requirements-cnn.txt` | Create | PyTorch CPU + base requirements |
| `omr-service/bubbles.py` | Modify | Add `sample_all_bubbles_hybrid()` |
| `omr-service/processor.py` | Modify | Branch on `OMR_USE_CNN` at line 280 |
| `omr-service/tests/test_cnn_constants.py` | Create | Constant type/ordering tests |
| `omr-service/tests/test_cnn_model.py` | Create | Forward-pass shape + param count tests |
| `omr-service/tests/test_cnn_inference.py` | Create | Singleton + probability-range tests |
| `omr-service/tests/test_cnn_dataset.py` | Create | ROI extraction + manifest parsing tests |
| `omr-service/tests/test_cnn_hybrid.py` | Create | Hybrid sampler behavioral tests |

All `pytest` commands run from `omr-service/`.

---

### Task 1: Gray-zone constants

**Files:**
- Modify: `omr-service/constants.py` (after the `FILL_THRESHOLD` block, ~line 203)
- Create: `omr-service/tests/test_cnn_constants.py`

- [ ] **Step 1: Write the failing test**

Create `omr-service/tests/test_cnn_constants.py`:

```python
from constants import GRAY_ZONE_LOW, GRAY_ZONE_HIGH


class TestGrayZoneConstants:
    def test_gray_zone_low_is_float(self):
        assert isinstance(GRAY_ZONE_LOW, float)

    def test_gray_zone_high_is_float(self):
        assert isinstance(GRAY_ZONE_HIGH, float)

    def test_ordering(self):
        assert 0.0 < GRAY_ZONE_LOW < GRAY_ZONE_HIGH < 1.0
```

- [ ] **Step 2: Run test to verify it fails**

```
pytest tests/test_cnn_constants.py -v
```
Expected: `ImportError: cannot import name 'GRAY_ZONE_LOW' from 'constants'`

- [ ] **Step 3: Add constants to `constants.py`**

Insert after the `REL_DOMINANCE` block (around line 215):

```python
# ── CNN gray-zone thresholds ──────────────────────────────────────────
# Conservative priors; recompute from evaluate.py output before
# enabling OMR_USE_CNN=true in production. Bubbles whose fill_ratio
# falls in [GRAY_ZONE_LOW, GRAY_ZONE_HIGH] are passed to the CNN;
# all others are classified by the heuristic only.
GRAY_ZONE_LOW  = 0.10   # recompute from evaluate.py before production
GRAY_ZONE_HIGH = 0.50   # recompute from evaluate.py before production
```

- [ ] **Step 4: Run test to verify it passes**

```
pytest tests/test_cnn_constants.py -v
```
Expected: 3 tests PASS

- [ ] **Step 5: Commit**

```bash
git add omr-service/constants.py omr-service/tests/test_cnn_constants.py
git commit -m "feat(cnn): add GRAY_ZONE_LOW / GRAY_ZONE_HIGH constants"
```

---

### Task 2: BubbleCNN model

**Files:**
- Create: `omr-service/requirements-cnn.txt`
- Create: `omr-service/cnn/__init__.py`
- Create: `omr-service/cnn/model.py`
- Create: `omr-service/tests/test_cnn_model.py`

- [ ] **Step 1: Install PyTorch (CPU)**

Run from `omr-service/`:
```
pip install torch --index-url https://download.pytorch.org/whl/cpu
```
Verify: `python -c "import torch; print(torch.__version__)"` prints a version string.

- [ ] **Step 2: Create `requirements-cnn.txt`**

Create `omr-service/requirements-cnn.txt`:
```
-r requirements.txt
torch>=2.0.0
```

- [ ] **Step 3: Write the failing test**

Create `omr-service/tests/test_cnn_model.py`:

```python
import pytest

torch = pytest.importorskip("torch")
from cnn.model import BubbleCNN


class TestBubbleCNN:
    @pytest.fixture
    def model(self):
        return BubbleCNN()

    def test_output_shape_single(self, model):
        x = torch.zeros(1, 1, 36, 36)
        assert model(x).shape == (1, 1)

    def test_output_shape_batch(self, model):
        x = torch.zeros(8, 1, 36, 36)
        assert model(x).shape == (8, 1)

    def test_output_is_float32(self, model):
        x = torch.zeros(1, 1, 36, 36)
        assert model(x).dtype == torch.float32

    def test_sigmoid_in_unit_interval(self, model):
        x = torch.ones(1, 1, 36, 36)
        p = torch.sigmoid(model(x)).item()
        assert 0.0 <= p <= 1.0

    def test_parameter_count_under_50k(self, model):
        n = sum(p.numel() for p in model.parameters())
        assert n < 50_000, f"got {n} params"
```

- [ ] **Step 4: Run test to verify it fails**

```
pytest tests/test_cnn_model.py -v
```
Expected: `ModuleNotFoundError: No module named 'cnn'`

- [ ] **Step 5: Create `cnn/__init__.py` and `cnn/model.py`**

Create `omr-service/cnn/__init__.py` (empty file).

Create `omr-service/cnn/model.py`:

```python
import torch
import torch.nn as nn


class BubbleCNN(nn.Module):
    """
    Lightweight binary classifier for 36×36 grayscale bubble ROIs.

    Input:  (batch, 1, 36, 36) — grayscale normalized to [0, 1]
    Output: (batch, 1)         — raw logit; sigmoid → P(filled)

    ~26 K parameters. BatchNorm regularizes; AdaptiveAvgPool avoids
    flatten sensitivity to input size.
    """

    def __init__(self) -> None:
        super().__init__()
        self.features = nn.Sequential(
            nn.Conv2d(1, 16, kernel_size=3, padding=1),
            nn.BatchNorm2d(16),
            nn.ReLU(inplace=True),
            nn.MaxPool2d(2),                      # → (16, 18, 18)
            nn.Conv2d(16, 32, kernel_size=3, padding=1),
            nn.BatchNorm2d(32),
            nn.ReLU(inplace=True),
            nn.MaxPool2d(2),                      # → (32, 9, 9)
            nn.Conv2d(32, 64, kernel_size=3, padding=1),
            nn.BatchNorm2d(64),
            nn.ReLU(inplace=True),
            nn.AdaptiveAvgPool2d(1),              # → (64, 1, 1)
        )
        self.classifier = nn.Linear(64, 1)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.classifier(self.features(x).flatten(1))
```

- [ ] **Step 6: Run test to verify it passes**

```
pytest tests/test_cnn_model.py -v
```
Expected: 5 tests PASS

- [ ] **Step 7: Commit**

```bash
git add omr-service/cnn/__init__.py omr-service/cnn/model.py omr-service/requirements-cnn.txt omr-service/tests/test_cnn_model.py
git commit -m "feat(cnn): add BubbleCNN model and requirements-cnn.txt"
```

---

### Task 3: Inference singleton

**Files:**
- Create: `omr-service/cnn/inference.py`
- Create: `omr-service/tests/test_cnn_inference.py`

- [ ] **Step 1: Write the failing test**

Create `omr-service/tests/test_cnn_inference.py`:

```python
import numpy as np
import pytest

torch = pytest.importorskip("torch")
from cnn.model import BubbleCNN
from cnn.inference import classify_gray_zone, _set_model_for_testing, _reset_model_for_testing


@pytest.fixture(autouse=True)
def inject_model():
    m = BubbleCNN()
    m.eval()
    _set_model_for_testing(m)
    yield
    _reset_model_for_testing()


class TestClassifyGrayZone:
    def test_returns_float(self):
        roi = np.zeros((36, 36), dtype=np.uint8)
        assert isinstance(classify_gray_zone(roi), float)

    def test_dark_roi_in_range(self):
        roi = np.zeros((36, 36), dtype=np.uint8)
        assert 0.0 <= classify_gray_zone(roi) <= 1.0

    def test_bright_roi_in_range(self):
        roi = np.full((36, 36), 255, dtype=np.uint8)
        assert 0.0 <= classify_gray_zone(roi) <= 1.0

    def test_edge_clamped_roi_padded_to_36x36(self):
        roi = np.zeros((20, 30), dtype=np.uint8)  # smaller than 36×36
        assert 0.0 <= classify_gray_zone(roi) <= 1.0
```

- [ ] **Step 2: Run test to verify it fails**

```
pytest tests/test_cnn_inference.py -v
```
Expected: `ModuleNotFoundError: No module named 'cnn.inference'`

- [ ] **Step 3: Create `cnn/inference.py`**

Create `omr-service/cnn/inference.py`:

```python
import logging
from pathlib import Path

import numpy as np

logger = logging.getLogger("omr.cnn")

_model = None  # singleton; loaded on first gray-zone call


def load_model(model_path: str | None = None):
    """Load BubbleCNN from disk on first call and cache it.

    Raises RuntimeError if torch is not installed.
    Raises FileNotFoundError if bubble_cnn.pt is absent.
    """
    global _model
    if _model is None:
        try:
            import torch
            from .model import BubbleCNN
        except ImportError as e:
            raise RuntimeError(
                "OMR CNN requires torch. "
                "Install: pip install torch --index-url https://download.pytorch.org/whl/cpu"
            ) from e
        path = Path(model_path) if model_path else Path(__file__).parent / "bubble_cnn.pt"
        m = BubbleCNN()
        m.load_state_dict(torch.load(str(path), map_location="cpu", weights_only=True))
        m.eval()
        _model = m
        logger.info("[cnn] model loaded from %s", path)
    return _model


def classify_gray_zone(roi_gray: np.ndarray) -> float:
    """Return P(filled) for a grayscale bubble ROI.

    Args:
        roi_gray: uint8 array, nominally 36×36.
                  Smaller arrays (edge-clamped) are center-padded.

    Returns:
        float in [0.0, 1.0]
    """
    import torch

    h, w = roi_gray.shape[:2]
    if h != 36 or w != 36:
        padded = np.zeros((36, 36), dtype=np.uint8)
        y_off = (36 - h) // 2
        x_off = (36 - w) // 2
        padded[y_off:y_off + h, x_off:x_off + w] = roi_gray
        roi_gray = padded

    t = torch.from_numpy(roi_gray.astype(np.float32) / 255.0).unsqueeze(0).unsqueeze(0)
    with torch.no_grad():
        return float(torch.sigmoid(load_model()(t)).item())


# ── Test helpers (never call in production code) ──────────────────────────────

def _set_model_for_testing(model) -> None:
    global _model
    _model = model


def _reset_model_for_testing() -> None:
    global _model
    _model = None
```

- [ ] **Step 4: Run test to verify it passes**

```
pytest tests/test_cnn_inference.py -v
```
Expected: 4 tests PASS

- [ ] **Step 5: Commit**

```bash
git add omr-service/cnn/inference.py omr-service/tests/test_cnn_inference.py
git commit -m "feat(cnn): add lazy-load inference singleton"
```

---

### Task 4: Hybrid bubble sampler + processor.py integration

**Files:**
- Modify: `omr-service/bubbles.py` (append to bottom)
- Modify: `omr-service/processor.py` (lines 20 and 278–280)
- Create: `omr-service/tests/test_cnn_hybrid.py`

- [ ] **Step 1: Write the failing test**

Create `omr-service/tests/test_cnn_hybrid.py`:

```python
import os
import numpy as np
import cv2
import pytest
from unittest.mock import patch

from constants import (
    CANONICAL_W, CANONICAL_H, BUBBLE_SAMPLE_RADIUS,
    FILL_THRESHOLD, GRAY_ZONE_LOW, GRAY_ZONE_HIGH,
)


def _blank():
    return np.ones((CANONICAL_H, CANONICAL_W, 3), dtype=np.uint8) * 255


def _grid():
    grid = np.zeros((75, 5, 2), dtype=np.float32)
    for page_col in range(3):
        base_x = 300 + page_col * 800
        for row in range(25):
            q = page_col * 25 + row
            cy = 600 + row * 100
            for choice in range(5):
                grid[q, choice] = (base_x + choice * 70, cy)
    return grid


class TestSampleAllBubblesHybrid:
    def test_flag_false_matches_heuristic(self):
        from bubbles import sample_all_bubbles, sample_all_bubbles_hybrid
        img, grid = _blank(), _grid()
        m1 = sample_all_bubbles(img, grid)
        with patch.dict(os.environ, {"OMR_USE_CNN": "false"}):
            m2 = sample_all_bubbles_hybrid(img, grid)
        np.testing.assert_array_equal(m1, m2)

    def test_cnn_not_called_on_blank_sheet(self):
        from bubbles import sample_all_bubbles_hybrid
        img, grid = _blank(), _grid()
        with patch.dict(os.environ, {"OMR_USE_CNN": "true"}):
            with patch("cnn.inference.classify_gray_zone") as mock_cnn:
                sample_all_bubbles_hybrid(img, grid)
        mock_cnn.assert_not_called()

    def test_gray_zone_bubble_uses_cnn_output(self):
        from bubbles import sample_all_bubbles_hybrid
        img, grid = _blank(), _grid()
        gray_val = (GRAY_ZONE_LOW + GRAY_ZONE_HIGH) / 2  # 0.30
        cnn_output = 0.85

        def fake_fill(gray, cx, cy, radius):
            g = grid
            if abs(cx - int(g[0, 0, 0])) < 5 and abs(cy - int(g[0, 0, 1])) < 5:
                return gray_val
            return 0.01

        with patch.dict(os.environ, {"OMR_USE_CNN": "true"}):
            with patch("bubbles.compute_fill_ratio", side_effect=fake_fill):
                with patch("cnn.inference.classify_gray_zone", return_value=cnn_output):
                    matrix = sample_all_bubbles_hybrid(img, grid)

        assert abs(matrix[0, 0] - cnn_output) < 1e-6

    def test_output_shape(self):
        from bubbles import sample_all_bubbles_hybrid
        img, grid = _blank(), _grid()
        with patch.dict(os.environ, {"OMR_USE_CNN": "false"}):
            m = sample_all_bubbles_hybrid(img, grid)
        assert m.shape == (75, 5)
        assert m.dtype == np.float32
```

- [ ] **Step 2: Run test to verify it fails**

```
pytest tests/test_cnn_hybrid.py -v
```
Expected: `ImportError: cannot import name 'sample_all_bubbles_hybrid' from 'bubbles'`

- [ ] **Step 3: Append `sample_all_bubbles_hybrid()` to `bubbles.py`**

Add to the **bottom** of `omr-service/bubbles.py`:

```python
import logging as _logging
import os as _os

_cnn_logger = _logging.getLogger("omr.cnn")


def sample_all_bubbles_hybrid(img: np.ndarray, grid: np.ndarray) -> np.ndarray:
    """Hybrid sampler: heuristic for clear cases, CNN for gray zone only.

    When OMR_USE_CNN=false (default), identical to sample_all_bubbles().
    When OMR_USE_CNN=true, bubbles with fill_ratio in [GRAY_ZONE_LOW,
    GRAY_ZONE_HIGH] are classified by the CNN (P(filled) replaces
    fill_ratio in the returned matrix). fill_ratio and cnn_prob are
    kept as separate variables — fill_ratio is never overwritten.

    Set OMR_DEBUG_CNN=true (with OMR_USE_CNN=true) to log per-bubble
    fill_ratio / cnn_prob / zone for calibration and results analysis.
    """
    from constants import GRAY_ZONE_LOW, GRAY_ZONE_HIGH

    use_cnn = _os.getenv("OMR_USE_CNN", "false").lower() == "true"
    debug   = use_cnn and _os.getenv("OMR_DEBUG_CNN", "false").lower() == "true"
    gray    = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY) if img.ndim == 3 else img
    matrix  = np.zeros((75, 5), dtype=np.float32)

    for q in range(75):
        for c in range(5):
            cx = int(round(grid[q, c, 0]))
            cy = int(round(grid[q, c, 1]))
            fill_ratio = compute_fill_ratio(gray, cx, cy, BUBBLE_SAMPLE_RADIUS)

            if use_cnn and GRAY_ZONE_LOW <= fill_ratio <= GRAY_ZONE_HIGH:
                roi = gray[
                    max(0, cy - 18):min(gray.shape[0], cy + 18),
                    max(0, cx - 18):min(gray.shape[1], cx + 18),
                ]
                if roi.shape != (36, 36):
                    padded = np.zeros((36, 36), dtype=np.uint8)
                    y_off = (36 - roi.shape[0]) // 2
                    x_off = (36 - roi.shape[1]) // 2
                    padded[y_off:y_off + roi.shape[0], x_off:x_off + roi.shape[1]] = roi
                    roi = padded
                from cnn.inference import classify_gray_zone
                cnn_prob    = classify_gray_zone(roi)
                final_score = cnn_prob
                zone        = "gray"
            else:
                cnn_prob    = None
                final_score = fill_ratio
                zone        = "low" if fill_ratio < GRAY_ZONE_LOW else "high"

            if debug:
                _cnn_logger.debug(
                    "q%d c%d zone=%-4s fill_ratio=%.3f cnn_prob=%-5s final=%.3f",
                    q + 1, c, zone, fill_ratio,
                    f"{cnn_prob:.3f}" if cnn_prob is not None else "N/A",
                    final_score,
                )

            matrix[q, c] = final_score

    return matrix
```

- [ ] **Step 4: Update `processor.py`**

**Change 1** — line 20, update import:
```python
# Before:
from bubbles import sample_all_bubbles

# After:
from bubbles import sample_all_bubbles, sample_all_bubbles_hybrid
```

**Change 2** — replace the call at line 280 (inside `if column_centers is not None:`):
```python
# Before:
matrix = sample_all_bubbles(gray, grid)

# After:
_use_cnn = os.environ.get("OMR_USE_CNN", "false").lower() == "true"
matrix = (
    sample_all_bubbles_hybrid(gray, grid)
    if _use_cnn
    else sample_all_bubbles(gray, grid)
)
```

- [ ] **Step 5: Run tests**

```
pytest tests/test_cnn_hybrid.py tests/test_bubbles.py -v
```
Expected: all PASS (4 new + 5 original)

- [ ] **Step 6: Run full test suite**

```
pytest -v
```
Expected: all existing tests PASS

- [ ] **Step 7: Commit**

```bash
git add omr-service/bubbles.py omr-service/processor.py omr-service/tests/test_cnn_hybrid.py
git commit -m "feat(cnn): add sample_all_bubbles_hybrid + processor branch on OMR_USE_CNN"
```

---

### Task 5: Dataset utilities

**Files:**
- Create: `omr-service/cnn/dataset.py`
- Create: `omr-service/tests/test_cnn_dataset.py`

- [ ] **Step 1: Write the failing test**

Create `omr-service/tests/test_cnn_dataset.py`:

```python
import numpy as np
import pytest

torch = pytest.importorskip("torch")
from cnn.dataset import extract_roi, parse_manifest_row, labels_from_answer_str


class TestExtractRoi:
    def test_center_bubble_shape(self):
        gray = np.zeros((200, 200), dtype=np.uint8)
        assert extract_roi(gray, cx=100, cy=100).shape == (36, 36)

    def test_edge_bubble_padded_to_36x36(self):
        gray = np.zeros((200, 200), dtype=np.uint8)
        assert extract_roi(gray, cx=5, cy=100).shape == (36, 36)

    def test_dtype_preserved(self):
        gray = np.zeros((200, 200), dtype=np.uint8)
        assert extract_roi(gray, cx=100, cy=100).dtype == np.uint8

    def test_center_pixel_preserved(self):
        gray = np.zeros((200, 200), dtype=np.uint8)
        gray[100, 100] = 200
        roi = extract_roi(gray, cx=100, cy=100)
        assert roi[17:19, 17:19].max() == 200


class TestParseManifestRow:
    def test_should_accept_true(self):
        row = {"filename": "IMG.jpg", "should_accept": "1",
               "answers": "A" * 75, "conditions": "", "notes": ""}
        assert parse_manifest_row(row)["should_accept"] is True

    def test_should_accept_false(self):
        row = {"filename": "IMG.jpg", "should_accept": "0",
               "answers": "A" * 75, "conditions": "", "notes": ""}
        assert parse_manifest_row(row)["should_accept"] is False


class TestLabelsFromAnswerStr:
    def test_length(self):
        assert len(labels_from_answer_str("A" * 75)) == 75

    def test_filled_choice_labeled_filled(self):
        labels = labels_from_answer_str("A" + "B" * 74)
        row0 = dict(labels[0])  # {choice_idx: label}
        assert row0[0] == "filled"
        assert row0[1] == "empty"

    def test_blank_all_empty(self):
        labels = labels_from_answer_str("_" + "B" * 74)
        assert all(lbl == "empty" for lbl, _ in labels[0])

    def test_double_mark_excluded(self):
        labels = labels_from_answer_str("X" + "B" * 74)
        assert labels[0] is None

    def test_invalid_char_raises(self):
        with pytest.raises(ValueError):
            labels_from_answer_str("Z" + "A" * 74)
```

- [ ] **Step 2: Run test to verify it fails**

```
pytest tests/test_cnn_dataset.py -v
```
Expected: `ModuleNotFoundError: No module named 'cnn.dataset'`

- [ ] **Step 3: Create `cnn/dataset.py`**

Create `omr-service/cnn/dataset.py`:

```python
"""
Dataset utilities for CNN bubble classifier training.

Public API:
  extract_roi(gray, cx, cy, radius=18) -> np.ndarray  (36×36 center-padded)
  parse_manifest_row(row: dict) -> dict
  labels_from_answer_str(answers: str) -> list[list | None]
  load_manifest(path: Path) -> list[dict]
  BubbleDataset(dataset_dir: Path)  — PyTorch Dataset
"""
import csv
from pathlib import Path

import cv2
import numpy as np

CHOICES = ["A", "B", "C", "D", "E"]


def extract_roi(gray: np.ndarray, cx: int, cy: int, radius: int = 18) -> np.ndarray:
    """Extract and center-pad a (radius*2) × (radius*2) ROI from *gray*.

    Uses the same sampling region as compute_fill_ratio() so the CNN sees
    identical pixels to the heuristic. Edge-clamped ROIs are center-padded
    with zeros to preserve spatial alignment.
    """
    d = radius * 2
    y1 = max(0, cy - radius)
    y2 = min(gray.shape[0], cy + radius)
    x1 = max(0, cx - radius)
    x2 = min(gray.shape[1], cx + radius)
    patch = gray[y1:y2, x1:x2]
    if patch.shape == (d, d):
        return patch.copy()
    padded = np.zeros((d, d), dtype=np.uint8)
    y_off = (d - patch.shape[0]) // 2
    x_off = (d - patch.shape[1]) // 2
    padded[y_off:y_off + patch.shape[0], x_off:x_off + patch.shape[1]] = patch
    return padded


def parse_manifest_row(row: dict) -> dict:
    """Convert a raw manifest.csv DictReader row to typed fields."""
    return {
        "filename":      row["filename"].strip(),
        "should_accept": row["should_accept"].strip() == "1",
        "answers":       row["answers"].strip(),
        "conditions":    row.get("conditions", ""),
        "notes":         row.get("notes", ""),
    }


def labels_from_answer_str(answers: str) -> list[list | None]:
    """Convert 75-char answer string to per-question label lists.

    Returns a list of 75 elements, each either:
      - list of (label, choice_idx) for all 5 choices, or
      - None for double-marked questions ('X') → exclude from dataset

    'filled' labels the chosen answer; 'empty' labels the other 4.
    Blank ('_') makes all 5 choices 'empty'.
    """
    if len(answers) != 75:
        raise ValueError(f"answer string must be 75 chars, got {len(answers)}")
    result: list[list | None] = []
    for char in answers:
        if char == "X":
            result.append(None)
        elif char == "_":
            result.append([("empty", i) for i in range(5)])
        elif char in CHOICES:
            fi = CHOICES.index(char)
            result.append([("filled" if i == fi else "empty", i) for i in range(5)])
        else:
            raise ValueError(f"unknown answer character: {char!r}")
    return result


def load_manifest(manifest_path: Path) -> list[dict]:
    """Load and parse all rows from manifest.csv."""
    rows = []
    with open(manifest_path, newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            if row.get("filename", "").strip():
                rows.append(parse_manifest_row(row))
    return rows


class BubbleDataset:
    """PyTorch-compatible dataset loading 36×36 PNGs from cnn_dataset/.

    Expects the layout produced by export_dataset.py:
        cnn_dataset/filled/*.png
        cnn_dataset/empty/*.png

    samples: list of (Path, int) where int is 1=filled, 0=empty.
    """

    def __init__(self, dataset_dir: Path) -> None:
        import torch
        self._torch = torch
        self.samples: list[tuple[Path, int]] = []
        for label_name, label_idx in [("filled", 1), ("empty", 0)]:
            subdir = dataset_dir / label_name
            if subdir.exists():
                for p in sorted(subdir.glob("*.png")):
                    self.samples.append((p, label_idx))

    def __len__(self) -> int:
        return len(self.samples)

    def __getitem__(self, idx: int):
        path, label = self.samples[idx]
        img = cv2.imread(str(path), cv2.IMREAD_GRAYSCALE)
        if img is None:
            raise FileNotFoundError(f"Cannot read ROI: {path}")
        tensor = self._torch.from_numpy(img.astype(np.float32) / 255.0).unsqueeze(0)
        return tensor, self._torch.tensor(float(label))
```

- [ ] **Step 4: Run test to verify it passes**

```
pytest tests/test_cnn_dataset.py -v
```
Expected: all tests PASS

- [ ] **Step 5: Commit**

```bash
git add omr-service/cnn/dataset.py omr-service/tests/test_cnn_dataset.py
git commit -m "feat(cnn): add dataset utilities and BubbleDataset"
```

---

### Task 6: Export dataset script

**Files:**
- Create: `omr-service/cnn/export_dataset.py`

- [ ] **Step 1: Create `cnn/export_dataset.py`**

Create `omr-service/cnn/export_dataset.py`:

```python
"""
Export bubble ROIs from benchmark_dataset and production uploads.

Usage (from omr-service/):
    python -m cnn.export_dataset [options]

Options:
    --benchmark-dir   default: benchmark_dataset
    --uploads-dir     default: ../uploads
    --output-dir      default: cnn_dataset
    --pseudo-empty    Fill ratio below this → pseudo-label empty (default: 0.08)
    --pseudo-filled   Fill ratio above this → pseudo-label filled (default: 0.55)
    --dry-run         Process first benchmark scan only, print stats, exit
"""
import argparse
import csv
import sys
from pathlib import Path

import cv2
import numpy as np


def _pipeline_to_grid(img_path: Path):
    """Run the OMR pipeline to build_bubble_grid(). Returns (gray, grid) or None."""
    data = img_path.read_bytes()
    arr = np.frombuffer(data, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        return None

    from page_detect import detect_page, crop_to_page_bbox
    from fiducial import detect_fiducials_with_fallback, warp_to_canonical
    from normalize import flat_field
    from grid import detect_row_anchors, detect_column_centers, build_bubble_grid

    page = detect_page(img)
    if page.action == "reject":
        return None
    img_for_fid = crop_to_page_bbox(img, page.corners) if page.action in ("crop", "soft_crop") else img

    fiducials = detect_fiducials_with_fallback(img_for_fid)
    if fiducials is None:
        return None

    warped = warp_to_canonical(img_for_fid, fiducials)
    flat = flat_field(warped)
    gray = cv2.cvtColor(flat, cv2.COLOR_BGR2GRAY)

    det = detect_row_anchors(gray)
    if det.anchors is None:
        return None

    col_centers = detect_column_centers(flat, det.anchors)
    if col_centers is None:
        return None

    return gray, build_bubble_grid(det.anchors, col_centers)


def _write_roi(roi: np.ndarray, out_path: Path) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(out_path), roi)


def export_benchmark(benchmark_dir: Path, output_dir: Path, dry_run: bool = False) -> list[dict]:
    from .dataset import extract_roi, load_manifest, labels_from_answer_str, CHOICES
    from bubbles import compute_fill_ratio
    from constants import BUBBLE_SAMPLE_RADIUS

    rows = load_manifest(benchmark_dir / "manifest.csv")
    if dry_run:
        rows = rows[:1]

    meta, n_filled, n_empty, n_skip = [], 0, 0, 0
    for row in rows:
        img_path = benchmark_dir / row["filename"]
        if not img_path.exists():
            print(f"  SKIP (not found): {row['filename']}")
            n_skip += 1
            continue
        result = _pipeline_to_grid(img_path)
        if result is None:
            print(f"  SKIP (pipeline failed): {row['filename']}")
            n_skip += 1
            continue
        gray, grid = result
        per_q = labels_from_answer_str(row["answers"])
        for q_idx, q_labels in enumerate(per_q):
            if q_labels is None:
                continue
            for label, ci in q_labels:
                cx = int(round(grid[q_idx, ci, 0]))
                cy = int(round(grid[q_idx, ci, 1]))
                fr = compute_fill_ratio(gray, cx, cy, BUBBLE_SAMPLE_RADIUS)
                roi = extract_roi(gray, cx, cy)
                stem = Path(row["filename"]).stem
                fname = f"{stem}_q{q_idx+1:02d}_{CHOICES[ci]}.png"
                _write_roi(roi, output_dir / label / fname)
                meta.append({"filename": fname, "label": label,
                              "source_image": row["filename"],
                              "question": q_idx + 1, "choice": CHOICES[ci],
                              "fill_ratio": round(fr, 4), "source": "benchmark",
                              "should_accept": int(row["should_accept"]),
                              "cnn_confidence": ""})
                if label == "filled":
                    n_filled += 1
                else:
                    n_empty += 1
    print(f"Benchmark: {n_filled} filled, {n_empty} empty, {n_skip} scans skipped")
    return meta


def export_pseudo_labels(
    uploads_dir: Path,
    output_dir: Path,
    pseudo_empty: float = 0.08,
    pseudo_filled: float = 0.55,
    dry_run: bool = False,
) -> list[dict]:
    from .dataset import extract_roi, CHOICES
    from bubbles import compute_fill_ratio
    from constants import BUBBLE_SAMPLE_RADIUS

    if not uploads_dir.exists():
        print("uploads/ not found — skipping pseudo-labels")
        return []

    images = sorted(uploads_dir.rglob("*.jpg")) + sorted(uploads_dir.rglob("*.JPG"))
    if dry_run:
        images = images[:2]

    meta, n_filled, n_empty, n_skip = [], 0, 0, 0
    for img_path in images:
        result = _pipeline_to_grid(img_path)
        if result is None:
            n_skip += 1
            continue
        gray, grid = result
        for q_idx in range(75):
            row_fills = [
                compute_fill_ratio(
                    gray, int(round(grid[q_idx, c, 0])),
                    int(round(grid[q_idx, c, 1])), BUBBLE_SAMPLE_RADIUS
                )
                for c in range(5)
            ]
            # Neighbor-consistency: skip rows with multiple confident-filled choices
            if sum(1 for fr in row_fills if fr > pseudo_filled) > 1:
                continue
            for ci, fr in enumerate(row_fills):
                if fr < pseudo_empty:
                    label = "empty"
                elif fr > pseudo_filled:
                    label = "filled"
                else:
                    continue  # gray zone — excluded from pseudo-labels
                cx = int(round(grid[q_idx, ci, 0]))
                cy = int(round(grid[q_idx, ci, 1]))
                roi = extract_roi(gray, cx, cy)
                fname = f"pseudo_{img_path.stem}_q{q_idx+1:02d}_{CHOICES[ci]}.png"
                _write_roi(roi, output_dir / label / fname)
                meta.append({"filename": fname, "label": label,
                              "source_image": img_path.name,
                              "question": q_idx + 1, "choice": CHOICES[ci],
                              "fill_ratio": round(fr, 4), "source": "upload",
                              "should_accept": "", "cnn_confidence": ""})
                if label == "filled":
                    n_filled += 1
                else:
                    n_empty += 1
    print(f"Pseudo-labels: {n_filled} filled, {n_empty} empty, {n_skip} images skipped")
    return meta


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--benchmark-dir",  default="benchmark_dataset")
    parser.add_argument("--uploads-dir",    default="../uploads")
    parser.add_argument("--output-dir",     default="cnn_dataset")
    parser.add_argument("--pseudo-empty",   type=float, default=0.08)
    parser.add_argument("--pseudo-filled",  type=float, default=0.55)
    parser.add_argument("--dry-run",        action="store_true")
    args = parser.parse_args()

    out = Path(args.output_dir)
    out.mkdir(parents=True, exist_ok=True)

    meta  = export_benchmark(Path(args.benchmark_dir), out, args.dry_run)
    meta += export_pseudo_labels(Path(args.uploads_dir), out,
                                  args.pseudo_empty, args.pseudo_filled, args.dry_run)

    fields = ["filename","label","source_image","question","choice",
              "fill_ratio","source","should_accept","cnn_confidence"]
    with open(out / "meta.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=fields)
        w.writeheader()
        w.writerows(meta)
    print(f"meta.csv: {len(meta)} rows → {out / 'meta.csv'}")


if __name__ == "__main__":
    main()
```

- [ ] **Step 2: Smoke-test**

Run from `omr-service/`:
```
python -m cnn.export_dataset --dry-run
```
Expected: processes 1 benchmark scan, prints counts, writes `cnn_dataset/meta.csv`. No exceptions.

- [ ] **Step 3: Commit**

```bash
git add omr-service/cnn/export_dataset.py
git commit -m "feat(cnn): add export_dataset script (benchmark + pseudo-labels)"
```

---

### Task 7: Training pipeline

**Files:**
- Create: `omr-service/cnn/train.py`

- [ ] **Step 1: Create `cnn/train.py`**

Create `omr-service/cnn/train.py`:

```python
"""
Train BubbleCNN on cnn_dataset/.

Usage (from omr-service/):
    python -m cnn.train
    python -m cnn.train --epochs 80 --output cnn/bubble_cnn.pt
    python -m cnn.train --smoke-test   # 1 epoch on synthetic data

Options:
    --dataset-dir   default: cnn_dataset
    --epochs        default: 80
    --patience      default: 10
    --batch-size    default: 64
    --lr            default: 1e-3
    --output        default: cnn/bubble_cnn.pt
    --smoke-test    train 1 epoch on 128 synthetic samples and exit
"""
import argparse
import math
import random
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
from torch.utils.data import DataLoader, Subset, random_split


# ── Augmentation ──────────────────────────────────────────────────────────────

def _augment(img: torch.Tensor) -> torch.Tensor:
    """Random augmentation for a single (1, 36, 36) float32 tensor."""
    # Brightness / contrast ±20%
    alpha = 1.0 + random.uniform(-0.2, 0.2)
    beta  = random.uniform(-0.1, 0.1)
    img = torch.clamp(img * alpha + beta, 0.0, 1.0)
    # Gaussian noise σ ≤ 5/255
    img = torch.clamp(img + torch.randn_like(img) * (5.0 / 255.0), 0.0, 1.0)
    # Horizontal flip (30%)
    if random.random() < 0.30:
        img = img.flip(-1)
    # Rotation ±5° via affine grid
    angle = random.uniform(-5, 5) * math.pi / 180
    cos_a, sin_a = math.cos(angle), math.sin(angle)
    theta = torch.tensor([[cos_a, -sin_a, 0.0], [sin_a, cos_a, 0.0]],
                          dtype=torch.float32).unsqueeze(0)
    grid = torch.nn.functional.affine_grid(theta, img.unsqueeze(0).shape, align_corners=False)
    img = torch.nn.functional.grid_sample(img.unsqueeze(0), grid,
                                           align_corners=False).squeeze(0)
    return img


# ── Dataset split ─────────────────────────────────────────────────────────────

def _scan_groups(dataset) -> dict[str, list[int]]:
    groups: dict[str, list[int]] = {}
    for idx, (path, _) in enumerate(dataset.samples):
        stem = path.stem.rsplit("_q", 1)[0]
        groups.setdefault(stem, []).append(idx)
    return groups


def scan_level_split(dataset, val_frac: float = 0.20, seed: int = 42):
    """Split by source image to prevent scan-level data leakage."""
    groups = _scan_groups(dataset)
    names  = sorted(groups.keys())
    rng    = random.Random(seed)
    rng.shuffle(names)
    n_val  = max(1, int(len(names) * val_frac))
    val_set = set(names[:n_val])
    train_idx, val_idx = [], []
    for name, idxs in groups.items():
        (val_idx if name in val_set else train_idx).extend(idxs)
    return Subset(dataset, train_idx), Subset(dataset, val_idx)


# ── Synthetic dataset (smoke-test only) ───────────────────────────────────────

class _SyntheticDataset:
    def __init__(self, n: int = 128):
        self.samples = [(Path(f"fake_{i}.png"), i % 2) for i in range(n)]

    def __len__(self):
        return len(self.samples)

    def __getitem__(self, idx):
        label = float(idx % 2)
        img = torch.full((1, 36, 36), 0.1 if label else 0.9)
        return img, torch.tensor(label)


# ── Training loop ─────────────────────────────────────────────────────────────

def train(
    dataset_dir: Path,
    output_path: Path,
    epochs: int = 80,
    patience: int = 10,
    batch_size: int = 64,
    lr: float = 1e-3,
    smoke_test: bool = False,
) -> None:
    from .model import BubbleCNN
    from .dataset import BubbleDataset

    if smoke_test:
        full = _SyntheticDataset(n=128)
        train_set, val_set = random_split(full, [100, 28])
        epochs = 1
        print("[smoke-test] 1 epoch on 128 synthetic samples")
    else:
        full = BubbleDataset(dataset_dir)
        if len(full) == 0:
            raise ValueError(f"No samples in {dataset_dir}. Run export_dataset.py first.")
        train_set, val_set = scan_level_split(full)
        print(f"Dataset: {len(full)} total ({len(train_set)} train / {len(val_set)} val)")

    n_filled = sum(1 for _, lbl in full.samples if lbl == 1)
    n_empty  = len(full) - n_filled
    pos_weight = torch.tensor([n_empty / max(n_filled, 1)], dtype=torch.float32)
    print(f"Class ratio: {n_empty} empty / {n_filled} filled → pos_weight={pos_weight.item():.2f}")

    train_loader = DataLoader(train_set, batch_size=batch_size, shuffle=True)
    val_loader   = DataLoader(val_set,   batch_size=batch_size, shuffle=False)

    model     = BubbleCNN()
    criterion = nn.BCEWithLogitsLoss(pos_weight=pos_weight)
    optimizer = torch.optim.Adam(model.parameters(), lr=lr, weight_decay=1e-4)

    best_val, patience_left = float("inf"), patience

    for epoch in range(1, epochs + 1):
        model.train()
        train_loss = 0.0
        for imgs, labels in train_loader:
            imgs = torch.stack([_augment(img) for img in imgs])
            optimizer.zero_grad()
            loss = criterion(model(imgs).squeeze(1), labels)
            loss.backward()
            optimizer.step()
            train_loss += loss.item() * len(imgs)
        train_loss /= max(len(train_set), 1)

        model.eval()
        val_loss = 0.0
        with torch.no_grad():
            for imgs, labels in val_loader:
                val_loss += criterion(model(imgs).squeeze(1), labels).item() * len(imgs)
        val_loss /= max(len(val_set), 1)

        print(f"Epoch {epoch:3d}/{epochs}  train={train_loss:.4f}  val={val_loss:.4f}")

        if val_loss < best_val:
            best_val, patience_left = val_loss, patience
            output_path.parent.mkdir(parents=True, exist_ok=True)
            torch.save(model.state_dict(), output_path)
            print(f"  → checkpoint saved (val={val_loss:.4f})")
        else:
            patience_left -= 1
            if patience_left <= 0:
                print(f"Early stopping at epoch {epoch}")
                break

    print(f"Done. Best val={best_val:.4f}. Model: {output_path}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dataset-dir", default="cnn_dataset")
    parser.add_argument("--epochs",      type=int,   default=80)
    parser.add_argument("--patience",    type=int,   default=10)
    parser.add_argument("--batch-size",  type=int,   default=64)
    parser.add_argument("--lr",          type=float, default=1e-3)
    parser.add_argument("--output",      default="cnn/bubble_cnn.pt")
    parser.add_argument("--smoke-test",  action="store_true")
    args = parser.parse_args()
    train(Path(args.dataset_dir), Path(args.output),
          args.epochs, args.patience, args.batch_size, args.lr, args.smoke_test)


if __name__ == "__main__":
    main()
```

- [ ] **Step 2: Smoke-test**

Run from `omr-service/`:
```
python -m cnn.train --smoke-test --output /tmp/test_bubble_cnn.pt
```
Expected: prints `[smoke-test]`, trains 1 epoch, saves weights. No exceptions.

- [ ] **Step 3: Commit**

```bash
git add omr-service/cnn/train.py
git commit -m "feat(cnn): add training pipeline with augmentation and early stopping"
```

---

### Task 8: Evaluation script

**Files:**
- Create: `omr-service/cnn/evaluate.py`

- [ ] **Step 1: Create `cnn/evaluate.py`**

Create `omr-service/cnn/evaluate.py`:

```python
"""
Evaluate heuristic-only, CNN-only, hybrid, and oracle-CNN classifiers.

Usage (from omr-service/):
    python -m cnn.evaluate
    python -m cnn.evaluate --model cnn/bubble_cnn.pt
    python -m cnn.evaluate --smoke-test   # 2 benchmark scans, untrained weights

Prints:
  - Three-way + oracle accuracy / precision / recall / F1 table
  - Gray-zone reduction rate (% of bubbles that needed CNN)
  - Recommended GRAY_ZONE_LOW / GRAY_ZONE_HIGH for constants.py
"""
import argparse
from pathlib import Path

import numpy as np
import torch


def _metrics(true_labels: list, pred_labels: list) -> dict:
    tp = sum(t == 1 and p == 1 for t, p in zip(true_labels, pred_labels))
    fp = sum(t == 0 and p == 1 for t, p in zip(true_labels, pred_labels))
    tn = sum(t == 0 and p == 0 for t, p in zip(true_labels, pred_labels))
    fn = sum(t == 1 and p == 0 for t, p in zip(true_labels, pred_labels))
    n  = len(true_labels)
    acc  = (tp + tn) / n if n else 0.0
    prec = tp / (tp + fp) if (tp + fp) else 0.0
    rec  = tp / (tp + fn) if (tp + fn) else 0.0
    f1   = 2 * prec * rec / (prec + rec) if (prec + rec) else 0.0
    return {"acc": acc, "prec": prec, "rec": rec, "f1": f1, "n": n}


def _row(name: str, m: dict) -> None:
    print(f"  {name:<26s}  acc={m['acc']:.3f}  prec={m['prec']:.3f}"
          f"  rec={m['rec']:.3f}  F1={m['f1']:.3f}  n={m['n']}")


def evaluate(
    benchmark_dir: Path,
    model_path: Path,
    fill_threshold: float = 0.30,
    gray_low: float = 0.10,
    gray_high: float = 0.50,
    cnn_threshold: float = 0.50,
    smoke_test: bool = False,
) -> None:
    from .model import BubbleCNN
    from .dataset import load_manifest, labels_from_answer_str, extract_roi
    from .export_dataset import _pipeline_to_grid
    from bubbles import compute_fill_ratio
    from constants import BUBBLE_SAMPLE_RADIUS

    model = BubbleCNN()
    if model_path.exists():
        model.load_state_dict(torch.load(str(model_path), map_location="cpu", weights_only=True))
        print(f"Model loaded: {model_path}")
    else:
        print(f"WARNING: {model_path} not found — CNN uses random (untrained) weights")
    model.eval()

    manifest = load_manifest(benchmark_dir / "manifest.csv")
    if smoke_test:
        manifest = manifest[:2]

    true_labels:  list[int]   = []
    fill_ratios:  list[float] = []
    cnn_probs:    list[float] = []

    for row in manifest:
        img_path = benchmark_dir / row["filename"]
        if not img_path.exists():
            continue
        result = _pipeline_to_grid(img_path)
        if result is None:
            continue
        gray, grid = result
        per_q = labels_from_answer_str(row["answers"])
        for q_idx, q_labels in enumerate(per_q):
            if q_labels is None:
                continue
            for label, ci in q_labels:
                cx = int(round(grid[q_idx, ci, 0]))
                cy = int(round(grid[q_idx, ci, 1]))
                fr  = compute_fill_ratio(gray, cx, cy, BUBBLE_SAMPLE_RADIUS)
                roi = extract_roi(gray, cx, cy)
                t   = torch.from_numpy(roi.astype(np.float32) / 255.0).unsqueeze(0).unsqueeze(0)
                with torch.no_grad():
                    prob = float(torch.sigmoid(model(t)).item())
                true_labels.append(1 if label == "filled" else 0)
                fill_ratios.append(fr)
                cnn_probs.append(prob)

    if not true_labels:
        print("No samples evaluated.")
        return

    heuristic = [1 if fr > fill_threshold else 0 for fr in fill_ratios]
    cnn_only  = [1 if p  > cnn_threshold  else 0 for p in cnn_probs]

    gray_mask = [gray_low <= fr <= gray_high for fr in fill_ratios]
    hybrid    = [
        (1 if cnn_probs[i] > cnn_threshold else 0) if gray_mask[i]
        else (1 if fill_ratios[i] > fill_threshold else 0)
        for i in range(len(true_labels))
    ]

    oracle_true = [t for t, g in zip(true_labels, gray_mask) if g]
    oracle_pred = [p for p, g in zip(cnn_only, gray_mask) if g]

    n_gray = sum(gray_mask)
    gray_rate = n_gray / len(true_labels) * 100

    print("\n" + "=" * 65)
    print("BUBBLE CLASSIFIER EVALUATION")
    print("=" * 65)
    print(f"Total bubbles  : {len(true_labels)}")
    print(f"Gray-zone      : {n_gray} ({gray_rate:.1f}%)  [target: 5–15%]")
    print()
    _row("Heuristic-only",     _metrics(true_labels, heuristic))
    _row("CNN-only",           _metrics(true_labels, cnn_only))
    _row("Hybrid",             _metrics(true_labels, hybrid))
    if oracle_true:
        _row("Oracle CNN (gray)", _metrics(oracle_true, oracle_pred))

    # ── Threshold recommendation ──────────────────────────────────────
    filled_fr = [fr for fr, lbl in zip(fill_ratios, true_labels) if lbl == 1]
    empty_fr  = [fr for fr, lbl in zip(fill_ratios, true_labels) if lbl == 0]
    if filled_fr and empty_fr:
        p5f  = float(np.percentile(filled_fr, 5))
        p95e = float(np.percentile(empty_fr, 95))
        print()
        print("Fill-ratio distribution:")
        print(f"  Filled — p5={p5f:.3f}  median={np.median(filled_fr):.3f}"
              f"  max={max(filled_fr):.3f}")
        print(f"  Empty  — min={min(empty_fr):.3f}  median={np.median(empty_fr):.3f}"
              f"  p95={p95e:.3f}")
        print()
        print("Paste into constants.py after training:")
        print(f"  GRAY_ZONE_LOW  = {p95e:.2f}   # 95th-pct of empty")
        print(f"  GRAY_ZONE_HIGH = {p5f:.2f}   # 5th-pct of filled")
    print("=" * 65)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--benchmark-dir",  default="benchmark_dataset")
    parser.add_argument("--model",          default="cnn/bubble_cnn.pt")
    parser.add_argument("--fill-threshold", type=float, default=0.30)
    parser.add_argument("--gray-low",       type=float, default=0.10)
    parser.add_argument("--gray-high",      type=float, default=0.50)
    parser.add_argument("--cnn-threshold",  type=float, default=0.50)
    parser.add_argument("--smoke-test",     action="store_true")
    args = parser.parse_args()
    evaluate(Path(args.benchmark_dir), Path(args.model),
             args.fill_threshold, args.gray_low, args.gray_high,
             args.cnn_threshold, args.smoke_test)


if __name__ == "__main__":
    main()
```

- [ ] **Step 2: Smoke-test**

Run from `omr-service/`:
```
python -m cnn.evaluate --smoke-test
```
Expected: evaluation table printed for 2 scans (or "No samples evaluated" if pipeline can't process them). No exceptions.

- [ ] **Step 3: Commit**

```bash
git add omr-service/cnn/evaluate.py
git commit -m "feat(cnn): add three-way + oracle evaluation with threshold recommendation"
```

---

## End-to-end training workflow

After all tasks complete, run the full pipeline:

```bash
# From omr-service/
# 1. Export dataset
python -m cnn.export_dataset

# 2. Train (runtime: ~5–20 min CPU depending on dataset size)
python -m cnn.train --output cnn/bubble_cnn.pt

# 3. Evaluate (prints recommended thresholds)
python -m cnn.evaluate --model cnn/bubble_cnn.pt

# 4. Update constants.py with recommended thresholds from step 3
# 5. Enable CNN in the service
export OMR_USE_CNN=true
# Optional debug logging
export OMR_DEBUG_CNN=true
```
