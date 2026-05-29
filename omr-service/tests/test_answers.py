import numpy as np
import pytest
from answers import extract_answers, BubbleIssue
from constants import FILL_THRESHOLD, CHOICES


def matrix_with(filled: dict[int, list[int]]) -> np.ndarray:
    """
    Build a (75, 5) matrix where `filled` maps 0-based question index
    to a list of 0-based choice indices that are shaded (fill = 0.8).
    All other cells = 0.05 (blank).
    """
    m = np.full((75, 5), 0.05, dtype=np.float32)
    for q_idx, choices in filled.items():
        for c_idx in choices:
            m[q_idx, c_idx] = 0.80
    return m


class TestExtractAnswers:
    def test_single_shaded_bubble_returns_choice(self):
        matrix = matrix_with({0: [0]})  # Q1 → A
        answers, issues = extract_answers(matrix)
        assert answers["1"] == "A"
        assert len(issues) == 0

    def test_blank_row_returns_null(self):
        matrix = matrix_with({})  # all blank
        answers, issues = extract_answers(matrix)
        assert answers["1"] is None
        assert len(issues) == 0

    def test_all_75_questions_present_in_output(self):
        matrix = matrix_with({})
        answers, issues = extract_answers(matrix)
        assert len(answers) == 75
        assert all(str(q) in answers for q in range(1, 76))

    def test_double_mark_generates_issue_and_returns_none(self):
        matrix = matrix_with({6: [0, 1]})  # Q7: both A and B shaded
        answers, issues = extract_answers(matrix)
        assert answers["7"] is None
        assert len(issues) == 1
        assert issues[0].question == 7
        assert issues[0].issue_type == "double"
        assert set(issues[0].choices) == {"A", "B"}

    def test_choice_e_detected_correctly(self):
        matrix = matrix_with({74: [4]})  # Q75 → E
        answers, issues = extract_answers(matrix)
        assert answers["75"] == "E"

    def test_highest_fill_wins_when_one_clearly_dominant(self):
        """One bubble at 0.80, another at 0.38 (just above threshold) → double issue."""
        matrix = matrix_with({0: [0]})
        matrix[0, 2] = 0.38  # Q1 choice C slightly above threshold too
        answers, issues = extract_answers(matrix)
        assert answers["1"] is None  # double-mark, no winner
        assert len(issues) == 1


class TestFaintRecovery:
    """Relative fallback for marks below the absolute threshold but clearly
    dominant in their row (handles phone-scan lighting gradients)."""

    def _blank(self) -> np.ndarray:
        return np.full((75, 5), 0.02, dtype=np.float32)

    def test_faint_dominant_mark_is_recovered_and_flagged(self):
        m = self._blank()
        m[0] = [0.20, 0.05, 0.04, 0.03, 0.02]  # A faint but dominant, all < 0.30
        answers, issues = extract_answers(m)
        assert answers["1"] == "A"
        faint = [i for i in issues if i.issue_type == "faint"]
        assert len(faint) == 1
        assert faint[0].question == 1
        assert faint[0].choices == ["A"]

    def test_faint_below_floor_stays_blank(self):
        m = self._blank()
        m[0] = [0.12, 0.05, 0.04, 0.03, 0.02]  # A below REL_FILL_FLOOR (0.15)
        answers, issues = extract_answers(m)
        assert answers["1"] is None
        assert len(issues) == 0

    def test_faint_ambiguous_stays_blank(self):
        m = self._blank()
        m[0] = [0.20, 0.18, 0.04, 0.03, 0.02]  # two close faint marks → not dominant
        answers, issues = extract_answers(m)
        assert answers["1"] is None
        assert len(issues) == 0

    def test_clean_blank_row_not_recovered(self):
        m = self._blank()  # all 0.02, no dominant choice
        answers, issues = extract_answers(m)
        assert answers["1"] is None
        assert len(issues) == 0

    def test_absolute_detection_takes_precedence_over_faint(self):
        m = self._blank()
        m[0] = [0.85, 0.20, 0.04, 0.03, 0.02]  # A clearly filled (absolute)
        answers, issues = extract_answers(m)
        assert answers["1"] == "A"
        assert len(issues) == 0  # clean absolute hit emits no faint flag
