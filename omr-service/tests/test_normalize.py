import numpy as np
import cv2
from normalize import flat_field


def test_flattens_lighting_gradient():
    """A white sheet with a strong brightness gradient should normalize to
    near-uniform brightness (the gradient is removed)."""
    h, w = 600, 600
    # Horizontal gradient from dark-ish to bright across a blank sheet.
    grad = np.tile(np.linspace(120, 255, w).astype(np.uint8), (h, 1))
    img = cv2.cvtColor(grad, cv2.COLOR_GRAY2BGR)

    flat = flat_field(img)

    # Before: wide spread across columns. After: near-uniform (low std).
    assert flat.std() < grad.std()
    assert flat.mean() > 230   # blank area normalizes toward white


def test_preserves_dark_marks():
    """A dark mark on a shaded background stays clearly dark after flat-field."""
    img = np.full((400, 400, 3), 160, np.uint8)        # shaded gray sheet
    cv2.circle(img, (200, 200), 25, (0, 0, 0), -1)     # a filled bubble
    flat = flat_field(img)
    assert int(flat[200, 200]) < 100                   # mark still dark
    assert int(flat[50, 50]) > 200                     # background brightened
