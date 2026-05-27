"""
All pixel coordinates for the canonical 2550×3300 answer sheet image
(Letter 215.9×279.4mm at 300 DPI).

CALIBRATION: Run `python calibrate.py <scan.jpg>` to overlay sampling
regions on a real scan. Adjust values below until all circles land
inside their bubbles. Commit calibrated values before running in
production.

STATUS: These values were designed for the Auditly template.
        Run calibrate.py on your actual scan and compare the output
        to the constants here. The /debug endpoint reports the
        measured vs. expected values for every stage.
"""

# Canonical image dimensions (Letter at 300 DPI)
CANONICAL_W = 2550
CANONICAL_H = 3300

# ── Fiducial squares ────────────────────────────────────────────────
# 8mm black squares at each corner. Minimum size to detect (px).
FIDUCIAL_MIN_AREA = 3000   # px² in original (pre-warp) image
FIDUCIAL_MAX_AREA = 25000  # px²

# Grayscale threshold for binarization: pixels darker than this are treated
# as black (fiducials, text, bubbles). 60 keeps us well clear of grey ink
# while capturing pure-black corner squares at any typical scan exposure.
BINARIZE_THRESHOLD = 60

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

# Allowed characters for student number OCR.
# Format: YYYY-XXXXX-LQ-0 — digits, hyphens, and the two letter codes (A-Z).
STUDENT_NO_WHITELIST = "-c tessedit_char_whitelist=0123456789-ABCDEFGHIJKLMNOPQRSTUVWXYZ"

# Choices in order
CHOICES = ["A", "B", "C", "D", "E"]

# ── Validation thresholds ────────────────────────────────────────────
# Images below these dimensions are too small for reliable detection.
MIN_IMAGE_DIM = 800   # px (both width and height)
MAX_IMAGE_DIM = 12000 # px (sanity cap)

# Expected aspect ratio for Letter paper (width / height = 2550 / 3300).
EXPECTED_ASPECT = CANONICAL_W / CANONICAL_H  # ≈ 0.7727

# Maximum tolerated deviation from the expected aspect ratio (fraction).
# 0.12 = 12 % — allows A4 (0.707) and slight perspective distortion.
MAX_ASPECT_DEVIATION = 0.12

# Minimum/maximum DPI estimated from image dimensions (assuming Letter paper).
MIN_DPI = 100
MAX_DPI = 1200
