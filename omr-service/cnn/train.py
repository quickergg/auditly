"""
Train BubbleCNN on cnn_dataset/.

Usage (from omr-service/):
    python -m cnn.train
    python -m cnn.train --epochs 80 --output cnn/bubble_cnn.pt
    python -m cnn.train --smoke-test   # 1 epoch on synthetic data

Options:
    --dataset-dir   default: cnn_dataset
    --epochs        default: 80
    --patience      default: 10
    --batch-size    default: 64
    --lr            default: 1e-3
    --output        default: cnn/bubble_cnn.pt
    --smoke-test    train 1 epoch on 128 synthetic samples and exit
"""
import argparse
import math
import random
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
from torch.utils.data import DataLoader, Subset, random_split


# ── Augmentation ──────────────────────────────────────────────────────────────

def _augment(img: torch.Tensor) -> torch.Tensor:
    """Random augmentation for a single (1, 36, 36) float32 tensor."""
    # Brightness / contrast ±20%
    alpha = 1.0 + random.uniform(-0.2, 0.2)
    beta  = random.uniform(-0.1, 0.1)
    img = torch.clamp(img * alpha + beta, 0.0, 1.0)
    # Gaussian noise σ ≤ 5/255
    img = torch.clamp(img + torch.randn_like(img) * (5.0 / 255.0), 0.0, 1.0)
    # Horizontal flip (30%)
    if random.random() < 0.30:
        img = img.flip(-1)
    # Rotation ±5° via affine grid
    angle = random.uniform(-5, 5) * math.pi / 180
    cos_a, sin_a = math.cos(angle), math.sin(angle)
    theta = torch.tensor([[cos_a, -sin_a, 0.0], [sin_a, cos_a, 0.0]],
                          dtype=torch.float32).unsqueeze(0)
    grid = torch.nn.functional.affine_grid(theta, img.unsqueeze(0).shape, align_corners=False)
    img = torch.nn.functional.grid_sample(img.unsqueeze(0), grid,
                                           align_corners=False).squeeze(0)
    return img


# ── Dataset split ─────────────────────────────────────────────────────────────

def _scan_groups(dataset) -> dict[str, list[int]]:
    groups: dict[str, list[int]] = {}
    for idx, (path, _) in enumerate(dataset.samples):
        stem = path.stem.rsplit("_q", 1)[0]
        groups.setdefault(stem, []).append(idx)
    return groups


def scan_level_split(dataset, val_frac: float = 0.20, seed: int = 42):
    """Split by source image to prevent scan-level data leakage."""
    groups = _scan_groups(dataset)
    names  = sorted(groups.keys())
    rng    = random.Random(seed)
    rng.shuffle(names)
    n_val  = max(1, int(len(names) * val_frac))
    val_set = set(names[:n_val])
    train_idx, val_idx = [], []
    for name, idxs in groups.items():
        (val_idx if name in val_set else train_idx).extend(idxs)
    return Subset(dataset, train_idx), Subset(dataset, val_idx)


# ── Synthetic dataset (smoke-test only) ───────────────────────────────────────

class _SyntheticDataset:
    def __init__(self, n: int = 128):
        self.samples = [(Path(f"fake_{i}.png"), i % 2) for i in range(n)]

    def __len__(self):
        return len(self.samples)

    def __getitem__(self, idx):
        label = float(idx % 2)
        img = torch.full((1, 36, 36), 0.1 if label else 0.9)
        return img, torch.tensor(label)


# ── Training loop ─────────────────────────────────────────────────────────────

def train(
    dataset_dir: Path,
    output_path: Path,
    epochs: int = 80,
    patience: int = 10,
    batch_size: int = 64,
    lr: float = 1e-3,
    smoke_test: bool = False,
) -> None:
    from .model import BubbleCNN
    from .dataset import BubbleDataset

    if smoke_test:
        full = _SyntheticDataset(n=128)
        train_set, val_set = random_split(full, [100, 28])
        epochs = 1
        print("[smoke-test] 1 epoch on 128 synthetic samples")
    else:
        full = BubbleDataset(dataset_dir)
        if len(full) == 0:
            raise ValueError(f"No samples in {dataset_dir}. Run export_dataset.py first.")
        train_set, val_set = scan_level_split(full)
        print(f"Dataset: {len(full)} total ({len(train_set)} train / {len(val_set)} val)")

    n_filled = sum(1 for _, lbl in full.samples if lbl == 1)
    n_empty  = len(full) - n_filled
    pos_weight = torch.tensor([n_empty / max(n_filled, 1)], dtype=torch.float32)
    print(f"Class ratio: {n_empty} empty / {n_filled} filled -> pos_weight={pos_weight.item():.2f}")

    train_loader = DataLoader(train_set, batch_size=batch_size, shuffle=True)
    val_loader   = DataLoader(val_set,   batch_size=batch_size, shuffle=False)

    model     = BubbleCNN()
    criterion = nn.BCEWithLogitsLoss(pos_weight=pos_weight)
    optimizer = torch.optim.Adam(model.parameters(), lr=lr, weight_decay=1e-4)

    best_val, patience_left = float("inf"), patience

    for epoch in range(1, epochs + 1):
        model.train()
        train_loss = 0.0
        for imgs, labels in train_loader:
            imgs = torch.stack([_augment(img) for img in imgs])
            optimizer.zero_grad()
            loss = criterion(model(imgs).squeeze(1), labels)
            loss.backward()
            optimizer.step()
            train_loss += loss.item() * len(imgs)
        train_loss /= max(len(train_set), 1)

        model.eval()
        val_loss = 0.0
        with torch.no_grad():
            for imgs, labels in val_loader:
                val_loss += criterion(model(imgs).squeeze(1), labels).item() * len(imgs)
        val_loss /= max(len(val_set), 1)

        print(f"Epoch {epoch:3d}/{epochs}  train={train_loss:.4f}  val={val_loss:.4f}")

        if val_loss < best_val:
            best_val, patience_left = val_loss, patience
            output_path.parent.mkdir(parents=True, exist_ok=True)
            torch.save(model.state_dict(), output_path)
            print(f"  -> checkpoint saved (val={val_loss:.4f})")
        else:
            patience_left -= 1
            if patience_left <= 0:
                print(f"Early stopping at epoch {epoch}")
                break

    print(f"Done. Best val={best_val:.4f}. Model: {output_path}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dataset-dir", default="cnn_dataset")
    parser.add_argument("--epochs",      type=int,   default=80)
    parser.add_argument("--patience",    type=int,   default=10)
    parser.add_argument("--batch-size",  type=int,   default=64)
    parser.add_argument("--lr",          type=float, default=1e-3)
    parser.add_argument("--output",      default="cnn/bubble_cnn.pt")
    parser.add_argument("--smoke-test",  action="store_true")
    args = parser.parse_args()
    train(Path(args.dataset_dir), Path(args.output),
          args.epochs, args.patience, args.batch_size, args.lr, args.smoke_test)


if __name__ == "__main__":
    main()
