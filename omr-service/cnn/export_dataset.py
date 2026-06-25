"""
Export bubble ROIs from benchmark_dataset and production uploads.

Usage (from omr-service/):
    python -m cnn.export_dataset [options]

Options:
    --benchmark-dir   default: benchmark_dataset
    --uploads-dir     default: ../uploads
    --output-dir      default: cnn_dataset
    --pseudo-empty    Fill ratio below this → pseudo-label empty (default: 0.08)
    --pseudo-filled   Fill ratio above this → pseudo-label filled (default: 0.55)
    --dry-run         Process first benchmark scan only, print stats, exit
"""
import argparse
import csv
import sys
from pathlib import Path

import cv2
import numpy as np


def _pipeline_to_grid(img_path: Path):
    """Run the OMR pipeline to build_bubble_grid(). Returns (gray, grid) or None."""
    data = img_path.read_bytes()
    arr = np.frombuffer(data, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        return None

    from page_detect import detect_page, crop_to_page_bbox
    from fiducial import detect_fiducials_with_fallback, warp_to_canonical
    from normalize import flat_field
    from grid import detect_row_anchors, detect_column_centers, build_bubble_grid

    page = detect_page(img)
    if page.action == "reject":
        return None
    img_for_fid = crop_to_page_bbox(img, page.corners) if page.action in ("crop", "soft_crop") else img

    fiducials = detect_fiducials_with_fallback(img_for_fid)
    if fiducials is None:
        return None

    warped = warp_to_canonical(img_for_fid, fiducials.corners)
    # flat_field returns a single-channel uint8 grayscale image
    flat = flat_field(warped)
    # raw_gray for ROI extraction (matches processor.py inference pipeline)
    raw_gray = cv2.cvtColor(warped, cv2.COLOR_BGR2GRAY)

    det = detect_row_anchors(flat)
    if det.anchors is None:
        return None

    col_centers = detect_column_centers(flat, det.anchors)
    if col_centers is None:
        return None

    return raw_gray, build_bubble_grid(det.anchors, col_centers)


def _write_roi(roi: np.ndarray, out_path: Path) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(out_path), roi)


def export_benchmark(benchmark_dir: Path, output_dir: Path, dry_run: bool = False) -> list[dict]:
    from .dataset import extract_roi, load_manifest, labels_from_answer_str, CHOICES
    from bubbles import compute_fill_ratio
    from constants import BUBBLE_SAMPLE_RADIUS

    rows = load_manifest(benchmark_dir / "manifest.csv")
    if dry_run:
        rows = rows[:1]

    meta, n_filled, n_empty, n_skip = [], 0, 0, 0
    for row in rows:
        img_path = benchmark_dir / row["filename"]
        if not img_path.exists():
            print(f"  SKIP (not found): {row['filename']}")
            n_skip += 1
            continue
        result = _pipeline_to_grid(img_path)
        if result is None:
            print(f"  SKIP (pipeline failed): {row['filename']}")
            n_skip += 1
            continue
        gray, grid = result
        per_q = labels_from_answer_str(row["answers"])
        for q_idx, q_labels in enumerate(per_q):
            if q_labels is None:
                continue
            for ci, label in q_labels:
                cx = int(round(grid[q_idx, ci, 0]))
                cy = int(round(grid[q_idx, ci, 1]))
                fr = compute_fill_ratio(gray, cx, cy, BUBBLE_SAMPLE_RADIUS)
                roi = extract_roi(gray, cx, cy)
                stem = Path(row["filename"]).stem
                fname = f"{stem}_q{q_idx+1:02d}_{CHOICES[ci]}.png"
                _write_roi(roi, output_dir / label / fname)
                meta.append({"filename": fname, "label": label,
                              "source_image": row["filename"],
                              "question": q_idx + 1, "choice": CHOICES[ci],
                              "fill_ratio": round(fr, 4), "source": "benchmark",
                              "should_accept": int(row["should_accept"]),
                              "cnn_confidence": ""})
                if label == "filled":
                    n_filled += 1
                else:
                    n_empty += 1
    print(f"Benchmark: {n_filled} filled, {n_empty} empty, {n_skip} scans skipped")
    return meta


