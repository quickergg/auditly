"""
Image normalization for the OMR pipeline.

Runs after perspective warp, before grid detection. Removes uneven lighting
(shadows / brightness gradients from phone photos) so that timing marks, bubble
outlines, and fills threshold consistently across the whole sheet.
"""
import cv2
import numpy as np

# Sigma of the Gaussian used to estimate the background illumination.
# Large enough to blur away marks/text (keeping only the lighting gradient).
FLAT_FIELD_SIGMA = 51


def flat_field(warped: np.ndarray) -> np.ndarray:
    """Flat-field illumination correction.

    Estimate the local background brightness with a heavy Gaussian blur, then
    divide the image by it. Evenly-lit areas stay ~unchanged; shadowed areas are
    brightened back toward white. Returns a single-channel uint8 image.
    """
    gray = cv2.cvtColor(warped, cv2.COLOR_BGR2GRAY) if warped.ndim == 3 else warped
    background = cv2.GaussianBlur(gray, (0, 0), sigmaX=FLAT_FIELD_SIGMA)
    # Avoid divide-by-zero; scale 255 maps "pixel == background" to white.
    background = np.maximum(background, 1)
    flat = cv2.divide(gray, background, scale=255)
    return flat.astype(np.uint8)
