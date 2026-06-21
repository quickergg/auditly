import pytest

torch = pytest.importorskip("torch")
from cnn.model import BubbleCNN


class TestBubbleCNN:
    @pytest.fixture
    def model(self):
        return BubbleCNN()

    def test_output_shape_single(self, model):
        x = torch.zeros(1, 1, 36, 36)
        assert model(x).shape == (1, 1)

    def test_output_shape_batch(self, model):
        x = torch.zeros(8, 1, 36, 36)
        assert model(x).shape == (8, 1)

    def test_output_is_float32(self, model):
        x = torch.zeros(1, 1, 36, 36)
        assert model(x).dtype == torch.float32

    def test_sigmoid_in_unit_interval(self, model):
        x = torch.ones(1, 1, 36, 36)
        p = torch.sigmoid(model(x)).item()
        assert 0.0 <= p <= 1.0

    def test_parameter_count_under_50k(self, model):
        n = sum(p.numel() for p in model.parameters())
        assert n < 50_000, f"got {n} params"
