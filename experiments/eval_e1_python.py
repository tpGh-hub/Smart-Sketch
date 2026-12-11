"""B9 (E1 Python baseline): Evaluate Raw, Fixed MA, AMA-inspired, Global Quadratic, Feature-aware Quadratic."""

import argparse
import csv
from pathlib import Path
import time
import numpy as np

from algorithms import smoothing

SEED = 20261028


def sample_poly(points, n):
    points = np.asarray(points, float)
    lengths = np.r_[0.0, np.cumsum(np.linalg.norm(np.diff(points, axis=0), axis=1))]
    u = np.linspace(0, lengths[-1], n)
    return np.column_stack([np.interp(u, lengths, points[:, k]) for k in range(2)])


def build_cases(seed=SEED):
    rng = np.random.default_rng(seed)
    n = 105
    x = np.linspace(10, 210, n)
    straight = np.column_stack([x, np.full(n, 65.0)])
    straight_noisy = straight + np.column_stack([rng.normal(0, 0.3, n), rng.normal(0, 3.2, n)])

    vee = sample_poly([[20, 118], [112, 26], [204, 118]], n)
    vee_noisy = vee + rng.normal(0, 2.2, vee.shape)

    t = np.linspace(0, 2 * np.pi, 110, endpoint=False)
    circle = np.column_stack([109 + 18 * np.cos(t), 73 + 18 * np.sin(t)])
    circle_noisy = circle + rng.normal(0, 1.6, circle.shape)

    xw = np.linspace(10, 210, 130)
    wave = np.column_stack([xw, 70 + 15 * np.sin(3 * 2 * np.pi * (xw - 10) / 200)])
    wave_noisy = wave + np.column_stack([rng.normal(0, 0.4, len(xw)), rng.normal(0, 2.3, len(xw))])

    return {
        "Nét thẳng rung": (straight_noisy, straight, False),
        "Góc chữ V": (vee_noisy, vee, False),
        "Vòng tròn nhỏ": (circle_noisy, circle, True),
        "Nét lượn sóng": (wave_noisy, wave, False),
    }


def main():
    parser = argparse.ArgumentParser(description="E1 Python smoothing baseline (AMA-inspired).")
    parser.add_argument("--out-dir", default="results")
    args = parser.parse_args()

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    rows = []

    for name, (raw, clean, closed) in build_cases().items():
        methods = {
            "Raw": lambda p: p.copy(),
            "Fixed MA (w=9)": lambda p: smoothing.fixed_moving_average(p, 9, closed),
            "AMA-inspired": lambda p: smoothing.adaptive_moving_average(p, closed)[0],
            "Global quadratic": lambda p: smoothing.quadratic_smoothing(
                p, lam=80.0, anchor_values={} if closed else {0: p[0], len(p) - 1: p[-1]}, closed=closed
            ),
            "Feature-aware quadratic": lambda p: smoothing.feature_aware_smoothing(p, name, closed, lam=80.0)[0],
        }
        for method_name, fn in methods.items():
            t0 = time.perf_counter()
            out = fn(raw)
            dt_ms = (time.perf_counter() - t0) * 1000.0
            rmse = float(np.sqrt(np.mean(np.sum((out - clean) ** 2, axis=1))))
            apex_turn_err = ""
            if name == "Góc chữ V":
                mid = len(out) // 2
                apex_turn_err = round(abs(smoothing.turning_angle(out, mid, w=5) - smoothing.turning_angle(clean, mid, w=5)), 3)
            area_ratio = ""
            if name == "Vòng tròn nhỏ":
                area_ratio = round(smoothing.polygon_area(out) / smoothing.polygon_area(clean), 4)
            amp_ratio = ""
            if name == "Nét lượn sóng":
                amp_ratio = round(float(np.ptp(out[:, 1]) / np.ptp(clean[:, 1])), 4)

            rows.append({
                "case": name,
                "method": method_name,
                "rmse_px": round(rmse, 4),
                "apex_turn_err_deg": apex_turn_err,
                "area_ratio": area_ratio,
                "amp_ratio": amp_ratio,
                "runtime_ms": round(dt_ms, 4),
            })

    out_csv = out_dir / "e1_python_metrics.csv"
    with out_csv.open("w", newline="", encoding="utf-8-sig") as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
        writer.writeheader()
        writer.writerows(rows)
    print(f"Saved {len(rows)} E1 Python rows to {out_csv}")


if __name__ == "__main__":
    main()
