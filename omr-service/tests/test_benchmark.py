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


from benchmark import score_question


class TestScoreQuestion:
    def test_correct_choice(self):
        assert score_question("A", "A", faint=False) == "correct"

    def test_correct_blank(self):
        # Both blank -> correct (predicted None matches expected '_').
        assert score_question(None, "_", faint=False) == "correct"

    def test_wrong_choice(self):
        assert score_question("B", "A", faint=False) == "wrong_choice"

    def test_missed_mark(self):
        # Expected a choice, predicted blank.
        assert score_question(None, "C", faint=False) == "missed_mark"

    def test_spurious_mark(self):
        # Expected blank, predicted a choice.
        assert score_question("D", "_", faint=False) == "spurious_mark"

    def test_double_correct(self):
        # Expected double-mark, predicted None with the double flagged via the BubbleIssue.
        # `score_question` receives predicted=None and a `double_flagged=True` signal.
        assert score_question(None, "X", faint=False, double_flagged=True) == "double_correct"

    def test_double_missed_silent_pick(self):
        # Expected double, predicted a single answer (the dangerous case).
        assert score_question("A", "X", faint=False) == "double_missed"

    def test_double_missed_silent_blank(self):
        # Expected double, predicted blank and no double flag -> double_missed.
        assert score_question(None, "X", faint=False) == "double_missed"

    def test_faint_flag_does_not_change_verdict(self):
        # faint is informational; the verdict only depends on choice match.
        assert score_question("A", "A", faint=True) == "correct"
        assert score_question("B", "A", faint=True) == "wrong_choice"
