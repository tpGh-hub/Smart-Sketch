# Kết quả thực nghiệm E1 — Đánh giá làm mượt trên dữ liệu tổng hợp (`B9`)

> **Lưu ý:** Phần A chạy bằng **JavaScript (Node.js)** trên 10 bộ thách thức (`scripts/eval_e1.mjs`); Phần B chạy bằng **Python** trên 4 bộ B5 (`experiments/eval_e1_python.py`). Không so sánh trực tiếp thời gian chạy (`ms`) giữa hai ngôn ngữ.

## Phần A · Hệ thống JS (`M1: MA`, `M2: SG`, `M3: ShortStraw + SG`, `Auto`)

| Case | Method | Raw GT RMSE (px) | Output GT RMSE (px) | Corner F1 | Endpoint Err | Fallback | Pipeline (ms) |
|---|---|---:|---:|---:|---:|---:|---:|
| corners | `ma` | 0.548 | 0.468 | 0.75 | 0 | 0 | 5.597 |
| corners | `sg` | 0.548 | 0.451 | 0.75 | 0 | 0 | 2.169 |
| corners | `hybrid` | 0.548 | 0.447 | 0.75 | 0 | 0 | 1.676 |
| corners | `auto` | 0.548 | 0.447 | 0.75 | 0 | 0 | 9.467 |
| line | `ma` | 1.739 | 1.121 | — | 0 | 0 | 1.325 |
| line | `sg` | 1.739 | 1.316 | — | 0 | 0 | 1.15 |
| line | `hybrid` | 1.739 | 1.316 | — | 0 | 0 | 1.58 |
| line | `auto` | 1.739 | 1.316 | — | 0 | 0 | 4.068 |
| jagged | `ma` | 2.826 | 0.125 | 0 | 0 | 0 | 6.485 |
| jagged | `sg` | 2.826 | 1.233 | 0 | 0 | 0 | 6.352 |
| jagged | `hybrid` | 2.826 | 1.235 | 0 | 0 | 0 | 4.786 |
| jagged | `auto` | 2.826 | 1.235 | 0 | 0 | 0 | 17.663 |
| curve | `ma` | 0.478 | 0.32 | — | 0 | 0 | 0.9 |
| curve | `sg` | 0.478 | 0.36 | — | 0 | 0 | 0.844 |
| curve | `hybrid` | 0.478 | 0.36 | — | 0 | 0 | 0.803 |
| curve | `auto` | 0.478 | 0.36 | — | 0 | 0 | 2.561 |
| detail | `ma` | 0.12 | 0.612 | 0.571 | 0 | 0 | 1.157 |
| detail | `sg` | 0.12 | 0.182 | 0.571 | 0 | 0 | 0.961 |
| detail | `hybrid` | 0.12 | 0.146 | 0.571 | 0 | 0 | 1.67 |
| detail | `auto` | 0.12 | 0.146 | 0.571 | 0 | 0 | 3.812 |
| sampling | `ma` | 0 | 0.035 | — | 0 | 0 | 0.897 |
| sampling | `sg` | 0 | 0.01 | — | 0 | 0 | 4.881 |
| sampling | `hybrid` | 0 | 0.01 | — | 0 | 0 | 2.563 |
| sampling | `auto` | 0 | 0.01 | — | 0 | 0 | 8.375 |
| outlier | `ma` | 4.585 | 4.585 | — | 0 | 2 | 0.868 |
| outlier | `sg` | 4.585 | 4.585 | — | 0 | 2 | 0.457 |
| outlier | `hybrid` | 4.585 | 4.585 | — | 0 | 2 | 0.411 |
| outlier | `auto` | 4.585 | 4.585 | — | 0 | 2 | 1.758 |
| endpoints | `ma` | 0 | 0.017 | — | 0 | 0 | 1.271 |
| endpoints | `sg` | 0 | 0.004 | — | 0 | 0 | 1.507 |
| endpoints | `hybrid` | 0 | 0.004 | — | 0 | 0 | 0.541 |
| endpoints | `auto` | 0 | 0.004 | — | 0 | 0 | 3.33 |
| junction | `ma` | 0.627 | 0.438 | — | 0 | 0 | 1.21 |
| junction | `sg` | 0.627 | 0.5 | — | 0 | 0 | 0.795 |
| junction | `hybrid` | 0.627 | 0.499 | — | 0 | 0 | 1.334 |
| junction | `auto` | 0.627 | 0.499 | — | 0 | 0 | 3.349 |
| stress | `ma` | 0 | 0.411 | 0 | 0 | 0 | 23.155 |
| stress | `sg` | 0 | 0.423 | 0 | 0 | 0 | 21.128 |
| stress | `hybrid` | 0 | 0.423 | 0 | 0 | 0 | 20.538 |
| stress | `auto` | 0 | 0.423 | 0 | 0 | 0 | 65.025 |

## Phần B · Đối chứng Python B5 (`AMA-inspired` & Quadratic)

| Case | Method | RMSE (px) | Lệch góc đỉnh (°) | Tỷ lệ diện tích | Tỷ lệ biên độ | Runtime (ms) |
|---|---|---:|---:|---:|---:|---:|
| Nét thẳng rung | Raw | 3.2454 | — | — | — | 0.0073 |
| Nét thẳng rung | Fixed MA (w=9) | 1.0842 | — | — | — | 0.8243 |
| Nét thẳng rung | AMA-inspired | 1.4242 | — | — | — | 15.9916 |
| Nét thẳng rung | Global quadratic | 1.0573 | — | — | — | 0.33 |
| Nét thẳng rung | Feature-aware quadratic | 1.0573 | — | — | — | 1.2854 |
| Góc chữ V | Raw | 3.1095 | 6.693 | — | — | 0.0012 |
| Góc chữ V | Fixed MA (w=9) | 1.3575 | 24.182 | — | — | 0.7385 |
| Góc chữ V | AMA-inspired | 1.697 | 4.766 | — | — | 4.354 |
| Góc chữ V | Global quadratic | 1.3335 | 34.198 | — | — | 0.2087 |
| Góc chữ V | Feature-aware quadratic | 1.2306 | 28.305 | — | — | 1.222 |
| Vòng tròn nhỏ | Raw | 2.2161 | — | 0.997 | — | 0.001 |
| Vòng tròn nhỏ | Fixed MA (w=9) | 0.7328 | — | 0.9586 | — | 0.4954 |
| Vòng tròn nhỏ | AMA-inspired | 0.8159 | — | 0.983 | — | 3.1946 |
| Vòng tròn nhỏ | Global quadratic | 0.59 | — | 0.9777 | — | 0.1641 |
| Vòng tròn nhỏ | Feature-aware quadratic | 0.5567 | — | 0.997 | — | 0.33 |
| Nét lượn sóng | Raw | 2.1817 | — | — | 1.2648 | 0.001 |
| Nét lượn sóng | Fixed MA (w=9) | 1.1065 | — | — | 0.964 | 0.9267 |
| Nét lượn sóng | AMA-inspired | 1.4177 | — | — | 1.0394 | 4.234 |
| Nét lượn sóng | Global quadratic | 0.8412 | — | — | 0.9858 | 0.2421 |
| Nét lượn sóng | Feature-aware quadratic | 0.801 | — | — | 1.0158 | 1.7495 |
