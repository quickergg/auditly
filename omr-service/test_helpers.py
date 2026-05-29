"""
Shared test helpers for omr-service tests.
"""
import numpy as np
import cv2

from constants import CANONICAL_W, CANONICAL_H, EXPECTED_ROWS

# Canonical-space layout the synthetic sheet is drawn at. Mirrors the validated
# reference geometry so the real detection pipeline reproduces these positions.
_FID = 90
_MARK = 40
_Y0, _PITCH = 722, 89
_LEFT_MARK_X, _RIGHT_MARK_X = 70, 2480
_COL_A = [312, 1137, 1960]   # page-column A x-centers
_CHOICE_PITCH = 66
_RING_R = 27


def _bubble_xy(q_idx: int, choice: int) -> tuple[int, int]:
    row = q_idx % 25
    page_col = q_idx // 25
    cx = _COL_A[page_col] + choice * _CHOICE_PITCH
    cy = _Y0 + row * _PITCH
    return cx, cy


def make_synthetic_sheet_bytes(*, filled: dict[int, int] | None = None) -> bytes:
    """
    Build a synthetic canonical-size answer sheet that passes the full pipeline:
    4 corner fiducials, 25 left + 25 right timing marks, and 75×5 printed bubble
    outlines in 3 page-columns. `filled` maps a 0-based question index to a
    0-based choice to paint that bubble solid (default: all blank).

    Returns raw JPEG bytes for process_image() / the /process endpoint.
    """
    img = np.ones((CANONICAL_H, CANONICAL_W, 3), dtype=np.uint8) * 255

    # Corner fiducials (~8100 px², within fiducial range)
    for (x, y) in [
        (10, 10),
        (CANONICAL_W - 10 - _FID, 10),
        (10, CANONICAL_H - 10 - _FID),
        (CANONICAL_W - 10 - _FID, CANONICAL_H - 10 - _FID),
    ]:
        cv2.rectangle(img, (x, y), (x + _FID, y + _FID), (0, 0, 0), -1)

    # Timing marks (1600 px²: below fiducial min, above mark min)
    for k in range(EXPECTED_ROWS):
        cy = _Y0 + k * _PITCH
        for mx in (_LEFT_MARK_X, _RIGHT_MARK_X):
            cv2.rectangle(img, (mx - _MARK // 2, cy - _MARK // 2),
                          (mx + _MARK // 2, cy + _MARK // 2), (0, 0, 0), -1)

    # Printed bubble outlines (rings) for all 75×5
    for q_idx in range(75):
        for choice in range(5):
            cx, cy = _bubble_xy(q_idx, choice)
            cv2.circle(img, (cx, cy), _RING_R, (0, 0, 0), 3)

    # Optional solid fills
    if filled:
        for q_idx, choice in filled.items():
            cx, cy = _bubble_xy(q_idx, choice)
            cv2.circle(img, (cx, cy), _RING_R - 4, (0, 0, 0), -1)

    _, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 95])
    return buf.tobytes()
