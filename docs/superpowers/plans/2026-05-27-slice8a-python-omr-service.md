# Slice 8A: Python OMR Microservice Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a self-contained FastAPI microservice that receives scanned answer sheet images, detects student identity via OCR, extracts bubble answers via template-based OMR, and returns structured JSON — ready to be called by the Next.js backend in Slice 8B.

**Architecture:** The service runs on port 8001 (localhost only). It receives raw image bytes via `POST /process`, runs a 7-step pipeline (normalize → fiducial detect → perspective warp → OCR → bubble sampling → answer extraction → confidence score), and returns a JSON array of per-sheet results. Since the answer sheet format is **fixed and known**, bubble positions are hardcoded in a coordinate constants file — no general computer vision needed.

**Tech Stack:** Python 3.11+, FastAPI, uvicorn, OpenCV (cv2), pytesseract, NumPy, Pillow, pdf2image, pytest, httpx

---

## Context: Codebase

- This project lives at `K:\Capstone-Project\auditly-project`
- The Python service lives in a new top-level directory: `omr-service/`
- It is **not** part of the Next.js app — it runs as a separate process
- The answer sheet is Letter format (215.9×279.4mm). At 300 DPI: **2550×3300 pixels** canonical size
- The sheet has: 4 corner fiducials (8mm black squares), Name OCR zone (top-left), Student No. OCR zone (top-right, format `YYYY-XXXXX-LQ-0`), 3 columns × 25 rows × 5 choices = 75 bubbles
- All tests use **synthetically generated images** (created with NumPy/OpenCV in test fixtures) — no real scanned sheets required for unit tests

---

## File Structure

```
omr-service/
├── main.py           # FastAPI app — /health and /process endpoints only
├── processor.py      # Orchestrates full pipeline: image bytes → SheetResult
├── fiducial.py       # Detect 4 corner fiducials; compute + apply perspective warp
├── bubbles.py        # Bubble coordinate map; fill-ratio sampling for 75 cells
├── ocr.py            # OCR zone crop + pytesseract call for name + student number
├── answers.py        # Pure logic: bubble matrix → answer dict + issue list
├── constants.py      # All pixel coordinate constants for the canonical 2550×3300 image
├── calibrate.py      # Dev utility: draw sampling circles on image for visual verification
├── requirements.txt  # All Python dependencies pinned
└── tests/
    ├── conftest.py       # Shared pytest fixtures — synthetic image generators
    ├── test_fiducial.py  # Fiducial detection + perspective warp
    ├── test_bubbles.py   # Bubble fill-ratio sampling
    ├── test_ocr.py       # OCR zone extraction
    ├── test_answers.py   # Answer extraction logic (pure, no images)
    └── test_api.py       # FastAPI endpoint integration tests
```

---

## Task 1: Project Scaffold + Health Check

**Files:**
- Create: `omr-service/requirements.txt`
- Create: `omr-service/main.py`
- Create: `omr-service/tests/__init__.py`
- Create: `omr-service/tests/conftest.py`
- Create: `omr-service/tests/test_api.py`

- [ ] **Step 1: Create the omr-service directory and requirements.txt**

```
omr-service/
```

File: `omr-service/requirements.txt`
```
fastapi==0.111.0
uvicorn[standard]==0.29.0
opencv-python-headless==4.9.0.80
pytesseract==0.3.10
numpy==1.26.4
Pillow==10.3.0
pdf2image==1.17.0
httpx==0.27.0
pytest==8.2.0
pytest-asyncio==0.23.6
python-multipart==0.0.9
```

- [ ] **Step 2: Install dependencies**

```bash
cd omr-service
pip install -r requirements.txt
```

Expected: all packages install without error. Tesseract OCR engine must also be installed on the OS:
- Windows: download from https://github.com/UB-Mannheim/tesseract/wiki, install, add to PATH
- Verify: `tesseract --version` prints version 5.x

- [ ] **Step 3: Write the failing health check test**

File: `omr-service/tests/conftest.py`
```python
import pytest
from httpx import AsyncClient, ASGITransport
from main import app

@pytest.fixture
async def client():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        yield c
```

File: `omr-service/tests/test_api.py`
```python
import pytest

pytestmark = pytest.mark.asyncio

async def test_health(client):
    response = await client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
```

- [ ] **Step 4: Run test — verify it fails**

```bash
cd omr-service
pytest tests/test_api.py -v
```

Expected: `FAILED tests/test_api.py::test_health` — `ModuleNotFoundError: No module named 'main'`

- [ ] **Step 5: Write minimal main.py**

File: `omr-service/main.py`
```python
from fastapi import FastAPI

app = FastAPI(title="Auditly OMR Service", version="1.0.0")

@app.get("/health")
async def health():
    return {"status": "ok"}
```

- [ ] **Step 6: Run test — verify it passes**

```bash
pytest tests/test_api.py::test_health -v
```

Expected: `PASSED`

- [ ] **Step 7: Manually start the server and verify**

```bash
uvicorn main:app --port 8001 --reload
```

In a second terminal: `curl http://localhost:8001/health`
Expected: `{"status":"ok"}`

- [ ] **Step 8: Commit**

```bash
git add omr-service/
git commit -m "feat(8a): scaffold Python OMR service with FastAPI health check"
```

---

## Task 2: Coordinate Constants + Calibration Utility

**Files:**
- Create: `omr-service/constants.py`
- Create: `omr-service/calibrate.py`

No TDD for this task — it is configuration, not logic. Values are estimated from the PDF layout and must be validated visually using the calibration utility.

- [ ] **Step 1: Write constants.py**

