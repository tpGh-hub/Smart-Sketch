"""B5 nhiều hạt giống: nét chữ V với nhiễu khác nhau (seed = SEED + k, k = 0..N-1; k = 0 trùng bảng gốc).

Với mỗi hạt giống: ghi nét thô và nét chuẩn ra results/b5_seeds.json (để scripts/eval_e1_b5_seeds.mjs chạy M1/M2/M3)
và tính luôn lệch góc đỉnh (w = 5) và RMSE của các phương pháp Python trên cùng nét.

Chạy từ Code/Smart-Sketch:  python experiments/dump_b5_seeds.py [--n 50]
"""

import argparse
import json
from pathlib import Path

import numpy as np

import eval_e1_python as e1
from algorithms import smoothing

parser = argparse.ArgumentParser()
parser.add_argument("--n", type=int, default=50)
args = parser.parse_args()

methods = {
    "Raw": lambda p: p.copy(),
    "Fixed MA (w=9)": lambda p: smoothing.fixed_moving_average(p, 9, False),
    "AMA-inspired": lambda p: smoothing.adaptive_moving_average(p, False)[0],
    "Global quadratic": lambda p: smoothing.quadratic_smoothing(p, lam=80.0, anchor_values={0: p[0], len(p) - 1: p[-1]}, closed=False),
    "Feature-aware quadratic": lambda p: smoothing.feature_aware_smoothing(p, "Góc chữ V", False, lam=80.0)[0],
}

seeds = []
for k in range(args.n):
    raw, clean, _ = e1.build_cases(e1.SEED + k)["Góc chữ V"]
    mid = len(raw) // 2
    ref = smoothing.turning_angle(clean, mid, w=5)
    py = {}
    for name, fn in methods.items():
        out = fn(raw)
        py[name] = {
            "apex_err": float(abs(smoothing.turning_angle(out, mid, w=5) - ref)),
            "rmse": float(np.sqrt(np.mean(np.sum((out - clean) ** 2, axis=1)))),
        }
    seeds.append({"seed": e1.SEED + k, "raw": raw.tolist(), "clean": clean.tolist(), "python": py})

path = Path("results/b5_seeds.json")
path.write_text(json.dumps(seeds), encoding="utf-8")
print(f"Saved {len(seeds)} seeds to {path}")

print(f"\nPython, {len(seeds)} hạt giống, lệch góc đỉnh (độ): trung bình ± độ lệch chuẩn | trung vị | RMSE trung bình")
for name in methods:
    e = np.array([s["python"][name]["apex_err"] for s in seeds])
    r = np.array([s["python"][name]["rmse"] for s in seeds])
    d = e - np.array([s["python"]["Raw"]["apex_err"] for s in seeds])
    print(f"{name:25s} {e.mean():6.2f} ± {e.std(ddof=1):5.2f} | {np.median(e):6.2f} | {r.mean():.3f} | so với Raw: {d.mean():+.2f} ± {d.std(ddof=1) / np.sqrt(len(d)):.2f} | hạt giống đầu: {e[0]:.2f}")
