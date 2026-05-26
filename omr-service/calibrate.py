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