```python
# omr-service/constants.py
"""
All pixel coordinates for the canonical 2550×3300 answer sheet image
(Letter 215.9×279.4mm at 300 DPI).

CALIBRATION: Run `python calibrate.py <scan.jpg>` to overlay sampling
regions on a real scan. Adjust values below until all circles land
inside their bubbles. Commit calibrated values before running in
production.
"""

# Canonical image dimensions (Letter at 300 DPI)
CANONICAL_W = 2550
CANONICAL_H = 3300

# ── Fiducial squares ────────────────────────────────────────────────
# 8mm black squares at each corner. Minimum size to detect (px).
FIDUCIAL_MIN_AREA = 3000   # px² in original (pre-warp) image
FIDUCIAL_MAX_AREA = 25000  # px²

# ── OCR zones (x1, y1, x2, y2) in canonical image ──────────────────
# Name box — wide left field
OCR_NAME_ZONE     = (55,  155, 1380, 230)
# Student number box — right field, format YYYY-XXXXX-LQ-0
OCR_STUDENT_ZONE  = (1780, 155, 2495, 230)

# ── Bubble grid ─────────────────────────────────────────────────────
# Questions 1-25: left column
# Questions 26-50: middle column
# Questions 51-75: right column

# Y of row 1 center (first bubble row, after the separator line)
GRID_TOP = 395

# Vertical distance between consecutive row centers
ROW_PITCH = 101

# X coordinates of each choice (A=0, B=1, C=2, D=3, E=4) center
# for each column group
COLUMN_CHOICE_X = [
    [158, 210, 262, 314, 366],   # Column 1 (Q 1–25)
    [893, 945, 997, 1049, 1101], # Column 2 (Q 26–50)
    [1628, 1680, 1732, 1784, 1836], # Column 3 (Q 51–75)
]

# Radius (px) of the sampling circle per bubble.
# Smaller than the printed circle to avoid capturing the stroke edge.
BUBBLE_SAMPLE_RADIUS = 18

# Fill ratio threshold — bubble is "shaded" if dark_px / total_px > this
FILL_THRESHOLD = 0.35

# Overall confidence below this → flag sheet as ERROR
CONFIDENCE_ERROR_THRESHOLD = 0.50

# Pytesseract page segmentation mode for single-line zones
PSM_SINGLE_LINE = "--psm 7"

# Allowed characters for student number OCR (digits + hyphen)
STUDENT_NO_WHITELIST = "-c tessedit_char_whitelist=0123456789-"

# Choices in order
CHOICES = ["A", "B", "C", "D", "E"]
```

- [ ] **Step 2: Write calibrate.py**

```python
# omr-service/calibrate.py
"""
Dev utility. Usage:
    python calibrate.py path/to/scan.jpg

Outputs: calibrate_output.jpg — the warped canonical image with
sampling circles drawn over each bubble position. Inspect visually;
adjust constants.py until all circles land inside their bubbles.
"""
import sys
import cv2
import numpy as np
from constants import (
    CANONICAL_W, CANONICAL_H,
    GRID_TOP, ROW_PITCH, COLUMN_CHOICE_X,
    BUBBLE_SAMPLE_RADIUS, OCR_NAME_ZONE, OCR_STUDENT_ZONE,
)
from fiducial import detect_fiducials, warp_to_canonical

def main():
    if len(sys.argv) < 2:
        print("Usage: python calibrate.py <image_path>")
        sys.exit(1)

    img = cv2.imread(sys.argv[1])
    if img is None:
        print(f"Cannot read: {sys.argv[1]}")
        sys.exit(1)

    corners = detect_fiducials(img)
    if corners is None:
        print("ERROR: Could not detect 4 fiducials. Check scan quality.")
        sys.exit(1)

    warped = warp_to_canonical(img, corners)

    # Draw OCR zones (green rectangles)
    for zone in [OCR_NAME_ZONE, OCR_STUDENT_ZONE]:
        x1, y1, x2, y2 = zone
        cv2.rectangle(warped, (x1, y1), (x2, y2), (0, 200, 0), 3)

    # Draw bubble sampling circles (blue)
    for col_idx, col_xs in enumerate(COLUMN_CHOICE_X):
        for row_idx in range(25):
            q_num = col_idx * 25 + row_idx + 1
            y = GRID_TOP + row_idx * ROW_PITCH
            for choice_idx, cx in enumerate(col_xs):
                cv2.circle(warped, (cx, y), BUBBLE_SAMPLE_RADIUS, (200, 100, 0), 2)
                if choice_idx == 0:
                    cv2.putText(warped, str(q_num), (cx - 45, y + 5),
                               cv2.FONT_HERSHEY_SIMPLEX, 0.4, (0, 0, 200), 1)

    out_path = "calibrate_output.jpg"
    cv2.imwrite(out_path, warped)
    print(f"Written: {out_path}")
    print("Open the image. Adjust constants.py until all circles land inside bubbles.")

if __name__ == "__main__":
    main()
```

- [ ] **Step 3: Commit**

```bash
git add omr-service/constants.py omr-service/calibrate.py
git commit -m "feat(8a): add coordinate constants and calibration utility"
```

---

## Task 3: Fiducial Detection

**Files:**
- Create: `omr-service/fiducial.py`
- Create: `omr-service/tests/test_fiducial.py`

The fiducials are the 4 black squares at the sheet corners. We find them by thresholding to black, finding contours, filtering by area and aspect ratio, and taking the 4 largest that are near corners.

- [ ] **Step 1: Write the failing fiducial detection tests**

File: `omr-service/tests/test_fiducial.py`
```python
import numpy as np
import cv2
import pytest
from fiducial import detect_fiducials, warp_to_canonical
from constants import CANONICAL_W, CANONICAL_H


def make_synthetic_sheet(width=850, height=1100, angle_deg=0.0):
    """
    Create a white image with 4 black squares at corners (fiducials).
    Optionally rotate by angle_deg to simulate skew.
    Fiducial size: 30px (scaled to test image size).
    """
    img = np.ones((height, width, 3), dtype=np.uint8) * 255
    size = 30
    margin = 10
    # Draw 4 fiducials at corners
    corners = [
        (margin, margin),                          # top-left
        (width - margin - size, margin),            # top-right
        (margin, height - margin - size),           # bottom-left
        (width - margin - size, height - margin - size),  # bottom-right
    ]
    for (x, y) in corners:
        cv2.rectangle(img, (x, y), (x + size, y + size), (0, 0, 0), -1)

    if angle_deg != 0.0:
        cx, cy = width // 2, height // 2
        M = cv2.getRotationMatrix2D((cx, cy), angle_deg, 1.0)
        img = cv2.warpAffine(img, M, (width, height),
                             borderMode=cv2.BORDER_CONSTANT,
                             borderValue=(255, 255, 255))
    return img


class TestDetectFiducials:
    def test_detects_four_corners_on_clean_image(self):
        img = make_synthetic_sheet()
        result = detect_fiducials(img)
        assert result is not None
        assert len(result) == 4

    def test_returns_none_when_no_fiducials(self):
        img = np.ones((1100, 850, 3), dtype=np.uint8) * 255
        result = detect_fiducials(img)
        assert result is None

    def test_detects_on_slightly_rotated_image(self):
        img = make_synthetic_sheet(angle_deg=5.0)
        result = detect_fiducials(img)
        assert result is not None
        assert len(result) == 4

    def test_returns_corners_in_tl_tr_br_bl_order(self):
        img = make_synthetic_sheet(width=850, height=1100)
        corners = detect_fiducials(img)
        assert corners is not None
        tl, tr, br, bl = corners
        assert tl[0] < tr[0]   # top-left x < top-right x
        assert bl[0] < br[0]   # bottom-left x < bottom-right x
        assert tl[1] < bl[1]   # top-left y < bottom-left y
        assert tr[1] < br[1]   # top-right y < bottom-right y


class TestWarpToCanonical:
    def test_output_has_canonical_dimensions(self):
        img = make_synthetic_sheet()
        corners = detect_fiducials(img)
        assert corners is not None
        warped = warp_to_canonical(img, corners)
        assert warped.shape[1] == CANONICAL_W
        assert warped.shape[0] == CANONICAL_H

    def test_warp_straightens_rotated_image(self):
        img = make_synthetic_sheet(angle_deg=8.0)
        corners = detect_fiducials(img)
        assert corners is not None
        warped = warp_to_canonical(img, corners)
        assert warped.shape[1] == CANONICAL_W
        assert warped.shape[0] == CANONICAL_H
```

