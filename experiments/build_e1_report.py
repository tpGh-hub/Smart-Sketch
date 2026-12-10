"""B9 (E1 summary): Combine results/e1_js_metrics.csv and results/e1_python_metrics.csv
into results/e1_summary.md and results/e1_comparison.png.

Run:
  node scripts/eval_e1.mjs
  python experiments/eval_e1_python.py --out-dir results
  python experiments/build_e1_report.py --results-dir results
"""

import argparse
import csv
from pathlib import Path
import matplotlib.pyplot as plt
import numpy as np


def load_csv(path: Path):
    with path.open("r", encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def build_markdown(js_rows, py_rows, out_md: Path):
    lines = [
        "# Kết quả thực nghiệm E1 — Đánh giá làm mượt trên dữ liệu tổng hợp (`B9`)",
        "",
        "> **Lưu ý:** Phần A chạy bằng **JavaScript (Node.js)** trên 10 bộ thách thức (`scripts/eval_e1.mjs`); "
        "Phần B chạy bằng **Python** trên 4 bộ B5 (`experiments/eval_e1_python.py`). "
        "Không so sánh trực tiếp thời gian chạy (`ms`) giữa hai ngôn ngữ.",
        "",
        "## Phần A · Hệ thống JS (`M1: MA`, `M2: SG`, `M3: ShortStraw + SG`, `Auto`)",
        "",
        "| Case | Method | Raw GT RMSE (px) | Output GT RMSE (px) | Corner F1 | Endpoint Err | Fallback | Pipeline (ms) |",
        "|---|---|---:|---:|---:|---:|---:|---:|",
    ]
    for r in js_rows:
        lines.append(
            f"| {r['case']} | `{r['method']}` | {r['rawGtRmse'] or '—'} | "
            f"{r['gtRmse'] or '—'} | {r['cornerF1'] or '—'} | {r['endpointError']} | "
            f"{r['fallbackCount']} | {r['pipelineMs']} |"
        )

    lines.extend([
        "",
        "## Phần B · Đối chứng Python B5 (`AMA-inspired` & Quadratic)",
        "",
        "| Case | Method | RMSE (px) | Lệch góc đỉnh (°) | Tỷ lệ diện tích | Tỷ lệ biên độ | Runtime (ms) |",
        "|---|---|---:|---:|---:|---:|---:|",
    ])
    for r in py_rows:
        lines.append(
            f"| {r['case']} | {r['method']} | {r['rmse_px']} | "
            f"{r['apex_turn_err_deg'] or '—'} | {r['area_ratio'] or '—'} | "
            f"{r['amp_ratio'] or '—'} | {r['runtime_ms']} |"
        )

    out_md.write_text("\n".join(lines) + "\n", encoding="utf-8")


def build_chart(js_rows, py_rows, out_png: Path):
    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(12.5, 4.8), dpi=200)

    # Panel 1: JS GT RMSE on key geometric cases
    js_cases = ["corners", "line", "jagged", "curve", "detail", "junction"]
    js_methods = ["ma", "sg", "hybrid", "auto"]
    js_labels = {"ma": "M1 (MA)", "sg": "M2 (SG)", "hybrid": "M3 (ShortStraw+SG)", "auto": "Auto"}
    lookup_js = {(r["case"], r["method"]): float(r["gtRmse"]) for r in js_rows if r["gtRmse"]}

    x = np.arange(len(js_cases))
    w = 0.2
    for idx, m in enumerate(js_methods):
        vals = [lookup_js.get((c, m), 0.0) for c in js_cases]
        ax1.bar(x + (idx - 1.5) * w, vals, width=w, label=js_labels[m])
    ax1.set_xticks(x)
    ax1.set_xticklabels(js_cases, rotation=20, ha="right")
    ax1.set_ylabel("Ground-truth RMSE (px)")
    ax1.set_title("E1 (JS): So sánh GT RMSE giữa M1, M2, M3 và Auto")
    ax1.grid(axis="y", linestyle="--", alpha=0.35)
    ax1.legend(fontsize=8)

    # Panel 2: Python B5 V-corner angle error vs RMSE
    vee_rows = [r for r in py_rows if r["case"] == "Góc chữ V"]
    py_names = [r["method"] for r in vee_rows]
    ang_errs = [float(r["apex_turn_err_deg"]) for r in vee_rows]
    colors = ["#7f8c8d", "#e67e22", "#2ecc71", "#e74c3c", "#3498db"]
    bars = ax2.barh(py_names, ang_errs, color=colors[: len(py_names)])
    ax2.bar_label(bars, fmt="%.2f°", padding=4, fontsize=8)
    ax2.set_xlabel("Sai lệch góc tại đỉnh chữ V (°)")
    ax2.set_title("E1 (Python B5): Bảo toàn góc chữ V (thấp hơn là tốt)")
    ax2.set_xlim(0, max(ang_errs) * 1.18)
    ax2.grid(axis="x", linestyle="--", alpha=0.35)

    plt.tight_layout()
    plt.savefig(out_png, bbox_inches="tight")
    plt.close(fig)


def main():
    parser = argparse.ArgumentParser(description="Build E1 summary markdown and comparison chart.")
    parser.add_argument("--results-dir", default="results")
    args = parser.parse_args()

    res_dir = Path(args.results_dir)
    js_rows = load_csv(res_dir / "e1_js_metrics.csv")
    py_rows = load_csv(res_dir / "e1_python_metrics.csv")

    out_md = res_dir / "e1_summary.md"
    out_png = res_dir / "e1_comparison.png"
    build_markdown(js_rows, py_rows, out_md)
    build_chart(js_rows, py_rows, out_png)
    print(f"Saved {out_md} and {out_png}")


if __name__ == "__main__":
    main()
