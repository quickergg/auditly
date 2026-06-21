import logging
from pathlib import Path

import numpy as np

logger = logging.getLogger("omr.cnn")

_model = None  # singleton; loaded on first gray-zone call


def load_model(model_path: str | None = None):
    """Load BubbleCNN from disk on first call and cache it.

    Raises RuntimeError if torch is not installed.
    Raises FileNotFoundError if bubble_cnn.pt is absent.
    """
    global _model
    if _model is None:
        try:
            import torch
            from .model import BubbleCNN
        except ImportError as e:
            raise RuntimeError(
                "OMR CNN requires torch. "
                "Install: pip install torch --index-url https://download.pytorch.org/whl/cpu"
            ) from e
        path = Path(model_path) if model_path else Path(__file__).parent / "bubble_cnn.pt"
        m = BubbleCNN()
        m.load_state_dict(torch.load(str(path), map_location="cpu", weights_only=True))
        m.eval()
        _model = m
        logger.info("[cnn] model loaded from %s", path)
    return _model


def classify_gray_zone(roi_gray: np.ndarray) -> float:
    """Return P(filled) for a grayscale bubble ROI.

    Args:
        roi_gray: uint8 array, nominally 36×36.
                  Smaller arrays (edge-clamped) are center-padded.

    Returns:
        float in [0.0, 1.0]
    """
    import torch

    h, w = roi_gray.shape[:2]
    if h != 36 or w != 36:
        padded = np.zeros((36, 36), dtype=np.uint8)
        y_off = (36 - h) // 2
        x_off = (36 - w) // 2
        padded[y_off:y_off + h, x_off:x_off + w] = roi_gray
        roi_gray = padded

    t = torch.from_numpy(roi_gray.astype(np.float32) / 255.0).unsqueeze(0).unsqueeze(0)
    with torch.no_grad():
        return float(torch.sigmoid(load_model()(t)).item())


# ── Test helpers (never call in production code) ──────────────────────────────

def _set_model_for_testing(model) -> None:
    global _model
    _model = model


def _reset_model_for_testing() -> None:
    global _model
    _model = None
