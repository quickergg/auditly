import numpy as np
import pytest

torch = pytest.importorskip("torch")
from cnn.model import BubbleCNN
from cnn.inference import classify_gray_zone, _set_model_for_testing, _reset_model_for_testing


@pytest.fixture(autouse=True)
def inject_model():
    m = BubbleCNN()
    m.eval()
    _set_model_for_testing(m)
    yield
    _reset_model_for_testing()


class TestClassifyGrayZone:
    def test_returns_float(self):
        roi = np.zeros((36, 36), dtype=np.uint8)
        assert isinstance(classify_gray_zone(roi), float)

    def test_dark_roi_in_range(self):
        roi = np.zeros((36, 36), dtype=np.uint8)
        assert 0.0 <= classify_gray_zone(roi) <= 1.0

    def test_bright_roi_in_range(self):
        roi = np.full((36, 36), 255, dtype=np.uint8)
        assert 0.0 <= classify_gray_zone(roi) <= 1.0

    def test_edge_clamped_roi_padded_to_36x36(self):
        roi = np.zeros((20, 30), dtype=np.uint8)  # smaller than 36×36
        assert 0.0 <= classify_gray_zone(roi) <= 1.0
