"""V11 (E2 summary): Build results/e2_summary.md and results/e2_comparison.png from results/e2_metrics.csv."""

import argparse
import csv
from pathlib import Path
import matplotlib.pyplot as plt
import numpy as np


def main():
    parser = argparse.ArgumentParser(description="Build E2 (RDP vs Bezier on M3-smoothed strokes) summary.")
    parser.add_argument("--results-dir", default="results")
    args = parser.parse_args()

    res_dir = Path(args.results_dir)
    csv_path = res_dir / "e2_metrics.csv"
    with csv_path.open("r", encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))

    lines = [
        "# Kết quả thực nghiệm E2 — RDP vs Bézier (Schneider 1990) trên nét đã làm mượt M3 (`V11`)",
        "",
        "Chạy qua `scripts/export_m3_for_e2.mjs` → `experiments/experiment.py --input-json results/m3_smoothed_fixtures.json`.",
        "",
        "| Nét (M3) | Method | ε (px) | n_input | Số đoạn | Số tọa độ lưu | Max Fwd (px) | RMS Fwd (px) | Max Rev (px) | Median (ms) |",
        "|---|---|---:|---:|---:|---:|---:|---:|---:|---:|",
    ]
    for r in rows:
        lines.append(
            f"| {r['sample']} | {r['method']} | {r['eps']} | {r['n_input']} | {r['segments']} | "
            f"{r['stored_scalars']} | {float(r['max_forward']):.3f} | {float(r['rms_forward']):.3f} | "
            f"{float(r['max_reverse_sampled']):.3f} | {float(r['median_ms']):.3f} |"
        )

    out_md = res_dir / "e2_summary.md"
    out_md.write_text("\n".join(lines) + "\n", encoding="utf-8")

    # Chart for eps = 2.0 across strokes
    eps2 = [r for r in rows if float(r["eps"]) == 2.0]
    samples = []
    for r in eps2:
        if r["sample"] not in samples:
            samples.append(r["sample"])
    rdp_map = {r["sample"]: r for r in eps2 if r["method"] == "RDP"}
    bez_map = {r["sample"]: r for r in eps2 if r["method"] == "Bezier"}

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(13, 4.8), dpi=200)
    x = np.arange(len(samples))
    w = 0.36

    ax1.bar(x - w / 2, [float(rdp_map[s]["segments"]) for s in samples], width=w, label="RDP (ε=2 px)")
    ax1.bar(x + w / 2, [float(bez_map[s]["segments"]) for s in samples], width=w, label="Bézier Schneider (ε=2 px)")
    ax1.set_xticks(x)
    ax1.set_xticklabels(samples, rotation=30, ha="right", fontsize=8)
    ax1.set_ylabel("Số đoạn sinh ra")
    ax1.set_title("E2 (trên nét M3, ε=2 px): Số đoạn vector")
    ax1.grid(axis="y", linestyle="--", alpha=0.35)
    ax1.legend()

    ax2.bar(x - w / 2, [float(rdp_map[s]["max_reverse_sampled"]) for s in samples], width=w, label="RDP (ε=2 px)")
    ax2.bar(x + w / 2, [float(bez_map[s]["max_reverse_sampled"]) for s in samples], width=w, label="Bézier Schneider (ε=2 px)")
    ax2.set_xticks(x)
    ax2.set_xticklabels(samples, rotation=30, ha="right", fontsize=8)
    ax2.set_ylabel("Sai số ngược tối đa (px)")
    ax2.set_title("E2 (trên nét M3, ε=2 px): Sai số ngược")
    ax2.grid(axis="y", linestyle="--", alpha=0.35)
    ax2.legend()

    out_png = res_dir / "e2_comparison.png"
    plt.tight_layout()
    plt.savefig(out_png, bbox_inches="tight")
    plt.close(fig)
    print(f"Saved {out_md} and {out_png}")


if __name__ == "__main__":
    main()
