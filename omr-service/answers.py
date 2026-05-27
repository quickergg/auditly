"""
Answer extraction logic from fill-ratio matrix.

Takes a (75, 5) fill-ratio matrix and returns a clean answer dict
plus a list of issues (double-marked rows, etc.).
"""

from dataclasses import dataclass
from typing import Literal
import numpy as np
from constants import FILL_THRESHOLD, CHOICES


@dataclass
class BubbleIssue:
    question: int                  # 1-based question number
    issue_type: Literal["double"]  # only "double" is ever emitted; blanks are null answers
    choices: list[str]             # which choices are shaded (e.g. ["A", "B"])

    def to_dict(self) -> dict:
        return {
            "question": self.question,
            "issue_type": self.issue_type,
            "choices": self.choices,
        }


def extract_answers(
    matrix: np.ndarray,
) -> tuple[dict[str, str | None], list[BubbleIssue]]:
    """
    Convert a (75, 5) fill-ratio matrix into answer dict + issue list.

    Args:
        matrix: fill-ratio array, shape (75, 5), values 0.0–1.0

    Returns:
        answers: dict mapping "1"–"75" → "A"|"B"|"C"|"D"|"E"|None
        issues:  list of BubbleIssue for any double-marked rows
    """
    answers: dict[str, str | None] = {}
    issues: list[BubbleIssue] = []

    for q_idx in range(75):
        q_num = q_idx + 1
        row = matrix[q_idx]
        shaded = [i for i, v in enumerate(row) if v > FILL_THRESHOLD]

        if len(shaded) == 0:
            answers[str(q_num)] = None
        elif len(shaded) == 1:
            answers[str(q_num)] = CHOICES[shaded[0]]
        else:
            # Double (or triple) mark — record issue, no clean answer
            answers[str(q_num)] = None
            issues.append(BubbleIssue(
                question=q_num,
                issue_type="double",
                choices=[CHOICES[i] for i in shaded],
            ))

    return answers, issues
