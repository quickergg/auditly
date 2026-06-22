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
#
# Empirical recalibration 2026-06-09 against real 3024×4032 captures:
#   largest fiducial (BL):  ~4 916 px² at scale≈1.0 (after page crop)
#   smallest fiducial (TR): ~3 100–3 308 px² at scale≈1.0
# 4 000 put TR below threshold; primary detection found only 2–3
# fiducials and relied on the page-corner fallback for the rest.
# 2 800 admits all four fiducials with ~10% safety margin below 3 100.
# Timing marks (≤ 2 200 px²) remain well below the new threshold.
FIDUCIAL_MIN_AREA = 2800   # px² canonical  (timing marks: ≤ 2 200)
FIDUCIAL_MAX_AREA = 25000  # px² canonical  (corner fiducials: ≈ 8 000–10 000)

# ── Fiducial-to-page-edge inset (page-corner fallback) ───────────────
# Canonical-pixel distance from the physical paper edge to the fiducial
# centroid, measured from reference scan 721a1abe (3024×4032, page=crop,
# 4 real fiducials). X mean = 70 px (std 10), Y mean = 66 px (std 23).
# These are empirical defaults — see spec §7.4 for re-measurement criteria.
FIDUCIAL_INSET_X_CANONICAL = 70   # canonical px, x-axis
FIDUCIAL_INSET_Y_CANONICAL = 66   # canonical px, y-axis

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

# ── Per-scan column detection ────────────────────────────────────────
# Columns are detected per scan (not fixed), because bubble-to-mark positions
# are NOT scan-invariant under paper curvature. The row-band dark profile is
# split into 3 page-column bands; within each band A_center = x_lo + ring_r and
# E_center = x_hi - ring_r, with 5 choices evenly spaced.
BUBBLE_RING_RADIUS = 27     # px, printed bubble outline radius (canonical)
COL_BAND_MERGE_GAP = 120    # px, dips smaller than this stay within one band
COL_BAND_MIN_WIDTH = 180    # px, a page-column band must be at least this wide
COL_DARK_FRAC = 0.08        # band activity threshold = this * profile max

# Inside each merged column band, sub-segments whose profile peak is below
# COL_BAND_PEAK_RATIO * strongest_sub_peak are treated as noise (e.g. row-
# number text printed adjacent to a bubble column) and excluded from the
# band's extent.
#
# Measured ratios on PUP-Lopez BSA crop-path scans:
#   text-peak : strongest-sub-peak       = 0.27, 0.32, 0.33  (must REJECT)
#   empty-outline : filled-bubble peak   = 0.55, 0.58         (must KEEP)
#
# At 0.40:
#   text-rejection margin = 0.07 above worst-text 0.33 (21% relative)
#   empty-keep margin     = 0.15 below worst-keep 0.55 (27% relative)
#
# Asymmetric in favour of keeping legitimate bubble columns. False-positive
# text admission is caught downstream by col_spacing_diff; false-negative
# bubble rejection has no such backstop.
COL_BAND_PEAK_RATIO = 0.40

# ── Confidence gate thresholds (reject poor scans) ───────────────────
# Validated separation: all-A pitch-diff 0.0% / spacing-diff 0.2% (ACCEPT);
# all-B (crumpled) 8.0% / 11.5% (REJECT).
CONF_MARK_PITCH_DIFF_MAX = 0.06   # L vs R timing-mark pitch relative diff
CONF_COL_SPACING_DIFF_MAX = 0.08  # page-column center spacing relative diff
CONF_COL_PITCH_MIN = 55.0         # intra-band choice pitch bounds
CONF_COL_PITCH_MAX = 80.0
CONF_MIN_CLASSIFIABLE = 0.85      # ≥85% of questions must be clearly mark-or-blank

# ── Paper-first page detection ───────────────────────────────────────
# detect_page() in page_detect.py locates the answer sheet in the input
# image so that detect_fiducials() runs on an image whose dimensions
# approximate the page (its area-filter scaling assumes this). All five
# gates are INITIAL DEFAULTS derived from a small empirical sample
# (IMG_4828, IMG_4828CROP, IMG_5319, all-A pen, all-B pen reference).
# Tuning trigger: >= 2 valid scans failing the same gate.

# Smallest area fraction that can plausibly be a page. Rejects sub-15% noise.
PAGE_AREA_FRAC_MIN = 0.15

