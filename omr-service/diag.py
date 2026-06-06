"""
Pipeline diagnostic — runs the real OMR pipeline on a scan and prints the
per-question fill matrix, the confidence metrics, and the accept/reject verdict.

Usage:
  python diag.py              # auto-discovers newest file under ../uploads/omr/
  python diag.py <path>       # use a specific scan file

Outputs:
  diag_warped.jpg     — perspective-corrected canonical image
  diag_overlay.jpg    — warped image with labelled sampling circles (A–E per row)
  diag_fills.txt      — full 75×5 fill-ratio matrix
  stdout              — fiducials, grid, confidence metrics, fill matrix
"""
import os
import sys
import glob
import cv2
import numpy as np

from fiducial import detect_fiducials_with_fallback, warp_to_canonical
from normalize import flat_field
from grid import detect_row_anchors, detect_column_centers, build_bubble_grid
from bubbles import sample_all_bubbles
from answers import extract_answers
from confidence import assess_confidence
from constants import BUBBLE_SAMPLE_RADIUS, FILL_THRESHOLD, CHOICES


def _find_newest_upload() -> str | None:
    base = os.path.join(os.path.dirname(__file__), "..", "uploads", "omr")
    files = []
    for pat in ("**/*.jpg", "**/*.jpeg", "**/*.png", "**/*.JPG"):
        files.extend(glob.glob(os.path.join(base, pat), recursive=True))
    return max(files, key=os.path.getmtime) if files else None


def main(path: str | None = None) -> None:
    if path is None:
        path = _find_newest_upload()
        if path is None:
            print("No upload found under ../uploads/omr/ — pass a path explicitly.")
            return
        print(f"Auto-discovered: {path}")

    img = cv2.imdecode(np.frombuffer(open(path, "rb").read(), np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        print(f"Failed to decode image: {path}")
        return
    print(f"decoded: {img.shape[1]}x{img.shape[0]}")

    fid_result = detect_fiducials_with_fallback(img, page_corners=None)
    if fid_result is None:
        print("FIDUCIAL DETECTION FAILED")
        return
    print("fiducials (tl,tr,br,bl):",
          [[round(float(c[0])), round(float(c[1]))] for c in fid_result.corners],
          f"(source={fid_result.source})")

    warped = warp_to_canonical(img, fid_result.corners)
    cv2.imwrite("diag_warped.jpg", warped)
    flat = flat_field(warped)
    gray = cv2.cvtColor(warped, cv2.COLOR_BGR2GRAY)

    det = detect_row_anchors(flat)
    if det.anchors is None:
        print(f"GRID (rows) FAILED: {det.reason}")
        return
    print(f"rows: 25 anchors  left_x={det.anchors[0][0][0]:.0f} right_x={det.anchors[0][1][0]:.0f}")

    column_centers = detect_column_centers(flat, det.anchors)
    matrix = None
    grid = None
    if column_centers is not None:
        grid = build_bubble_grid(det.anchors, column_centers)
        matrix = sample_all_bubbles(gray, grid)
        print("columns:", [round(c) for c in column_centers])
    else:
        print("columns: NOT DETECTED")

    conf = assess_confidence(gray, det.left_fit, det.right_fit, column_centers, matrix)
    print(f"\n=== CONFIDENCE: {'ACCEPT' if conf.ok else 'REJECT'} ===")
    for k, v in conf.metrics.items():
        print(f"  {k}: {v}")
    if not conf.ok:
        print(f"  reason: {conf.reason}")

    if matrix is None:
        return

    # ── Fill matrix ──────────────────────────────────────────────────────
    a, issues = extract_answers(matrix)
    header = f"{'Q':>4}  {'A':>6} {'B':>6} {'C':>6} {'D':>6} {'E':>6}   detected"
    lines = [header, "-" * len(header)]
    print(f"\n=== Fill matrix (threshold={FILL_THRESHOLD}) ===")
    print(header)
    for q in range(75):
        vals = "  ".join(f"{matrix[q, c]:6.3f}" for c in range(5))
        line = f"{q+1:>4}  {vals}   {a[str(q+1)] or 'blank'}"
        lines.append(line)
    with open("diag_fills.txt", "w") as f:
        f.write("\n".join(lines) + "\n")
    answered = sum(1 for v in a.values() if v is not None)
    print(f"... full matrix in diag_fills.txt")
    print(f"answered: {answered}/75  issues: {len(issues)}")

    # ── Labelled overlay ─────────────────────────────────────────────────
    overlay = warped.copy()
    font = cv2.FONT_HERSHEY_SIMPLEX
    for q in range(75):
        for c in range(5):
            cx, cy = int(round(grid[q, c, 0])), int(round(grid[q, c, 1]))
            color = (0, 200, 0) if matrix[q, c] > FILL_THRESHOLD else (0, 0, 255)
            cv2.circle(overlay, (cx, cy), BUBBLE_SAMPLE_RADIUS, color, 2)
            cv2.putText(overlay, CHOICES[c], (cx - 7, cy + 5), font, 0.35, color, 1, cv2.LINE_AA)
    cv2.imwrite("diag_overlay.jpg", overlay)
    print("overlay saved — green=filled, red=empty (diag_overlay.jpg)")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else None)
