"""V6 & V11 (E2): Reproducible RDP and adaptive cubic Bezier fitting experiment.

Reconstructs the V1-V5 pilot experiment using algorithms/curves.py (`rdp`, `fit_cubic`,
`bez`, `point_to_poly`) on the 7 synthetic curves (seed 20261102) and optionally runs E2
on smoothed strokes exported from prototype/Lab JSON.

Run:
  python experiments/experiment.py --out-dir results
"""

import argparse
import csv
import json
from pathlib import Path
import time
import numpy as np

from algorithms import curves

SEED = 20261102


def samples():
    t = np.linspace(0.0, 1.0, 121)
    line = np.column_stack([300.0 * t, np.full_like(t, 40.0)])
    arc = np.column_stack([150.0 + 100.0 * np.cos(np.pi * t), 130.0 + 100.0 * np.sin(np.pi * t)])
    wave = np.column_stack([300.0 * t, 120.0 + 60.0 * np.sin(2.0 * np.pi * t)])

    horiz = np.column_stack([np.linspace(0.0, 150.0, 61), np.zeros(61)])
    vert = np.column_stack([np.full(60, 150.0), np.linspace(2.5, 150.0, 60)])
    corner = np.vstack([horiz, vert])

    rng = np.random.default_rng(SEED)
    noisy = wave + rng.normal(0.0, 1.2, size=wave.shape)

    u = t ** 3
    uneven = np.column_stack([300.0 * u, 120.0 + 60.0 * np.sin(2.0 * np.pi * u)])

    spike = line.copy()
    spike[60, 1] += 35.0

    return {
        "line": line,
        "arc": arc,
        "wave": wave,
        "corner": corner,
        "noisy": noisy,
        "uneven": uneven,
        "spike": spike,
    }


def evaluate_curve(name, pts, eps_list=(1.0, 2.0, 4.0), runs=15):
    rows = []
    for eps in eps_list:
        # RDP
        timings = []
        poly = None
        for _ in range(runs):
            t0 = time.perf_counter()
            poly = curves.rdp(pts, eps)
            timings.append((time.perf_counter() - t0) * 1000.0)
        d_fwd = curves.point_to_poly(pts, poly)
        dense_poly = np.vstack([
            np.column_stack([
                np.linspace(a[0], b[0], 25, endpoint=False),
                np.linspace(a[1], b[1], 25, endpoint=False),
            ])
            for a, b in zip(poly[:-1], poly[1:])
        ] + [poly[-1:]])
        d_rev = curves.point_to_poly(dense_poly, pts)
        rows.append({
            "sample": name,
            "method": "RDP",
            "eps": eps,
            "n_input": len(pts),
            "segments": max(1, len(poly) - 1),
            "stored_scalars": 2 * len(poly),
            "max_forward": float(np.max(d_fwd)),
            "rms_forward": float(np.sqrt(np.mean(d_fwd ** 2))),
            "max_reverse_sampled": float(np.max(d_rev)),
            "assigned_max": "",
            "median_ms": float(np.median(timings)),
        })

        # Adaptive Cubic Bezier (Schneider 1990)
        timings = []
        fitted = None
        for _ in range(runs):
            t0 = time.perf_counter()
            fitted = curves.fit_cubic(pts, eps)
            timings.append((time.perf_counter() - t0) * 1000.0)
        ctrl_pts = [seg[0] for seg in fitted]
        assigned_max = max(seg[1] for seg in fitted) if fitted else 0.0
        dense_bez = np.vstack([curves.bez(c, np.linspace(0.0, 1.0, 41)) for c in ctrl_pts])
        d_fwd_b = curves.point_to_poly(pts, dense_bez)
        d_rev_b = curves.point_to_poly(dense_bez, pts)
        n_seg = len(ctrl_pts)
        rows.append({
            "sample": name,
            "method": "Bezier",
            "eps": eps,
            "n_input": len(pts),
            "segments": n_seg,
            "stored_scalars": 2 * (3 * n_seg + 1),
            "max_forward": float(np.max(d_fwd_b)),
            "rms_forward": float(np.sqrt(np.mean(d_fwd_b ** 2))),
            "max_reverse_sampled": float(np.max(d_rev_b)),
            "assigned_max": float(assigned_max),
            "median_ms": float(np.median(timings)),
        })
    return rows


def main():
    parser = argparse.ArgumentParser(description="Run V6/E2 RDP & Bezier experiment.")
    parser.add_argument("--out-dir", default="results")
    parser.add_argument("--input-json", default=None, help="Optional raw/cleaned JSON sketch for E2")
    args = parser.parse_args()

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    rows = []
    if args.input_json:
        data = json.loads(Path(args.input_json).read_text(encoding="utf-8"))
        strokes = data.get("strokes") or []
        for idx, s in enumerate(strokes):
            pts = np.array([[p["x"], p["y"]] for p in s["points"]], dtype=float)
            if len(pts) >= 2:
                rows.extend(evaluate_curve(s.get("id", f"stroke-{idx}"), pts))
    else:
        for name, pts in samples().items():
            rows.extend(evaluate_curve(name, pts))

    fieldnames = [
        "sample", "method", "eps", "n_input", "segments", "stored_scalars",
        "max_forward", "rms_forward", "max_reverse_sampled", "assigned_max", "median_ms",
    ]
    out_csv = out_dir / ("e2_metrics.csv" if args.input_json else "metrics.csv")
    with out_csv.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)

    print(f"Saved {len(rows)} rows to {out_csv}")


if __name__ == "__main__":
    main()
