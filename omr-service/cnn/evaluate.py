"""
Evaluate heuristic-only, CNN-only, hybrid, and oracle-CNN classifiers.

Usage (from omr-service/):
    python -m cnn.evaluate
    python -m cnn.evaluate --model cnn/bubble_cnn.pt
    python -m cnn.evaluate --smoke-test   # 2 benchmark scans, untrained weights

Prints:
  - Three-way + oracle accuracy / precision / recall / F1 table
  - Gray-zone reduction rate (% of bubbles that needed CNN)
  - Recommended GRAY_ZONE_LOW / GRAY_ZONE_HIGH for constants.py
"""
import argparse
from pathlib import Path

import numpy as np
import torch


def _metrics(true_labels: list, pred_labels: list) -> dict:
    tp = sum(t == 1 and p == 1 for t, p in zip(true_labels, pred_labels))
    fp = sum(t == 0 and p == 1 for t, p in zip(true_labels, pred_labels))
    tn = sum(t == 0 and p == 0 for t, p in zip(true_labels, pred_labels))
    fn = sum(t == 1 and p == 0 for t, p in zip(true_labels, pred_labels))
    n  = len(true_labels)
    acc  = (tp + tn) / n if n else 0.0
    prec = tp / (tp + fp) if (tp + fp) else 0.0
    rec  = tp / (tp + fn) if (tp + fn) else 0.0
    f1   = 2 * prec * rec / (prec + rec) if (prec + rec) else 0.0
    return {"acc": acc, "prec": prec, "rec": rec, "f1": f1, "n": n}


def _row(name: str, m: dict) -> None:
    print(f"  {name:<26s}  acc={m['acc']:.3f}  prec={m['prec']:.3f}"
          f"  rec={m['rec']:.3f}  F1={m['f1']:.3f}  n={m['n']}")


def evaluate(
    benchmark_dir: Path,
    model_path: Path,
    fill_threshold: float = 0.30,
    gray_low: float = 0.10,
    gray_high: float = 0.50,
    cnn_threshold: float = 0.50,
    smoke_test: bool = False,
) -> None:
    from .model import BubbleCNN
    from .dataset import load_manifest, labels_from_answer_str, extract_roi
    from .export_dataset import _pipeline_to_grid
    from bubbles import compute_fill_ratio
    from constants import BUBBLE_SAMPLE_RADIUS

    model = BubbleCNN()
    if model_path.exists():
        model.load_state_dict(torch.load(str(model_path), map_location="cpu", weights_only=True))
        print(f"Model loaded: {model_path}")
    else:
        print(f"WARNING: {model_path} not found — CNN uses random (untrained) weights")
    model.eval()

    manifest = load_manifest(benchmark_dir / "manifest.csv")
    if smoke_test:
        manifest = manifest[:2]

    true_labels:  list[int]   = []
    fill_ratios:  list[float] = []
    cnn_probs:    list[float] = []

    for row in manifest:
        img_path = benchmark_dir / row["filename"]
        if not img_path.exists():
            continue
        result = _pipeline_to_grid(img_path)
        if result is None:
            continue
        gray, grid = result
        per_q = labels_from_answer_str(row["answers"])
        for q_idx, q_labels in enumerate(per_q):
            if q_labels is None:
                continue
            for ci, label in q_labels:
                cx = int(round(grid[q_idx, ci, 0]))
                cy = int(round(grid[q_idx, ci, 1]))
                fr  = compute_fill_ratio(gray, cx, cy, BUBBLE_SAMPLE_RADIUS)
                roi = extract_roi(gray, cx, cy)
                t   = torch.from_numpy(roi.astype(np.float32) / 255.0).unsqueeze(0).unsqueeze(0)
                with torch.no_grad():
                    prob = float(torch.sigmoid(model(t)).item())
                true_labels.append(1 if label == "filled" else 0)
                fill_ratios.append(fr)
                cnn_probs.append(prob)

    if not true_labels:
        print("No samples evaluated.")
        return

    heuristic = [1 if fr > fill_threshold else 0 for fr in fill_ratios]
    cnn_only  = [1 if p  > cnn_threshold  else 0 for p in cnn_probs]

    gray_mask = [gray_low <= fr <= gray_high for fr in fill_ratios]
    hybrid    = [
        (1 if cnn_probs[i] > cnn_threshold else 0) if gray_mask[i]
        else (1 if fill_ratios[i] > fill_threshold else 0)
        for i in range(len(true_labels))
    ]

    oracle_true = [t for t, g in zip(true_labels, gray_mask) if g]
    oracle_pred = [p for p, g in zip(cnn_only, gray_mask) if g]

    n_gray = sum(gray_mask)
    gray_rate = n_gray / len(true_labels) * 100

    print("\n" + "=" * 65)
    print("BUBBLE CLASSIFIER EVALUATION")
    print("=" * 65)
    print(f"Total bubbles  : {len(true_labels)}")
    print(f"Gray-zone      : {n_gray} ({gray_rate:.1f}%)  [target: 5-15%]")
    print()
    _row("Heuristic-only",     _metrics(true_labels, heuristic))
    _row("CNN-only",           _metrics(true_labels, cnn_only))
    _row("Hybrid",             _metrics(true_labels, hybrid))
    if oracle_true:
        _row("Oracle CNN (gray)", _metrics(oracle_true, oracle_pred))

    # ── Threshold recommendation ──────────────────────────────────────
    filled_fr = [fr for fr, lbl in zip(fill_ratios, true_labels) if lbl == 1]
    empty_fr  = [fr for fr, lbl in zip(fill_ratios, true_labels) if lbl == 0]
    if filled_fr and empty_fr:
        p5f  = float(np.percentile(filled_fr, 5))
        p95e = float(np.percentile(empty_fr, 95))
        print()
        print("Fill-ratio distribution:")
        print(f"  Filled — p5={p5f:.3f}  median={np.median(filled_fr):.3f}"
              f"  max={max(filled_fr):.3f}")
        print(f"  Empty  — min={min(empty_fr):.3f}  median={np.median(empty_fr):.3f}"
              f"  p95={p95e:.3f}")
        print()
        print("Paste into constants.py after training:")
        print(f"  GRAY_ZONE_LOW  = {p95e:.2f}   # p95 of empty  (lower ambiguity bound)")
        print(f"  GRAY_ZONE_HIGH = {p5f:.2f}   # p5 of filled  (upper ambiguity bound)")
    print("=" * 65)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--benchmark-dir",  default="benchmark_dataset")
    parser.add_argument("--model",          default="cnn/bubble_cnn.pt")
    parser.add_argument("--fill-threshold", type=float, default=0.30)
    parser.add_argument("--gray-low",       type=float, default=0.10)
    parser.add_argument("--gray-high",      type=float, default=0.50)
    parser.add_argument("--cnn-threshold",  type=float, default=0.50)
    parser.add_argument("--smoke-test",     action="store_true")
    args = parser.parse_args()
    evaluate(Path(args.benchmark_dir), Path(args.model),
             args.fill_threshold, args.gray_low, args.gray_high,
             args.cnn_threshold, args.smoke_test)


if __name__ == "__main__":
    main()
