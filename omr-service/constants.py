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

# ── Timing-mark grid detection ───────────────────────────────────────
EXPECTED_ROWS = 25          # bubble rows per page-column = timing marks per margin
MARK_PITCH_MIN = 70.0       # px, plausible inter-mark spacing on a full warp
MARK_PITCH_MAX = 110.0
MARK_FIT_TOLERANCE = 18.0   # px, max offset of a real mark from its grid slot
MARK_MIN_REAL = 23          # require >= 23/25 real marks per margin to accept
MARK_MARGIN_FRAC = 0.15     # search the outer 15% of width on each side
MARK_AREA_MIN = 200         # px^2, smallest accepted timing-mark blob (canonical)
MARK_AREA_MAX = 6000        # px^2, largest

COLUMN_FRACTIONS = [0.0] * 15  # PLACEHOLDER — calibrated in a later task

# ── OCR zones (x1, y1, x2, y2) in canonical image ───────────────────
# Measured from the PUP-Lopez BSA reference template.
#
# Name box  — wide left field, "PRINT NAME IN BLOCK LETTERS"
# Zones are intentionally generous (±30 px vertical, ±20 px horizontal)
# to tolerate minor warp variance from phone-photo scans.
# MEASURED by cropping diag_warped.jpg: the handwriting baseline sits at
# y ≈ 250–330. The prior y1=315 zone captured only the box's bottom border
# line (no text), which is why "2023…" OCR'd as garbage. Name zone verified
# to read "Chaba Mac" cleanly at this range.
OCR_NAME_ZONE     = (95,   250, 1540, 330)
#
# Student number box — right field, format YYYY-XXXXX-LQ-0.
# Zone now captures the full "2023-00033-LQ-0". NOTE: handwritten digits
# remain unreliable under Tesseract regardless of crop — roster matching
# must tolerate OCR digit errors (fuzzy match / manual correction).
OCR_STUDENT_ZONE  = (1915, 250, 2495, 330)

# ── Bubble grid ──────────────────────────────────────────────────────
# Questions  1–25 : left column
# Questions 26–50 : middle column
# Questions 51–75 : right column
#
# Y-coordinate of row-1 bubble centre (after warp).
# MEASURED via measure.py from left/right timing marks on the warped
# reference scan: 25 marks at y = 722 … 2850. Row 1 centre = 722.
# (Prior hand-guessed values 395/565 were 150-330 px too high.)
GRID_TOP = 722

# Vertical distance (px) between consecutive row centres.
# MEASURED: (2850 − 722) / 24 = 88.7 px. Timing-mark spacing 87–90 px.
# (Prior guess 101 over-spaced the grid, drifting ~12 px/row off the bubbles.)
ROW_PITCH = 89

# X-coordinates of each choice (A=0, B=1, C=2, D=3, E=4) centre
# for each question-column group.
#
# MEASURED via measure.py: HoughCircles on the warped reference scan
# detected the printed bubble outlines; their x-centres cluster into the
# three column groups below. Inter-choice pitch = 66 px; inter-column
# gap ≈ 824 px. Column 2 detected cleanly as 5 circles (1137…1402);
# columns 1 and 3 reconstructed at the same 66 px pitch.
# (Prior hand-guessed pitch 73 and A-positions 409/1170/1931 were all off.)
COLUMN_CHOICE_X = [
    [ 312,  378,  445,  511,  578],  # Column 1 (Q  1–25): A  B  C  D  E
    [1137, 1203, 1270, 1336, 1402],  # Column 2 (Q 26–50): A  B  C  D  E
    [1960, 2027, 2093, 2160, 2226],  # Column 3 (Q 51–75): A  B  C  D  E
]

# Radius (px) of the sampling circle per bubble.
# MEASURED bubble radius ≈ 27 px (HoughCircles median). Sample radius is
# kept well inside the printed outline so an EMPTY bubble samples only the
# white interior (~0) rather than the dark stroke. Set to 18 (≈ 67 %).
BUBBLE_SAMPLE_RADIUS = 18

# Fill ratio threshold — bubble is "shaded" if dark_px / total_px > this.
# Empty bubble interiors (hollow circles) sample ~0.02–0.10 in JPEG scans.
# Pen-filled bubbles sample ~0.35–0.65. 0.30 sits comfortably between the
# two populations while guarding against JPEG-compressed lighter fills.
# History: 0.25 → "Double A,B,C" false positives (empty interiors exceeded it).
FILL_THRESHOLD = 0.30

# ── Faint-mark recovery (lighting-gradient fallback) ─────────────────
# Phone scans often light the upper/edge regions brighter, so a real pen
# fill there photographs as mid-gray and lands BELOW FILL_THRESHOLD
# (observed ~0.15–0.30 on the reference scan's top-right bubbles).
# When NO choice clears the absolute threshold, recover a choice only if
# it is both (a) at least REL_FILL_FLOOR filled and (b) at least
# REL_DOMINANCE × the next-darkest choice — i.e. unambiguously dominant.
# Recovered answers are returned AND flagged as "faint" issues so faculty
# can verify them. Genuinely blank rows (all choices ~equal-low) never fire.
REL_FILL_FLOOR = 0.15   # minimum fill for a relative-recovered answer
REL_DOMINANCE  = 2.0    # winner must be ≥ this × the runner-up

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
