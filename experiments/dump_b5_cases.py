"""Xuất bộ B5 (cùng hạt giống với eval_e1_python.py) ra JSON để chạy M1/M2/M3 bằng JavaScript.

Chạy từ Code/Smart-Sketch:  python experiments/dump_b5_cases.py
"""

import json
from pathlib import Path

import eval_e1_python as e1

out = {name: {"raw": raw.tolist(), "clean": clean.tolist(), "closed": closed}
       for name, (raw, clean, closed) in e1.build_cases().items()}
path = Path("results/b5_cases.json")
path.parent.mkdir(parents=True, exist_ok=True)
path.write_text(json.dumps(out), encoding="utf-8")
print(f"Saved {len(out)} B5 cases to {path}")