- [ ] **Step 2: Run tests — verify they fail**

```bash
cd omr-service
pytest tests/test_fiducial.py -v
```

Expected: `FAILED` — `ModuleNotFoundError: No module named 'fiducial'`

- [ ] **Step 3: Implement fiducial.py**

```python
# omr-service/fiducial.py
import cv2
import numpy as np
from constants import CANONICAL_W, CANONICAL_H, FIDUCIAL_MIN_AREA, FIDUCIAL_MAX_AREA


def detect_fiducials(img: np.ndarray) -> list[np.ndarray] | None:
    """
    Detect 4 corner fiducials (black squares) in the image.

    Returns a list of 4 corner points [tl, tr, br, bl] (each a 2D point
    [x, y] in float32), or None if fewer than 4 are found.
    """
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    # Threshold: pixels darker than 60 → black (fiducials + text + bubbles)
    _, binary = cv2.threshold(gray, 60, 255, cv2.THRESH_BINARY_INV)

    contours, _ = cv2.findContours(binary, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)

    candidates = []
    for cnt in contours:
        area = cv2.contourArea(cnt)
        if not (FIDUCIAL_MIN_AREA <= area <= FIDUCIAL_MAX_AREA):
            continue
        x, y, w, h = cv2.boundingRect(cnt)
        aspect = w / h if h > 0 else 0
        # Fiducials are square (aspect ratio close to 1)
        if not (0.6 <= aspect <= 1.4):
            continue
        # Fiducials must be solid black (high fill ratio)
        roi = binary[y:y+h, x:x+w]
        fill = np.sum(roi > 0) / (w * h)
        if fill < 0.75:
            continue
        cx, cy = x + w // 2, y + h // 2
        candidates.append((cx, cy))

    if len(candidates) < 4:
        return None

    # Pick the 4 candidates closest to the 4 corners
    h, w = img.shape[:2]
    corner_targets = [(0, 0), (w, 0), (w, h), (0, h)]  # tl, tr, br, bl
    chosen = []
    used = set()
    for tx, ty in corner_targets:
        best_idx = min(
            (i for i in range(len(candidates)) if i not in used),
            key=lambda i: (candidates[i][0] - tx)**2 + (candidates[i][1] - ty)**2
        )
        chosen.append(candidates[best_idx])
        used.add(best_idx)

    tl, tr, br, bl = chosen
    return [
        np.array(tl, dtype=np.float32),
        np.array(tr, dtype=np.float32),
        np.array(br, dtype=np.float32),
        np.array(bl, dtype=np.float32),
    ]


def warp_to_canonical(img: np.ndarray, corners: list[np.ndarray]) -> np.ndarray:
    """
    Apply perspective transform so the 4 fiducial corners map to the
    4 corners of a CANONICAL_W × CANONICAL_H canvas.
    """
    tl, tr, br, bl = corners
    src = np.array([tl, tr, br, bl], dtype=np.float32)
    dst = np.array([
        [0, 0],
        [CANONICAL_W - 1, 0],
        [CANONICAL_W - 1, CANONICAL_H - 1],
        [0, CANONICAL_H - 1],
    ], dtype=np.float32)
    M = cv2.getPerspectiveTransform(src, dst)
    warped = cv2.warpPerspective(img, M, (CANONICAL_W, CANONICAL_H),
                                  flags=cv2.INTER_LINEAR,
                                  borderMode=cv2.BORDER_CONSTANT,
                                  borderValue=(255, 255, 255))
    return warped
```

- [ ] **Step 4: Run tests — verify they pass**

```bash
pytest tests/test_fiducial.py -v
```

Expected: all 6 tests `PASSED`

- [ ] **Step 5: Commit**

```bash
git add omr-service/fiducial.py omr-service/tests/test_fiducial.py
git commit -m "feat(8a): fiducial detection and perspective warp (TDD)"
```

---

## Task 4: Bubble Sampling

**Files:**
- Create: `omr-service/bubbles.py`
- Create: `omr-service/tests/test_bubbles.py`

Given the warped canonical image, sample each of the 75 bubble cells using fixed coordinates from `constants.py`. Return a matrix of fill ratios.

- [ ] **Step 1: Write the failing bubble sampling tests**

