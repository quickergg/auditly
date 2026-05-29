"""
Answer extraction logic from fill-ratio matrix.

Takes a (75, 5) fill-ratio matrix and returns a clean answer dict
plus a list of issues (double-marked rows, etc.).
"""

from dataclasses import dataclass
from typing import Literal
import numpy as np
from constants import FILL_THRESHOLD, CHOICES, REL_FILL_FLOOR, REL_DOMINANCE


@dataclass
class BubbleIssue:
    question: int                           # 1-based question number
    issue_type: Literal["double", "faint"]  # "double" = multi-mark (no answer);
                                            # "faint" = low-fill answer recovered, verify
    choices: list[str]             # which choices are shaded (e.g. ["A", "B"])

    def to_dict(self) -> dict:
        return {
            "question": self.question,
            "issue_type": self.issue_type,
            "choices": self.choices,
        }


def _recover_faint(row: np.ndarray) -> int | None:
    """Return the index of a faint-but-dominant choice, or None.

    Used only when no choice clears the absolute FILL_THRESHOLD. The darkest
    choice is accepted only when it is both at least REL_FILL_FLOOR filled and
    at least REL_DOMINANCE × the runner-up — so genuinely blank rows (all
    choices ~equal-low) and ambiguous rows (two close marks) stay blank.
    """
    order = np.argsort(row)[::-1]      # indices, darkest first
    top, second = int(order[0]), int(order[1])
    top_v, second_v = float(row[top]), float(row[second])

    if top_v < REL_FILL_FLOOR:
        return None
    if top_v < REL_DOMINANCE * second_v:
        return None
    return top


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
            # No choice clears the absolute threshold. Attempt relative
            # recovery: accept the darkest choice only if it is clearly
            # dominant (handles bright-region pen fills photographed as gray).
            recovered = _recover_faint(row)
            if recovered is None:
                answers[str(q_num)] = None
            else:
                answers[str(q_num)] = CHOICES[recovered]
                issues.append(BubbleIssue(
                    question=q_num,
                    issue_type="faint",
                    choices=[CHOICES[recovered]],
                ))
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