# minAreaRect short/long side ratio gate. Letter portrait is 0.773.
# Empirical recalibration 2026-06-08 against ~64 scans on disk
# (benchmark_dataset + uploads, with disk duplicates):
#   observed admissible band: 0.6783 - 0.8657
#   reject outlier cluster:   0.9261 - 0.9978
# The 0.65 / 0.90 bounds admit the entire admissible band with ~3%
# safety margin and still cleanly reject the outlier cluster.
# Non-page rectangles (phones ~0.46, credit cards ~0.63) remain rejected.
PAGE_SHAPE_RATIO_MIN = 0.65
PAGE_SHAPE_RATIO_MAX = 0.90

# Rectangularity = contour_area / minAreaRect_area.
# Empirical recalibration 2026-06-09 against 23 scans on disk
# (benchmark_dataset + uploads):
#   passing scans (clean pages):                >= 0.91
#   valid captures with imperfect segmentation:  0.80–0.89
#   IMG_4828 (glare merges into contour):         0.799  (correctly excluded)
#   IMG_5320 (similarly distorted):               0.799  (correctly excluded)
# 0.80 admits the entire 0.80–0.89 cluster while keeping the two known-bad
# scans excluded. Downstream confidence gate catches bad warps from looser
# crops; the page-corner fallback supplies fiducials when primary detection
# returns <4 candidates.
PAGE_RECTANGULARITY_MIN = 0.80

# Above this area fraction the page already fills the frame and the
# existing pipeline works without cropping. Conservative starting point;
# real safe-boundary lies somewhere in the 67-92% data gap. Bias when
# tuning: prefer LOWER (more cropping) once we have data in that range.
PAGE_PASS_THROUGH_FRAC_MIN = 0.90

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
# Re-measured 2026-05-30 after the answer-sheet layout was resized — both
# boxes are now noticeably larger and the name box extends much further left.
# Outer box rectangles detected from diag_warped.jpg via Canny + contour:
#   NAME outer:    (11, 239, 1540, 350)   w=1529 h=111
#   STUDENT outer: (1861, 238, 2540, 349) w= 679 h=111
# Insets of ~20 px keep the printed border out of the crop while still
# capturing the full handwriting. Verified by feeding the crops to Tesseract:
# NAME → "Chaba Mac", STUDENT → "2023-00033 -LQ-0" (handwritten digits
# now legible end-to-end; roster matcher tolerates the spacing).
OCR_NAME_ZONE     = (35,   260, 1515, 333)
#
# Student number box — right field, format YYYY-XXXXX-LQ-0.
OCR_STUDENT_ZONE  = (1876, 253, 2525, 334)

# ── Bubble grid ──────────────────────────────────────────────────────
# Bubble ROW and COLUMN positions are detected PER SCAN (see grid.py:
# timing-mark rows + per-page-column band detection). There are no fixed
# GRID_TOP / ROW_PITCH / COLUMN_CHOICE_X constants — those were removed
# because bubble-to-mark positions are not scan-invariant under curvature.

# Radius (px) of the sampling circle per bubble.
# MEASURED bubble radius ≈ 27 px (HoughCircles median). Sample radius is
# kept well inside the printed outline so an EMPTY bubble samples only the
# white interior (~0) rather than the dark stroke. Set to 18 (≈ 67 %).
BUBBLE_SAMPLE_RADIUS = 18

# Grayscale cutoff used by compute_fill_ratio: pixels darker than this count
# as "ink" toward the fill ratio. The original 128 was tuned for pen ink
# (gray ~30–60) and rejected real PENCIL marks (graphite ~140 — above 128,
# so counted as paper). On the pencil reference, raising to 170 jumped
# whole-sheet detection from 12/75 to 71/75 unique answers; on the all-A
# pen scan it jumped from 65/75 to 74/75. Empty-bubble max stays at ~0.25,
# well below FILL_THRESHOLD (0.30). 180 reads slightly better but shrinks
# the empty margin to 0.025 — too tight for noisier real-world scans.
BUBBLE_DARK_THRESHOLD = 170

# Fill ratio threshold — bubble is "shaded" if dark_px / total_px > this.
# Empty bubble interiors (hollow circles) sample ~0.02–0.10 in JPEG scans
# (at threshold BUBBLE_DARK_THRESHOLD). Pen/pencil fills land 0.5–1.0.
# 0.30 sits well above empty-bubble noise and well below real fills.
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

# ── CNN gray-zone thresholds ──────────────────────────────────────────
# Conservative priors; recompute from evaluate.py output before
# enabling OMR_USE_CNN=true in production. Bubbles whose fill_ratio
# falls in [GRAY_ZONE_LOW, GRAY_ZONE_HIGH] are passed to the CNN;
# all others are classified by the heuristic only.
GRAY_ZONE_LOW  = 0.12   # recompute from evaluate.py before production
GRAY_ZONE_HIGH = 0.31   # recompute from evaluate.py before production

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