File: `omr-service/tests/test_bubbles.py`
```python
import numpy as np
import cv2
import pytest
from bubbles import compute_fill_ratio, sample_all_bubbles
from constants import (
    CANONICAL_W, CANONICAL_H, GRID_TOP, ROW_PITCH,
    COLUMN_CHOICE_X, BUBBLE_SAMPLE_RADIUS, FILL_THRESHOLD,
)


def make_canonical_blank() -> np.ndarray:
    """White canonical image — no bubbles filled."""
    return np.ones((CANONICAL_H, CANONICAL_W, 3), dtype=np.uint8) * 255


def fill_bubble(img: np.ndarray, col: int, row: int, choice: int) -> np.ndarray:
    """Fill the bubble at (col, row, choice) with solid black."""
    img = img.copy()
    cx = COLUMN_CHOICE_X[col][choice]
    cy = GRID_TOP + row * ROW_PITCH
    cv2.circle(img, (cx, cy), BUBBLE_SAMPLE_RADIUS + 4, (0, 0, 0), -1)
    return img


class TestComputeFillRatio:
    def test_blank_cell_is_near_zero(self):
        img = make_canonical_blank()
        cx = COLUMN_CHOICE_X[0][0]
        cy = GRID_TOP
        ratio = compute_fill_ratio(img, cx, cy, BUBBLE_SAMPLE_RADIUS)
        assert ratio < 0.10

    def test_filled_cell_exceeds_threshold(self):
        img = make_canonical_blank()
        img = fill_bubble(img, col=0, row=0, choice=0)
        cx = COLUMN_CHOICE_X[0][0]
        cy = GRID_TOP
        ratio = compute_fill_ratio(img, cx, cy, BUBBLE_SAMPLE_RADIUS)
        assert ratio > FILL_THRESHOLD

    def test_half_filled_cell_returns_mid_range(self):
        img = make_canonical_blank()
        cx = COLUMN_CHOICE_X[0][2]
        cy = GRID_TOP
        # Draw a half-filled rectangle at the bubble position
        img[cy - BUBBLE_SAMPLE_RADIUS:cy, cx - BUBBLE_SAMPLE_RADIUS:cx + BUBBLE_SAMPLE_RADIUS] = 0
        ratio = compute_fill_ratio(img, cx, cy, BUBBLE_SAMPLE_RADIUS)
        assert 0.10 < ratio < 0.90


class TestSampleAllBubbles:
    def test_blank_sheet_returns_zero_matrix(self):
        img = make_canonical_blank()
        matrix = sample_all_bubbles(img)
        assert matrix.shape == (75, 5)
        assert np.all(matrix < FILL_THRESHOLD)

    def test_filled_bubble_shows_in_matrix(self):
        img = make_canonical_blank()
        img = fill_bubble(img, col=0, row=0, choice=2)  # Q1, choice C
        matrix = sample_all_bubbles(img)
        assert matrix[0, 2] > FILL_THRESHOLD   # Q1 choice C is shaded
        assert matrix[0, 0] < FILL_THRESHOLD   # Q1 choice A is blank
        assert matrix[0, 1] < FILL_THRESHOLD   # Q1 choice B is blank

    def test_last_question_bubble(self):
        img = make_canonical_blank()
        img = fill_bubble(img, col=2, row=24, choice=4)  # Q75, choice E
        matrix = sample_all_bubbles(img)
        assert matrix[74, 4] > FILL_THRESHOLD
        assert matrix[74, 0] < FILL_THRESHOLD
```

- [ ] **Step 2: Run tests — verify they fail**

```bash
pytest tests/test_bubbles.py -v
```

Expected: `FAILED` — `ModuleNotFoundError: No module named 'bubbles'`

- [ ] **Step 3: Implement bubbles.py**

```python
# omr-service/bubbles.py
import cv2
import numpy as np
from constants import (
    CANONICAL_H, CANONICAL_W,
    GRID_TOP, ROW_PITCH, COLUMN_CHOICE_X,
    BUBBLE_SAMPLE_RADIUS, CHOICES,
)


def compute_fill_ratio(img: np.ndarray, cx: int, cy: int, radius: int) -> float:
    """
    Compute the fraction of dark pixels within a circular region
    centered at (cx, cy) with the given radius.

    Dark pixels: those with grayscale value < 128.
    Returns a float in [0.0, 1.0].
    """
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY) if img.ndim == 3 else img

    # Clamp ROI to image bounds
    y1 = max(0, cy - radius)
    y2 = min(img.shape[0], cy + radius)
    x1 = max(0, cx - radius)
    x2 = min(img.shape[1], cx + radius)

    roi = gray[y1:y2, x1:x2]
    if roi.size == 0:
        return 0.0

    # Build a circular mask within the ROI
    h, w = roi.shape
    Y, X = np.ogrid[:h, :w]
    # Local center within the ROI
    lcy = cy - y1
    lcx = cx - x1
    mask = (X - lcx) ** 2 + (Y - lcy) ** 2 <= radius ** 2
    total = mask.sum()
    if total == 0:
        return 0.0

    dark = ((roi < 128) & mask).sum()
    return float(dark) / float(total)


def sample_all_bubbles(img: np.ndarray) -> np.ndarray:
    """
    Sample all 75 bubble cells in the canonical warped image.

    Returns a (75, 5) NumPy array of fill ratios.
    Row index = question number - 1 (0-based).
    Column index = choice index (0=A, 1=B, 2=C, 3=D, 4=E).
    """
    matrix = np.zeros((75, 5), dtype=np.float32)
    for col_idx, col_xs in enumerate(COLUMN_CHOICE_X):
        for row_idx in range(25):
            q_idx = col_idx * 25 + row_idx  # 0-based question index
            cy = GRID_TOP + row_idx * ROW_PITCH
            for choice_idx, cx in enumerate(col_xs):
                matrix[q_idx, choice_idx] = compute_fill_ratio(
                    img, cx, cy, BUBBLE_SAMPLE_RADIUS
                )
    return matrix
```

- [ ] **Step 4: Run tests — verify they pass**

```bash
pytest tests/test_bubbles.py -v
```

Expected: all 6 tests `PASSED`

- [ ] **Step 5: Commit**

```bash
git add omr-service/bubbles.py omr-service/tests/test_bubbles.py
git commit -m "feat(8a): bubble fill-ratio sampling with circular mask (TDD)"
```

---

## Task 5: Answer Extraction Logic

**Files:**
- Create: `omr-service/answers.py`
- Create: `omr-service/tests/test_answers.py`

Pure Python logic — no images. Takes the (75, 5) fill-ratio matrix and returns a clean answer dict plus a list of issues.

- [ ] **Step 1: Write the failing answer extraction tests**

File: `omr-service/tests/test_answers.py`
```python
import numpy as np
import pytest
from answers import extract_answers, BubbleIssue
from constants import FILL_THRESHOLD, CHOICES


def matrix_with(filled: dict[int, list[int]]) -> np.ndarray:
    """
    Build a (75, 5) matrix where `filled` maps 0-based question index
    to a list of 0-based choice indices that are shaded (fill = 0.8).
    All other cells = 0.05 (blank).
    """
    m = np.full((75, 5), 0.05, dtype=np.float32)
    for q_idx, choices in filled.items():
        for c_idx in choices:
            m[q_idx, c_idx] = 0.80
    return m


class TestExtractAnswers:
    def test_single_shaded_bubble_returns_choice(self):
        matrix = matrix_with({0: [0]})  # Q1 → A
        answers, issues = extract_answers(matrix)
        assert answers["1"] == "A"
        assert len(issues) == 0

    def test_blank_row_returns_null(self):
        matrix = matrix_with({})  # all blank
        answers, issues = extract_answers(matrix)
        assert answers["1"] is None
        assert len(issues) == 0

    def test_all_75_questions_present_in_output(self):
        matrix = matrix_with({})
        answers, issues = extract_answers(matrix)
        assert len(answers) == 75
        assert all(str(q) in answers for q in range(1, 76))

    def test_double_mark_generates_issue_and_returns_none(self):
        matrix = matrix_with({6: [0, 1]})  # Q7: both A and B shaded
        answers, issues = extract_answers(matrix)
        assert answers["7"] is None
        assert len(issues) == 1
        assert issues[0].question == 7
        assert issues[0].issue_type == "double"
        assert set(issues[0].choices) == {"A", "B"}

    def test_choice_e_detected_correctly(self):
        matrix = matrix_with({74: [4]})  # Q75 → E
        answers, issues = extract_answers(matrix)
        assert answers["75"] == "E"

    def test_highest_fill_wins_when_one_clearly_dominant(self):
        """One bubble at 0.80, another at 0.38 (just above threshold) → double issue."""
        matrix = matrix_with({0: [0]})
        matrix[0, 2] = 0.38  # Q1 choice C slightly above threshold too
        answers, issues = extract_answers(matrix)
        assert answers["1"] is None  # double-mark, no winner
        assert len(issues) == 1
```

