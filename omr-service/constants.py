"""
All pixel coordinates for the canonical 2550×3300 answer sheet image
(Letter 215.9×279.4mm at 300 DPI).

SHEET REFERENCE
---------------
Polytechnic University of the Philippines — Lopez Campus
Bachelor of Science in Accountancy — Examination Answer Sheet
75 questions, 5 choices (A–E), 3 columns × 25 rows.
Corner fiducials: solid black squares ~8 mm, one at each corner.
Timing marks: small black squares along left and right margins (one per row).
  — Timing marks are filtered OUT by FIDUCIAL_MIN_AREA; they are NOT the
    same as the 4 corner fiducials used for perspective warp.

CALIBRATION
-----------
Run `python calibrate.py <scan.jpg>` to overlay sampling circles on a
warped canonical image. Adjust values until all circles land inside their
bubbles. Commit calibrated values before running in production.

The /debug endpoint reports measured vs. expected values for every stage.

COORDINATES
-----------
All (x, y) coordinates are in the CANONICAL 2550×3300 space AFTER
perspective warp. Origin (0, 0) = centre of the top-left fiducial.
Coordinates were calibrated against the official PUP-Lopez BSA blank
template and a fully-filled reference sheet (all A, 75 questions).
"""

# Canonical image dimensions (Letter at 300 DPI)
CANONICAL_W = 2550
CANONICAL_H = 3300

# ── Fiducial squares ─────────────────────────────────────────────────
# ~8 mm black squares at each corner.
# Min/max area in CANONICAL space — scaled down for the actual input
# image size by detect_fiducials() before filtering.
# Timing marks (~3×5 mm, area ≈ 1 600–2 200 px² canonical) fall
# BELOW FIDUCIAL_MIN_AREA and are excluded automatically.
FIDUCIAL_MIN_AREA = 4000   # px² canonical  (timing marks: ≤ 2 200)
FIDUCIAL_MAX_AREA = 25000  # px² canonical  (corner fiducials: ≈ 8 000–10 000)

# Grayscale threshold for binarization: pixels darker than this are
# treated as black (fiducials, text, filled bubbles).
BINARIZE_THRESHOLD = 60

# ── OCR zones (x1, y1, x2, y2) in canonical image ───────────────────
# Measured from the PUP-Lopez BSA reference template.
#
# Name box  — wide left field, "PRINT NAME IN BLOCK LETTERS"
OCR_NAME_ZONE     = (75,  275, 1885, 385)
#
# Student number box — right field, format YYYY-XXXXX-LQ-0
OCR_STUDENT_ZONE  = (1905, 275, 2475, 385)

# ── Bubble grid ──────────────────────────────────────────────────────
# Questions  1–25 : left column
# Questions 26–50 : middle column
# Questions 51–75 : right column
#
# Y-coordinate of row-1 bubble centre (after warp).
# Previously 395 — reference scans show first bubble at ≈ 565 px.
GRID_TOP = 565

# Vertical distance (px) between consecutive row centres.
# 25 rows, last row ≈ y = 2989 → (2989 − 565) / 24 = 101 px.
ROW_PITCH = 101

# X-coordinates of each choice (A=0, B=1, C=2, D=3, E=4) centre
# for each question-column group.
#
# Calibrated from the filled reference sheet (all-A scan).
# Column-A x-positions (as % of canonical width, 2550 px):
#   Column 1 A ≈ 395 px (15.5 %)   — was 158 px ( 6.2 %)  ← WRONG
#   Column 2 A ≈ 1097 px (43.0 %)  — was 893 px (35.0 %)  ← WRONG
#   Column 3 A ≈ 1785 px (70.0 %)  — was 1628 px (63.8 %) ← WRONG
# Inter-choice pitch ≈ 73 px (≈ 0.24" at 300 DPI).
COLUMN_CHOICE_X = [
    [395,  468,  541,  614,  687],   # Column 1 (Q  1–25): A  B  C  D  E
    [1097, 1170, 1243, 1316, 1389],  # Column 2 (Q 26–50): A  B  C  D  E
    [1785, 1858, 1931, 2004, 2077],  # Column 3 (Q 51–75): A  B  C  D  E
]

# Radius (px) of the sampling circle per bubble.
# Bubble circles in canonical image ≈ 32–34 px radius (≈ 6.5 mm printed).
# Sample radius is set smaller than the printed circle to avoid capturing
# the stroke edge. Set to 24 (≈ 70 % of bubble radius).
# Previously 18 — too small relative to actual bubble size.
BUBBLE_SAMPLE_RADIUS = 24

# Fill ratio threshold — bubble is "shaded" if dark_px / total_px > this.
# Reference sheet (pen fill) shows clearly-filled bubbles at 0.45–0.70
# and empty circles at 0.01–0.08. Threshold 0.35 gives good separation.
FILL_THRESHOLD = 0.35

# Overall OCR confidence below this → flag sheet as low_ocr_confidence.
CONFIDENCE_ERROR_THRESHOLD = 0.50

# Pytesseract page segmentation mode for single-line zones
PSM_SINGLE_LINE = "--psm 7"

# Allowed characters for student number OCR.
# Format: YYYY-XXXXX-LQ-0 — digits, hyphens, letters.
STUDENT_NO_WHITELIST = "-c tessedit_char_whitelist=0123456789-ABCDEFGHIJKLMNOPQRSTUVWXYZ"

# Choices in order
CHOICES = ["A", "B", "C", "D", "E"]

# ── Validation thresholds ─────────────────────────────────────────────
MIN_IMAGE_DIM = 800    # px — both width and height
MAX_IMAGE_DIM = 12000  # px — sanity cap

# Expected aspect ratio for Letter paper (2550 / 3300 ≈ 0.7727).
EXPECTED_ASPECT = CANONICAL_W / CANONICAL_H

# Maximum tolerated deviation from expected aspect ratio.
# 0.12 = 12 % — accommodates A4 (0.707) and minor perspective distortion.
MAX_ASPECT_DEVIATION = 0.12

# Estimated DPI bounds (assuming Letter paper size).
MIN_DPI = 100
MAX_DPI = 1200
