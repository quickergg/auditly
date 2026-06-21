from constants import GRAY_ZONE_LOW, GRAY_ZONE_HIGH


class TestGrayZoneConstants:
    def test_gray_zone_low_is_float(self):
        assert isinstance(GRAY_ZONE_LOW, float)

    def test_gray_zone_high_is_float(self):
        assert isinstance(GRAY_ZONE_HIGH, float)

    def test_ordering(self):
        assert 0.0 < GRAY_ZONE_LOW < GRAY_ZONE_HIGH < 1.0