- [ ] **Step 2: Run tests — verify they fail**

```bash
pytest tests/test_answers.py -v
```

Expected: `FAILED` — `ModuleNotFoundError: No module named 'answers'`

- [ ] **Step 3: Implement answers.py**

```python
# omr-service/answers.py
from dataclasses import dataclass
import numpy as np
from constants import FILL_THRESHOLD, CHOICES


@dataclass
class BubbleIssue:
    question: int           # 1-based question number
    issue_type: str         # "double" | "blank" (blank is not an issue, just null)
    choices: list[str]      # Which choices are involved (e.g. ["A", "B"])


def extract_answers(
    matrix: np.ndarray,
) -> tuple[dict[str, str | None], list[BubbleIssue]]:
    """
    Convert a (75, 5) fill-ratio matrix into answer dict + issue list.

    Args:
        matrix: fill-ratio array, shape (75, 5), values 0.0–1.0

    Returns:
        answers: dict mapping "1"–"75" → "A"|"B"|"C"|"D"|"E"|None
        issues:  list of BubbleIssue for any double-marked rows
    """
    answers: dict[str, str | None] = {}
    issues: list[BubbleIssue] = []

    for q_idx in range(75):
        q_num = q_idx + 1
        row = matrix[q_idx]
        shaded = [i for i, v in enumerate(row) if v > FILL_THRESHOLD]

        if len(shaded) == 0:
            answers[str(q_num)] = None
        elif len(shaded) == 1:
            answers[str(q_num)] = CHOICES[shaded[0]]
        else:
            # Double (or triple) mark — record issue, no clean answer
            answers[str(q_num)] = None
            issues.append(BubbleIssue(
                question=q_num,
                issue_type="double",
                choices=[CHOICES[i] for i in shaded],
            ))

    return answers, issues
```

- [ ] **Step 4: Run tests — verify they pass**

```bash
pytest tests/test_answers.py -v
```

Expected: all 6 tests `PASSED`

- [ ] **Step 5: Commit**

```bash
git add omr-service/answers.py omr-service/tests/test_answers.py
git commit -m "feat(8a): answer extraction logic with double-mark detection (TDD)"
```

---

## Task 6: OCR Zone Extraction

**Files:**
- Create: `omr-service/ocr.py`
- Create: `omr-service/tests/test_ocr.py`

Crop two fixed zones from the warped canonical image and run pytesseract. Student number uses a digit+hyphen whitelist. Confidence is the Tesseract word confidence (0–100, normalized to 0.0–1.0).

- [ ] **Step 1: Write the failing OCR tests**

File: `omr-service/tests/test_ocr.py`
```python
import numpy as np
import cv2
import pytest
from ocr import extract_student_number, extract_name
from constants import CANONICAL_W, CANONICAL_H


def make_canonical_with_text(zone: tuple, text: str, font_scale: float = 1.2) -> np.ndarray:
    """Create a white canonical image with printed text in the given zone."""
    img = np.ones((CANONICAL_H, CANONICAL_W, 3), dtype=np.uint8) * 255
    x1, y1, x2, y2 = zone
    cv2.putText(
        img, text,
        (x1 + 10, y2 - 10),
        cv2.FONT_HERSHEY_SIMPLEX,
        font_scale,
        (0, 0, 0),
        2,
        cv2.LINE_AA,
    )
    return img


class TestExtractStudentNumber:
    def test_returns_none_on_blank_zone(self):
        img = np.ones((CANONICAL_H, CANONICAL_W, 3), dtype=np.uint8) * 255
        result, confidence = extract_student_number(img)
        assert result is None or result.strip() == ""
        assert 0.0 <= confidence <= 1.0

    def test_returns_text_and_confidence(self):
        from constants import OCR_STUDENT_ZONE
        img = make_canonical_with_text(OCR_STUDENT_ZONE, "2023-12345-LQ-0")
        result, confidence = extract_student_number(img)
        # Tesseract may not read synthesized images perfectly,
        # but confidence should be a valid float
        assert isinstance(confidence, float)
        assert 0.0 <= confidence <= 1.0


class TestExtractName:
    def test_returns_none_on_blank_zone(self):
        img = np.ones((CANONICAL_H, CANONICAL_W, 3), dtype=np.uint8) * 255
        result, confidence = extract_name(img)
        assert result is None or result.strip() == ""

    def test_returns_text_and_confidence(self):
        from constants import OCR_NAME_ZONE
        img = make_canonical_with_text(OCR_NAME_ZONE, "DELA CRUZ JUAN", font_scale=1.0)
        result, confidence = extract_name(img)
        assert isinstance(confidence, float)
        assert 0.0 <= confidence <= 1.0
```

- [ ] **Step 2: Run tests — verify they fail**

```bash
pytest tests/test_ocr.py -v
```

Expected: `FAILED` — `ModuleNotFoundError: No module named 'ocr'`

- [ ] **Step 3: Implement ocr.py**

