"""
Dataset utilities for CNN bubble classifier training.

Public API:
  extract_roi(gray, cx, cy, radius=18) -> np.ndarray  (36×36 center-padded)
  parse_manifest_row(row: dict) -> dict
  labels_from_answer_str(answers: str) -> list[list | None]
  load_manifest(path: Path) -> list[dict]
  BubbleDataset(dataset_dir: Path)  — PyTorch Dataset
"""
import csv
from pathlib import Path

import cv2
import numpy as np

CHOICES = ["A", "B", "C", "D", "E"]


def extract_roi(gray: np.ndarray, cx: int, cy: int, radius: int = 18) -> np.ndarray:
    """Extract and center-pad a (radius*2) × (radius*2) ROI from *gray*.

    Uses the same sampling region as compute_fill_ratio() so the CNN sees
    identical pixels to the heuristic. Edge-clamped ROIs are center-padded
    with zeros to preserve spatial alignment.
    """
    d = radius * 2
    y1 = max(0, cy - radius)
    y2 = min(gray.shape[0], cy + radius)
    x1 = max(0, cx - radius)
    x2 = min(gray.shape[1], cx + radius)
    patch = gray[y1:y2, x1:x2]
    if patch.shape == (d, d):
        return patch.copy()
    padded = np.zeros((d, d), dtype=np.uint8)
    y_off = (d - patch.shape[0]) // 2
    x_off = (d - patch.shape[1]) // 2
    padded[y_off:y_off + patch.shape[0], x_off:x_off + patch.shape[1]] = patch
    return padded


def parse_manifest_row(row: dict) -> dict:
    """Convert a raw manifest.csv DictReader row to typed fields."""
    return {
        "filename":      row["filename"].strip(),
        "should_accept": row["should_accept"].strip() == "1",
        "answers":       row["answers"].strip(),
        "conditions":    row.get("conditions", ""),
        "notes":         row.get("notes", ""),
    }


def labels_from_answer_str(answers: str) -> list[list | None]:
    """Convert 75-char answer string to per-question label lists.

    Returns a list of 75 elements, each either:
      - list of (choice_idx, label) for all 5 choices, or
      - None for double-marked questions ('X') → exclude from dataset

    'filled' labels the chosen answer; 'empty' labels the other 4.
    Blank ('_') makes all 5 choices 'empty'.
    """
    if len(answers) != 75:
        raise ValueError(f"answer string must be 75 chars, got {len(answers)}")
    result: list[list | None] = []
    for char in answers:
        if char == "X":
            result.append(None)
        elif char == "_":
            result.append([(i, "empty") for i in range(5)])
        elif char in CHOICES:
            fi = CHOICES.index(char)
            result.append([(i, "filled" if i == fi else "empty") for i in range(5)])
        else:
            raise ValueError(f"unknown answer character: {char!r}")
    return result


def load_manifest(manifest_path: Path) -> list[dict]:
    """Load and parse all rows from manifest.csv."""
    rows = []
    with open(manifest_path, newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            if row.get("filename", "").strip():
                rows.append(parse_manifest_row(row))
    return rows


class BubbleDataset:
    """PyTorch-compatible dataset loading 36×36 PNGs from cnn_dataset/.

    Expects the layout produced by export_dataset.py:
        cnn_dataset/filled/*.png
        cnn_dataset/empty/*.png

    samples: list of (Path, int) where int is 1=filled, 0=empty.
    """

    def __init__(self, dataset_dir: Path) -> None:
        import torch
        self._torch = torch
        self.samples: list[tuple[Path, int]] = []
        for label_name, label_idx in [("filled", 1), ("empty", 0)]:
            subdir = dataset_dir / label_name
            if subdir.exists():
                for p in sorted(subdir.glob("*.png")):
                    self.samples.append((p, label_idx))

    def __len__(self) -> int:
        return len(self.samples)

    def __getitem__(self, idx: int):
        path, label = self.samples[idx]
        img = cv2.imread(str(path), cv2.IMREAD_GRAYSCALE)
        if img is None:
            raise FileNotFoundError(f"Cannot read ROI: {path}")
        tensor = self._torch.from_numpy(img.astype(np.float32) / 255.0).unsqueeze(0)
        return tensor, self._torch.tensor(float(label))