def export_pseudo_labels(
    uploads_dir: Path,
    output_dir: Path,
    pseudo_empty: float = 0.08,
    pseudo_filled: float = 0.55,
    dry_run: bool = False,
) -> list[dict]:
    from .dataset import extract_roi, CHOICES
    from bubbles import compute_fill_ratio
    from constants import BUBBLE_SAMPLE_RADIUS

    if not uploads_dir.exists():
        print("uploads/ not found — skipping pseudo-labels")
        return []

    patterns = ["*.jpg", "*.JPG", "*.jpeg", "*.JPEG", "*.png", "*.PNG"]
    images = []
    for pattern in patterns:
        images.extend(sorted(uploads_dir.rglob(pattern)))

    if dry_run:
        images = images[:2]

    meta, n_filled, n_empty, n_skip = [], 0, 0, 0
    for img_path in images:
        result = _pipeline_to_grid(img_path)
        if result is None:
            n_skip += 1
            continue
        gray, grid = result
        for q_idx in range(75):
            row_fills = [
                compute_fill_ratio(
                    gray, int(round(grid[q_idx, c, 0])),
                    int(round(grid[q_idx, c, 1])), BUBBLE_SAMPLE_RADIUS
                )
                for c in range(5)
            ]
            # Neighbor-consistency: skip rows with multiple confident-filled choices
            if sum(1 for fr in row_fills if fr > pseudo_filled) > 1:
                continue
            for ci, fr in enumerate(row_fills):
                if fr < pseudo_empty:
                    label = "empty"
                elif fr > pseudo_filled:
                    label = "filled"
                else:
                    continue  # gray zone — excluded from pseudo-labels
                cx = int(round(grid[q_idx, ci, 0]))
                cy = int(round(grid[q_idx, ci, 1]))
                roi = extract_roi(gray, cx, cy)
                fname = f"pseudo_{img_path.stem}_q{q_idx+1:02d}_{CHOICES[ci]}.png"
                _write_roi(roi, output_dir / label / fname)
                meta.append({"filename": fname, "label": label,
                              "source_image": img_path.name,
                              "question": q_idx + 1, "choice": CHOICES[ci],
                              "fill_ratio": round(fr, 4), "source": "upload",
                              "should_accept": "", "cnn_confidence": ""})
                if label == "filled":
                    n_filled += 1
                else:
                    n_empty += 1
    print(f"Pseudo-labels: {n_filled} filled, {n_empty} empty, {n_skip} images skipped")
    return meta


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--benchmark-dir",  default="benchmark_dataset")
    parser.add_argument("--uploads-dir",    default="../uploads")
    parser.add_argument("--output-dir",     default="cnn_dataset")
    parser.add_argument("--pseudo-empty",   type=float, default=0.08)
    parser.add_argument("--pseudo-filled",  type=float, default=0.55)
    parser.add_argument("--dry-run",        action="store_true")
    args = parser.parse_args()

    out = Path(args.output_dir)
    out.mkdir(parents=True, exist_ok=True)

    meta  = export_benchmark(Path(args.benchmark_dir), out, args.dry_run)
    meta += export_pseudo_labels(Path(args.uploads_dir), out,
                                  args.pseudo_empty, args.pseudo_filled, args.dry_run)

    fields = ["filename","label","source_image","question","choice",
              "fill_ratio","source","should_accept","cnn_confidence"]
    with open(out / "meta.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=fields)
        w.writeheader()
        w.writerows(meta)
    print(f"meta.csv: {len(meta)} rows -> {out / 'meta.csv'}")


if __name__ == "__main__":
    main()