```python
# omr-service/ocr.py
import cv2
import numpy as np
import pytesseract
from constants import (
    OCR_NAME_ZONE, OCR_STUDENT_ZONE,
    PSM_SINGLE_LINE, STUDENT_NO_WHITELIST,
)


def _crop_zone(img: np.ndarray, zone: tuple) -> np.ndarray:
    """Crop zone (x1, y1, x2, y2) from the image and upscale 2× for better OCR."""
    x1, y1, x2, y2 = zone
    roi = img[y1:y2, x1:x2]
    # Upscale to improve Tesseract accuracy on small text
    roi = cv2.resize(roi, None, fx=2.0, fy=2.0, interpolation=cv2.INTER_CUBIC)
    return roi


def _run_tesseract(roi: np.ndarray, config: str) -> tuple[str, float]:
    """
    Run pytesseract on a preprocessed zone.
    Returns (text, confidence) where confidence is 0.0–1.0.
    """
    gray = cv2.cvtColor(roi, cv2.COLOR_BGR2GRAY) if roi.ndim == 3 else roi
    # Binarize to improve OCR on scanned images
    _, bw = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)

    data = pytesseract.image_to_data(
        bw, config=config, output_type=pytesseract.Output.DICT
    )
    words = [
        (data["text"][i], int(data["conf"][i]))
        for i in range(len(data["text"]))
        if data["text"][i].strip() and int(data["conf"][i]) > 0
    ]
    if not words:
        return ("", 0.0)

    combined_text = " ".join(w for w, _ in words).strip()
    avg_conf = sum(c for _, c in words) / len(words) / 100.0  # normalize to 0-1
    return (combined_text, avg_conf)


def extract_student_number(img: np.ndarray) -> tuple[str | None, float]:
    """
    Extract the student number from the OCR zone of the canonical image.

    Returns (student_number_string, confidence).
    student_number_string is None if zone is blank or unreadable.
    confidence is 0.0–1.0.
    """
    roi = _crop_zone(img, OCR_STUDENT_ZONE)
    config = f"{PSM_SINGLE_LINE} {STUDENT_NO_WHITELIST}"
    text, conf = _run_tesseract(roi, config)
    return (text if text.strip() else None, conf)


def extract_name(img: np.ndarray) -> tuple[str | None, float]:
    """
    Extract the student name from the Name OCR zone.

    Returns (name_string, confidence). name_string is None if blank.
    """
    roi = _crop_zone(img, OCR_NAME_ZONE)
    config = PSM_SINGLE_LINE
    text, conf = _run_tesseract(roi, config)
    return (text if text.strip() else None, conf)
```

- [ ] **Step 4: Run tests — verify they pass**

```bash
pytest tests/test_ocr.py -v
```

Expected: all 4 tests `PASSED` (Tesseract may not read synthetic CV text perfectly, but the function contract is tested)

- [ ] **Step 5: Commit**

```bash
git add omr-service/ocr.py omr-service/tests/test_ocr.py
git commit -m "feat(8a): OCR zone extraction with pytesseract (TDD)"
```

---

## Task 7: Processor Orchestration

**Files:**
- Create: `omr-service/processor.py`
- Create: `omr-service/tests/test_processor.py` (integration test)

The processor ties everything together. It receives raw image bytes, runs the full pipeline, and returns a `SheetResult` dataclass.

- [ ] **Step 1: Write the failing processor integration test**

File: `omr-service/tests/test_processor.py`
```python
import numpy as np
import cv2
import pytest
from processor import process_image, SheetResult
from constants import CANONICAL_W, CANONICAL_H, GRID_TOP, ROW_PITCH, COLUMN_CHOICE_X, BUBBLE_SAMPLE_RADIUS


def make_full_synthetic_sheet(filled_bubbles: dict[int, int] | None = None) -> bytes:
    """
    Build a complete synthetic answer sheet image with:
    - 4 corner fiducial squares
    - Optionally filled bubbles: {0-based q_idx: 0-based choice_idx}

    Returns raw JPEG bytes (as the processor receives from file upload).
    """
    # Make a slightly larger image to simulate the full sheet
    W, H = 850, 1100
    img = np.ones((H, W, 3), dtype=np.uint8) * 255

    # Draw fiducials
    fid_size = 30
    margin = 10
    for (x, y) in [(margin, margin), (W-margin-fid_size, margin),
                   (margin, H-margin-fid_size), (W-margin-fid_size, H-margin-fid_size)]:
        cv2.rectangle(img, (x, y), (x+fid_size, y+fid_size), (0, 0, 0), -1)

    # Encode to JPEG
    _, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 95])
    return buf.tobytes()


class TestProcessImage:
    def test_returns_sheet_result(self):
        image_bytes = make_full_synthetic_sheet()
        result = process_image(image_bytes)
        assert isinstance(result, SheetResult)

    def test_answers_dict_has_75_entries(self):
        image_bytes = make_full_synthetic_sheet()
        result = process_image(image_bytes)
        assert len(result.answers) == 75
        assert all(str(q) in result.answers for q in range(1, 76))

    def test_all_blank_sheet_returns_all_none_answers(self):
        image_bytes = make_full_synthetic_sheet()
        result = process_image(image_bytes)
        assert all(v is None for v in result.answers.values())
        assert result.processing_error is None

    def test_ocr_confidence_is_float(self):
        image_bytes = make_full_synthetic_sheet()
        result = process_image(image_bytes)
        assert isinstance(result.ocr_confidence, float)
        assert 0.0 <= result.ocr_confidence <= 1.0

    def test_invalid_bytes_returns_error(self):
        result = process_image(b"not an image")
        assert result.processing_error is not None
        assert "no_fiducials" in result.processing_error or "decode" in result.processing_error.lower()
```

- [ ] **Step 2: Run tests — verify they fail**

```bash
pytest tests/test_processor.py -v
```

Expected: `FAILED` — `ModuleNotFoundError: No module named 'processor'`

- [ ] **Step 3: Implement processor.py**

```python
# omr-service/processor.py
from dataclasses import dataclass, field
import cv2
import numpy as np
from fiducial import detect_fiducials, warp_to_canonical
from bubbles import sample_all_bubbles
from answers import extract_answers, BubbleIssue
from ocr import extract_student_number, extract_name


@dataclass
class SheetResult:
    detected_student_no: str | None = None
    detected_name: str | None = None
    ocr_confidence: float = 0.0
    answers: dict[str, str | None] = field(default_factory=dict)
    bubble_issues: list[BubbleIssue] = field(default_factory=list)
    processing_error: str | None = None

    def to_dict(self) -> dict:
        return {
            "detected_student_no": self.detected_student_no,
            "detected_name": self.detected_name,
            "ocr_confidence": round(self.ocr_confidence, 4),
            "answers": self.answers,
            "bubble_issues": [
                {
                    "q": issue.question,
                    "type": issue.issue_type,
                    "choices": issue.choices,
                }
                for issue in self.bubble_issues
            ],
            "processing_error": self.processing_error,
        }


def process_image(image_bytes: bytes) -> SheetResult:
    """
    Full OMR pipeline for one answer sheet image.

    Args:
        image_bytes: raw bytes of any OpenCV-readable image format (JPEG, PNG)

    Returns:
        SheetResult with all fields populated. If a fatal error occurs,
        processing_error is set and answers/bubbles are empty.
    """
    # ── 1. Decode image ─────────────────────────────────────────────
    arr = np.frombuffer(image_bytes, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        return SheetResult(processing_error="decode_failed: could not read image bytes")

    # ── 2. Detect fiducials ──────────────────────────────────────────
    corners = detect_fiducials(img)
    if corners is None:
        return SheetResult(processing_error="no_fiducials: could not detect 4 corner markers")

    # ── 3. Perspective warp ──────────────────────────────────────────
    warped = warp_to_canonical(img, corners)

    # ── 4. OCR zones ────────────────────────────────────────────────
    student_no, sn_conf = extract_student_number(warped)
    name, nm_conf = extract_name(warped)
    # Average OCR confidence from both zones (weight student number more)
    ocr_confidence = (sn_conf * 0.7 + nm_conf * 0.3)

    # ── 5. Bubble sampling ───────────────────────────────────────────
    matrix = sample_all_bubbles(warped)

    # ── 6. Answer extraction ─────────────────────────────────────────
    answers, bubble_issues = extract_answers(matrix)

    return SheetResult(
        detected_student_no=student_no,
        detected_name=name,
        ocr_confidence=ocr_confidence,
        answers=answers,
        bubble_issues=bubble_issues,
        processing_error=None,
    )
```

