"""
Grid measurement — derives the TRUE bubble grid geometry directly from a
warped canonical image, instead of guessing coordinates by hand.

Run AFTER diag.py (which writes diag_warped.jpg).

  python measure.py            # uses diag_warped.jpg
  python measure.py <path>     # measure a specific warped image

Reports:
  GRID_TOP, ROW_PITCH          — measured from left/right timing marks
  COLUMN_CHOICE_X (3 x 5)      — measured from detected bubble circles
  typical bubble radius
"""
import sys
import cv2
import numpy as np

from constants import CANONICAL_W, CANONICAL_H


def _cluster_1d(values, gap):
    """Group sorted scalar values into clusters separated by > gap. Return centers."""
    if len(values) == 0:
        return []
    values = sorted(values)
    clusters = [[values[0]]]
    for v in values[1:]:
        if v - clusters[-1][-1] <= gap:
            clusters[-1].append(v)
        else:
            clusters.append([v])
    return [int(round(np.mean(c))) for c in clusters]


def measure_rows(gray):
    """Find row y-centers from left + right edge timing marks."""
    _, binary = cv2.threshold(gray, 80, 255, cv2.THRESH_BINARY_INV)
    h, w = gray.shape

    # Timing marks live in the outer ~6% margins on left and right.
    left = binary[:, : int(w * 0.06)]
    right = binary[:, int(w * 0.94) :]
    margin = cv2.bitwise_or(left, np.zeros_like(left)) if left.shape == right.shape else left

    # Combine both margins' row darkness
    left_rows = (left > 0).sum(axis=1).astype(float)
    right_rows = (right > 0).sum(axis=1).astype(float)
    profile = left_rows + right_rows

    thresh = profile.max() * 0.4
    dark_ys = [y for y in range(h) if profile[y] > thresh]
    centers = _cluster_1d(dark_ys, gap=20)
    return centers


def measure_columns(gray):
    """Detect printed bubble circles and cluster their x-centers into 15 columns."""
    blurred = cv2.medianBlur(gray, 5)
    circles = cv2.HoughCircles(
        blurred, cv2.HOUGH_GRADIENT, dp=1, minDist=40,
        param1=80, param2=22, minRadius=18, maxRadius=45,
    )
    if circles is None:
        return [], [], None
    circles = np.round(circles[0]).astype(int)
    xs = [c[0] for c in circles]
    radii = [c[2] for c in circles]
    col_centers = _cluster_1d(xs, gap=40)
    return col_centers, circles, int(np.median(radii)) if radii else None


def main(path="diag_warped.jpg"):
    img = cv2.imread(path)
    if img is None:
        print(f"Cannot read {path} — run diag.py first.")
        return
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    print(f"warped: {img.shape[1]}x{img.shape[0]}")

    # ── Rows ──────────────────────────────────────────────────────────────
    rows = measure_rows(gray)
    print(f"\n=== Row centers from timing marks ({len(rows)} found) ===")
    print(rows)
    if len(rows) >= 2:
        diffs = np.diff(rows)
        print(f"GRID_TOP  ~ {rows[0]}")
        print(f"ROW_PITCH ~ {np.median(diffs):.1f}  (min={diffs.min()}, max={diffs.max()})")

    # ── Columns ───────────────────────────────────────────────────────────
    col_centers, circles, radius = measure_columns(gray)
    print(f"\n=== Bubble column x-centers ({len(col_centers)} clusters; expect 15) ===")
    print(col_centers)
    print(f"median bubble radius ~ {radius}")

    if len(col_centers) == 15:
        groups = [col_centers[0:5], col_centers[5:10], col_centers[10:15]]
        print("\nMeasured COLUMN_CHOICE_X:")
        for i, g in enumerate(groups):
            pitch = np.median(np.diff(g))
            print(f"  Col{i+1}: {g}   (pitch ~ {pitch:.1f})")
    else:
        print("\n(Did not get exactly 15 columns — Hough params may need tuning,")
        print(" or some columns merged/split. Raw centers above still informative.)")

    # ── Annotated detection image ─────────────────────────────────────────
    if circles is not None:
        vis = img.copy()
        for x, y, r in circles:
            cv2.circle(vis, (x, y), r, (0, 255, 0), 2)
        for y in rows:
            cv2.line(vis, (0, y), (img.shape[1], y), (255, 0, 0), 1)
        cv2.imwrite("measure_detected.jpg", vis)
        print("\nmeasure_detected.jpg saved (green=detected circles, blue=row lines)")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "diag_warped.jpg")
