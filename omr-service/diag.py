"""
Calibration diagnostic — runs the real pipeline on a scan and prints
per-question fill ratios so you can verify COLUMN_CHOICE_X without needing
calibrate.py or a GUI.

Usage:
  python diag.py              # auto-discovers newest file under ../uploads/omr/
  python diag.py <path>       # use a specific scan file

Outputs:
  diag_warped.jpg     — perspective-corrected canonical image
  diag_overlay.jpg    — warped image with labelled sampling circles (A–E per row)
  diag_fills.txt      — full 75×5 fill-ratio matrix
  stdout              — fiducial corners, fill matrix, coarse dark profiles
"""
import os
import sys
import glob
import cv2
import numpy as np

from fiducial import detect_fiducials, warp_to_canonical
from bubbles import sample_all_bubbles
from constants import (
    CANONICAL_W, CANONICAL_H,
    GRID_TOP, ROW_PITCH, COLUMN_CHOICE_X,
    BUBBLE_SAMPLE_RADIUS, FILL_THRESHOLD,
    CHOICES,
)


def _find_newest_upload() -> str | None:
    """Return the most recently modified image file under ../uploads/omr/."""
    base = os.path.join(os.path.dirname(__file__), "..", "uploads", "omr")
    patterns = ["**/*.jpg", "**/*.jpeg", "**/*.png"]
    files = []
    for pat in patterns:
        files.extend(glob.glob(os.path.join(base, pat), recursive=True))
    if not files:
        return None
    return max(files, key=os.path.getmtime)


def main(path: str | None = None) -> None:
    if path is None:
        path = _find_newest_upload()
        if path is None:
            print("No upload found under ../uploads/omr/ — pass a path explicitly.")
            return
        print(f"Auto-discovered: {path}")

    raw = open(path, "rb").read()
    arr = np.frombuffer(raw, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        print(f"Failed to decode image: {path}")
        return
    print(f"decoded: {img.shape[1]}x{img.shape[0]}")

    corners = detect_fiducials(img)
    if corners is None:
        print("FIDUCIAL DETECTION FAILED")
        return
    print("fiducials (tl,tr,br,bl):", [[round(float(c[0])), round(float(c[1]))] for c in corners])

    warped = warp_to_canonical(img, corners)
    cv2.imwrite("diag_warped.jpg", warped)
    print(f"warped saved: {warped.shape[1]}x{warped.shape[0]}")

    # ── Per-question fill ratios ──────────────────────────────────────────
    matrix = sample_all_bubbles(warped)  # (75, 5) float32

    print(f"\n=== Fill ratio matrix (threshold={FILL_THRESHOLD}) ===")
    header = f"{'Q':>4}  {'A':>6} {'B':>6} {'C':>6} {'D':>6} {'E':>6}   detected"
    print(header)
    print("-" * len(header))

    lines = [header, "-" * len(header)]
    for q_idx in range(75):
        row = matrix[q_idx]
        shaded = [CHOICES[i] for i, v in enumerate(row) if v > FILL_THRESHOLD]
        if len(shaded) == 1:
            detected = shaded[0]
        elif len(shaded) == 0:
            detected = "blank"
        else:
            detected = f"DOUBLE({''.join(shaded)})"
        vals = "  ".join(f"{v:6.3f}" for v in row)
        line = f"{q_idx+1:>4}  {vals}   {detected}"
        print(line)
        lines.append(line)

    with open("diag_fills.txt", "w") as f:
        f.write("\n".join(lines) + "\n")
    print(f"\nfill matrix saved: diag_fills.txt")

    # ── Summary counts ────────────────────────────────────────────────────
    detected_count = sum(
        1 for q in range(75)
        if sum(1 for v in matrix[q] if v > FILL_THRESHOLD) == 1
    )
    double_count = sum(
        1 for q in range(75)
        if sum(1 for v in matrix[q] if v > FILL_THRESHOLD) > 1
    )
    blank_count = 75 - detected_count - double_count
    print(f"\nSummary: {detected_count} clean | {double_count} double | {blank_count} blank")

    # ── Labelled overlay ──────────────────────────────────────────────────
    overlay = warped.copy()
    font = cv2.FONT_HERSHEY_SIMPLEX
    for col_idx, col_xs in enumerate(COLUMN_CHOICE_X):
        for row_idx in range(25):
            cy = GRID_TOP + row_idx * ROW_PITCH
            q_idx = col_idx * 25 + row_idx
            for choice_idx, cx in enumerate(col_xs):
                fill = matrix[q_idx, choice_idx]
                color = (0, 200, 0) if fill > FILL_THRESHOLD else (0, 0, 255)
                cv2.circle(overlay, (cx, cy), BUBBLE_SAMPLE_RADIUS, color, 2)
                label = CHOICES[choice_idx]
                cv2.putText(overlay, label, (cx - 7, cy + 5), font, 0.35, color, 1, cv2.LINE_AA)
    cv2.imwrite("diag_overlay.jpg", overlay)
    print("overlay saved — green=filled, red=empty (diag_overlay.jpg)")

    # ── Coarse vertical dark profile ──────────────────────────────────────
    gray = cv2.cvtColor(warped, cv2.COLOR_BGR2GRAY)
    band = gray[:, 350:2250]
    dark_per_row = (band < 100).sum(axis=1).astype(float) / band.shape[1]
    print("\n=== Vertical dark profile (rows >3% dark in x=350-2250 band) ===")
    ys = [y for y in range(0, CANONICAL_H, 4) if dark_per_row[y] > 0.03]
    runs = []
    if ys:
        start = prev = ys[0]
        for y in ys[1:]:
            if y - prev <= 12:
                prev = y
            else:
                runs.append((start, prev))
                start = prev = y
        runs.append((start, prev))
    for a, b in runs:
        mid = (a + b) // 2
        print(f"  y={a}-{b} (center {mid})  peak_dark={dark_per_row[a:b+1].max():.2f}")

    # ── Coarse horizontal dark profile ───────────────────────────────────
    gband = gray[GRID_TOP - 60:GRID_TOP + 24 * ROW_PITCH + 60, :]
    dark_per_col = (gband < 100).sum(axis=0).astype(float) / gband.shape[0]
    print("\n=== Horizontal dark profile (cols >5% dark in grid y-band) ===")
    xs = [x for x in range(0, CANONICAL_W, 4) if dark_per_col[x] > 0.05]
    runs = []
    if xs:
        start = prev = xs[0]
        for x in xs[1:]:
            if x - prev <= 12:
                prev = x
            else:
                runs.append((start, prev))
                start = prev = x
        runs.append((start, prev))
    for a, b in runs:
        mid = (a + b) // 2
        print(f"  x={a}-{b} (center {mid})  peak_dark={dark_per_col[a:b+1].max():.2f}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else None)
