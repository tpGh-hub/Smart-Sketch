"""A11 (E3 summary): Build results/e3_summary.md and results/e3_confusion.png from results/e3_quickdraw_metrics.json."""

import argparse
import json
from pathlib import Path
import matplotlib.pyplot as plt
import numpy as np


def main():
    parser = argparse.ArgumentParser(description="Build E3 ($P recognition) summary and confusion matrix chart.")
    parser.add_argument("--results-dir", default="results")
    args = parser.parse_args()

    res_dir = Path(args.results_dir)
    data = json.loads((res_dir / "e3_quickdraw_metrics.json").read_text(encoding="utf-8"))
    tiers = data["tiers"]

    lines = [
        "# Kết quả thực nghiệm E3 — Nhận diện `$P` trên Quick, Draw! (`A11`)",
        "",
        f"Đánh giá cân bằng `{data['perClassTest']}` mẫu kiểm thử/lớp × {len(tiers[0]['confusion'])} lớp = `{tiers[0]['samples']}` mẫu kiểm thử.",
        "",
        "| Mẫu tham chiếu / lớp | Tổng mẫu tham chiếu | Top-1 | Top-3 | Top-5 | Trung bình (ms/lượt) |",
        "|---:|---:|---:|---:|---:|---:|",
    ]
    for t in tiers:
        lines.append(
            f"| {t['perClass']} | {t['templateCount']} | {t['top1']*100:.2f}% | "
            f"{t['top3']*100:.2f}% | {t['top5']*100:.2f}% | {t['avgMsPerQuery']:.3f} |"
        )

    best = tiers[-1]
    labels = sorted(best["confusion"].keys())
    mat = np.zeros((len(labels), len(labels)), dtype=int)
    top_confusions = []
    for i, truth in enumerate(labels):
        row = best["confusion"].get(truth, {})
        for j, pred in enumerate(labels):
            cnt = int(row.get(pred, 0))
            mat[i, j] = cnt
            if i != j and cnt > 0:
                top_confusions.append((cnt, truth, pred))
    top_confusions.sort(reverse=True)

    lines.extend(["", f"## Các cặp nhầm lẫn phổ biến nhất (mốc {best['perClass']} mẫu/lớp)", ""])
    for cnt, truth, pred in top_confusions[:10]:
        lines.append(f"- `{truth}` → nhầm thành `{pred}`: **{cnt}** lần")

    out_md = res_dir / "e3_summary.md"
    out_md.write_text("\n".join(lines) + "\n", encoding="utf-8")

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(13.5, 5.4), dpi=200, gridspec_kw={"width_ratios": [1, 1.35]})

    xs = [str(t["perClass"]) for t in tiers]
    x = np.arange(len(xs))
    ax1.plot(x, [t["top1"] * 100 for t in tiers], marker="o", label="Top-1 (%)")
    ax1.plot(x, [t["top3"] * 100 for t in tiers], marker="s", label="Top-3 (%)")
    ax1.plot(x, [t["top5"] * 100 for t in tiers], marker="^", label="Top-5 (%)")
    ax1.set_xticks(x)
    ax1.set_xticklabels([f"{c}/lớp" for c in xs])
    ax1.set_ylabel("Độ chính xác (%)")
    ax1.set_ylim(0, 105)
    ax1.set_title("E3: Độ chính xác $P theo số mẫu tham chiếu")
    ax1.grid(True, linestyle="--", alpha=0.35)
    ax1.legend(loc="lower right")

    ax1_r = ax1.twinx()
    ax1_r.plot(x, [t["avgMsPerQuery"] for t in tiers], linestyle="--", color="#e74c3c", marker="d", label="ms/lượt")
    ax1_r.set_ylabel("Thời gian (ms/lượt)", color="#e74c3c")
    ax1_r.tick_params(axis="y", labelcolor="#e74c3c")

    im = ax2.imshow(mat, cmap="Blues")
    ax2.set_xticks(np.arange(len(labels)))
    ax2.set_yticks(np.arange(len(labels)))
    ax2.set_xticklabels(labels, rotation=45, ha="right", fontsize=8)
    ax2.set_yticklabels(labels, fontsize=8)
    ax2.set_xlabel("Nhãn dự đoán (Top-1)")
    ax2.set_ylabel("Nhãn thật")
    ax2.set_title(f"Ma trận nhầm lẫn ({best['perClass']} mẫu/lớp, 14 lớp)")
    for i in range(len(labels)):
        for j in range(len(labels)):
            if mat[i, j] > 0:
                ax2.text(j, i, str(mat[i, j]), ha="center", va="center",
                         color="white" if mat[i, j] > mat.max() * 0.5 else "black", fontsize=7)
    fig.colorbar(im, ax=ax2, fraction=0.046, pad=0.04)

    out_png = res_dir / "e3_confusion.png"
    plt.tight_layout()
    plt.savefig(out_png, bbox_inches="tight")
    plt.close(fig)
    print(f"Saved {out_md} and {out_png}")


if __name__ == "__main__":
    main()