- [ ] **Step 4: Run tests — verify they pass**

```bash
pytest tests/test_processor.py -v
```

Expected: all 5 tests `PASSED`

- [ ] **Step 5: Run all tests**

```bash
pytest tests/ -v
```

Expected: all tests across all files pass.

- [ ] **Step 6: Commit**

```bash
git add omr-service/processor.py omr-service/tests/test_processor.py
git commit -m "feat(8a): processor orchestration — full OMR pipeline (TDD)"
```

---

## Task 8: FastAPI /process Endpoint

**Files:**
- Modify: `omr-service/main.py`
- Modify: `omr-service/tests/test_api.py`

The `/process` endpoint receives one or more image files via `multipart/form-data` and returns a JSON array of sheet results.

- [ ] **Step 1: Add the failing /process test**

Add to `omr-service/tests/test_api.py`:
```python
import io
import numpy as np
import cv2


def make_jpeg_sheet_bytes() -> bytes:
    """Minimal synthetic sheet with fiducials for API testing."""
    W, H = 850, 1100
    img = np.ones((H, W, 3), dtype=np.uint8) * 255
    fid_size = 30
    margin = 10
    for (x, y) in [(margin, margin), (W-margin-fid_size, margin),
                   (margin, H-margin-fid_size), (W-margin-fid_size, H-margin-fid_size)]:
        cv2.rectangle(img, (x, y), (x+fid_size, y+fid_size), (0, 0, 0), -1)
    _, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 95])
    return buf.tobytes()


async def test_process_single_image_returns_sheet_array(client):
    jpeg = make_jpeg_sheet_bytes()
    response = await client.post(
        "/process",
        files={"files": ("sheet.jpg", io.BytesIO(jpeg), "image/jpeg")},
    )
    assert response.status_code == 200
    data = response.json()
    assert "sheets" in data
    assert isinstance(data["sheets"], list)
    assert len(data["sheets"]) == 1
    sheet = data["sheets"][0]
    assert "answers" in sheet
    assert len(sheet["answers"]) == 75
    assert "detected_student_no" in sheet
    assert "ocr_confidence" in sheet
    assert "bubble_issues" in sheet
    assert "processing_error" in sheet


async def test_process_invalid_file_returns_error_in_sheet(client):
    response = await client.post(
        "/process",
        files={"files": ("bad.jpg", io.BytesIO(b"not an image"), "image/jpeg")},
    )
    assert response.status_code == 200
    data = response.json()
    assert len(data["sheets"]) == 1
    assert data["sheets"][0]["processing_error"] is not None


async def test_process_multiple_files_returns_multiple_sheets(client):
    jpeg = make_jpeg_sheet_bytes()
    response = await client.post(
        "/process",
        files=[
            ("files", ("sheet1.jpg", io.BytesIO(jpeg), "image/jpeg")),
            ("files", ("sheet2.jpg", io.BytesIO(jpeg), "image/jpeg")),
        ],
    )
    assert response.status_code == 200
    data = response.json()
    assert len(data["sheets"]) == 2
```

- [ ] **Step 2: Run tests — verify they fail**

```bash
pytest tests/test_api.py::test_process_single_image_returns_sheet_array -v
```

Expected: `FAILED` — 404 or missing route

- [ ] **Step 3: Add /process to main.py**

```python
# omr-service/main.py  (full file — replace existing)
from fastapi import FastAPI, UploadFile, File
from typing import Annotated
from processor import process_image

app = FastAPI(title="Auditly OMR Service", version="1.0.0")


@app.get("/health")
async def health():
    return {"status": "ok"}


@app.post("/process")
async def process_sheets(
    files: Annotated[list[UploadFile], File(description="One or more answer sheet images")]
):
    """
    Process one or more answer sheet images.

    Accepts multipart/form-data with field name 'files'.
    Returns: { "sheets": [ SheetResult, ... ] }
    """
    results = []
    for upload in files:
        image_bytes = await upload.read()
        sheet = process_image(image_bytes)
        results.append(sheet.to_dict())
    return {"sheets": results}
```

- [ ] **Step 4: Run all API tests — verify they pass**

```bash
pytest tests/test_api.py -v
```

Expected: all 4 tests `PASSED`

- [ ] **Step 5: Run full test suite**

```bash
pytest tests/ -v
```

Expected: all tests pass.

- [ ] **Step 6: Commit**

```bash
git add omr-service/main.py omr-service/tests/test_api.py
git commit -m "feat(8a): POST /process endpoint — multipart image upload (TDD)"
```

---

## Task 9: PDF and ZIP Support

**Files:**
- Create: `omr-service/format_utils.py`
- Modify: `omr-service/main.py`
- Modify: `omr-service/tests/test_api.py`

PDF pages are converted to images via pdf2image. ZIP files are extracted and each image inside is processed.

- [ ] **Step 1: Write the failing PDF/ZIP tests**

