import pytest
from benchmark import classify_sheet_outcome


class TestClassifySheetOutcome:
    def test_should_accept_accepted_all_correct(self):
        assert classify_sheet_outcome(True, True, True) == "correctly_accepted"

    def test_should_accept_accepted_wrong(self):
        assert classify_sheet_outcome(True, True, False) == "accepted_wrong"

    def test_should_accept_rejected(self):
        assert classify_sheet_outcome(True, False, True) == "false_reject"
        assert classify_sheet_outcome(True, False, False) == "false_reject"

    def test_should_not_accept_accepted(self):
        # should_accept=0 + accepted -> false_accept regardless of answer correctness
        assert classify_sheet_outcome(False, True, True) == "false_accept"
        assert classify_sheet_outcome(False, True, False) == "false_accept"

    def test_should_not_accept_rejected(self):
        assert classify_sheet_outcome(False, False, True) == "correctly_rejected"
        assert classify_sheet_outcome(False, False, False) == "correctly_rejected"
