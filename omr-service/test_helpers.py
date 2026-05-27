"""
Shared test helpers for omr-service tests.
"""
import numpy as np
import cv2


def make_synthetic_sheet_bytes(*, width: int = 850, height: int = 1100) -> bytes:
    """
    Build a minimal synthetic answer sheet with 4 corner fiducial squares.

    Returns raw JPEG bytes suitable for process_image() or /process upload.
    Fiducials: 30px black squares, 100px from each corner.
    """
    fid_size = 30
    margin = 100
    img = np.ones((height, width, 3), dtype=np.uint8) * 255
    for (x, y) in [
        (margin, margin),
        (width - margin - fid_size, margin),
        (margin, height - margin - fid_size),
        (width - margin - fid_size, height - margin - fid_size),
    ]:
        cv2.rectangle(img, (x, y), (x + fid_size, y + fid_size), (0, 0, 0), -1)
    _, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 95])
    return buf.tobytes()