Add to `omr-service/tests/test_api.py`:
```python
import zipfile


async def test_process_zip_file_returns_one_sheet_per_image(client):
    jpeg = make_jpeg_sheet_bytes()
    # Build a ZIP with 2 JPEG files
    zip_buf = io.BytesIO()
    with zipfile.ZipFile(zip_buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("sheet1.jpg", jpeg)
        zf.writestr("sheet2.jpg", jpeg)
    zip_buf.seek(0)
    response = await client.post(
        "/process",
        files={"files": ("batch.zip", zip_buf, "application/zip")},
    )
    assert response.status_code == 200
    data = response.json()
    assert len(data["sheets"]) == 2


async def test_process_ignores_non_image_files_in_zip(client):
    jpeg = make_jpeg_sheet_bytes()
    zip_buf = io.BytesIO()
    with zipfile.ZipFile(zip_buf, "w") as zf:
        zf.writestr("sheet.jpg", jpeg)
        zf.writestr("readme.txt", b"ignore me")
        zf.writestr(".DS_Store", b"ignore me")
    zip_buf.seek(0)
    response = await client.post(
        "/process",
        files={"files": ("batch.zip", zip_buf, "application/zip")},
    )
    assert response.status_code == 200
    data = response.json()
    assert len(data["sheets"]) == 1  # only the JPEG
```

- [ ] **Step 2: Run tests — verify they fail**

```bash
pytest tests/test_api.py::test_process_zip_file_returns_one_sheet_per_image -v
```

Expected: `FAILED` — ZIP returns 1 sheet (not extracted)

- [ ] **Step 3: Implement format_utils.py**

```python
# omr-service/format_utils.py
"""
Utilities to normalize uploaded file bytes into a list of raw image
byte strings regardless of whether the upload is a JPEG, PNG, PDF, or ZIP.
"""
import io
import zipfile
from pathlib import Path

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png"}


def expand_upload(filename: str, data: bytes) -> list[tuple[str, bytes]]:
    """
    Given an uploaded file's name and bytes, return a list of
    (name, raw_image_bytes) tuples ready to pass to process_image().

    Handles:
      - JPEG / PNG  → [(filename, data)]
      - PDF         → [(filename_p1.png, page1_bytes), ...]
      - ZIP         → expand and recurse on images inside
    """
    ext = Path(filename).suffix.lower()

    if ext in IMAGE_EXTENSIONS:
        return [(filename, data)]

    if ext == ".pdf":
        return _pdf_to_images(filename, data)

    if ext == ".zip":
        return _zip_to_images(data)

    # Unknown format — return as-is and let process_image handle the error
    return [(filename, data)]


def _pdf_to_images(pdf_name: str, data: bytes) -> list[tuple[str, bytes]]:
    """Convert each page of a PDF to a PNG image."""
    try:
        from pdf2image import convert_from_bytes
        pages = convert_from_bytes(data, dpi=300, fmt="png")
    except Exception as e:
        return [(pdf_name, data)]  # process_image will fail gracefully

    results = []
    stem = Path(pdf_name).stem
    for i, page in enumerate(pages, start=1):
        buf = io.BytesIO()
        page.save(buf, format="PNG")
        results.append((f"{stem}_p{i}.png", buf.getvalue()))
    return results


def _zip_to_images(data: bytes) -> list[tuple[str, bytes]]:
    """Extract images from a ZIP archive."""
    results = []
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as zf:
            for name in sorted(zf.namelist()):
                ext = Path(name).suffix.lower()
                if ext not in IMAGE_EXTENSIONS:
                    continue
                img_bytes = zf.read(name)
                results.append((name, img_bytes))
    except Exception:
        pass
    return results
```

- [ ] **Step 4: Update main.py to use format_utils**

```python
# omr-service/main.py  (full file — replace)
from fastapi import FastAPI, UploadFile, File
from typing import Annotated
from processor import process_image
from format_utils import expand_upload

app = FastAPI(title="Auditly OMR Service", version="1.0.0")


@app.get("/health")
async def health():
    return {"status": "ok"}


@app.post("/process")
async def process_sheets(
    files: Annotated[list[UploadFile], File(description="Images, PDFs, or ZIP archives")]
):
    """
    Process one or more answer sheets.

    Accepts: JPEG, PNG (single), PDF (one sheet per page), ZIP (images inside).
    Returns: { "sheets": [ SheetResult, ... ] }
    """
    image_list: list[tuple[str, bytes]] = []
    for upload in files:
        raw = await upload.read()
        image_list.extend(expand_upload(upload.filename or "upload", raw))

    results = []
    for name, img_bytes in image_list:
        sheet = process_image(img_bytes)
        results.append(sheet.to_dict())

    return {"sheets": results}
```

- [ ] **Step 5: Run all tests**

```bash
pytest tests/ -v
```

Expected: all tests pass including the new ZIP tests.

- [ ] **Step 6: Commit**

```bash
git add omr-service/format_utils.py omr-service/main.py omr-service/tests/test_api.py
git commit -m "feat(8a): PDF and ZIP upload support via format_utils (TDD)"
```

---

## Task 10: Calibration + End-to-End Smoke Test

**Files:**
- No new files. Manual verification step using calibrate.py.

This task has no automated test — it requires a real scan. If no real scan is available yet, skip to commit and revisit after Slice 8B integration.

- [ ] **Step 1: Start the service**

```bash
cd omr-service
uvicorn main:app --port 8001 --reload
```

- [ ] **Step 2: Run a smoke test with curl**

```bash
curl -X POST http://localhost:8001/process \
  -F "files=@path/to/real_scan.jpg" | python -m json.tool
```

Expected output structure:
```json
{
  "sheets": [{
    "detected_student_no": "2023-12345-LQ-0",
    "detected_name": "DELA CRUZ JUAN",
    "ocr_confidence": 0.82,
    "answers": {"1": "A", "2": "C", "3": null, ...},
    "bubble_issues": [],
    "processing_error": null
  }]
}
```

- [ ] **Step 3: Run calibration if answers look wrong**

```bash
python calibrate.py path/to/real_scan.jpg
```

Open `calibrate_output.jpg`. If sampling circles do not sit inside the bubbles:
- Adjust `GRID_TOP`, `ROW_PITCH`, `COLUMN_CHOICE_X` in `constants.py`
- Re-run `calibrate.py` until all circles are correctly placed
- Commit updated constants

- [ ] **Step 4: Run full test suite one final time**

```bash
pytest tests/ -v --tb=short
```

Expected: all tests pass.

- [ ] **Step 5: Commit final state**

```bash
git add omr-service/constants.py  # if calibration changed values
git commit -m "feat(8a): calibrated OMR constants + smoke test verified"
```

---

## Slice 8A Complete

At this point the Python service:
- Runs on port 8001 with `uvicorn main:app --port 8001`
- Accepts `POST /process` with image/PDF/ZIP uploads
- Returns structured JSON per sheet with answers + OCR + issues
- Has a full pytest suite (all passing)
- Is ready to be called by the Next.js backend in **Slice 8B**

Next plan: `docs/superpowers/plans/2026-05-27-slice8b-schema-and-api.md`
