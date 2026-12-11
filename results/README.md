# Thư mục results: file nào dùng cho phần nào của báo cáo

Cập nhật 10/12/2026. Chạy lại bằng các lệnh ở `README.md` gốc. Thời gian (ms) chỉ so được trong cùng một máy và cùng ngôn ngữ.

| File | Tạo bởi | Dùng ở báo cáo |
|---|---|---|
| `e1_js_metrics.csv`, `e1_summary.md`, `e1_comparison.png` | `scripts/eval_e1.mjs`, `experiments/build_e1_report.py` | E1, Bảng `e1-js` (10 bộ thách thức bằng JavaScript) |
| `e1_python_metrics.csv` | `experiments/eval_e1_python.py` | E1, Bảng `e1-b5` (hạt giống gốc 20261028). Cột `runtime_ms` là một lần đo cũ, không dùng để so sánh |
| `b5_cases.json`, `e1_b5_js.txt` | `experiments/dump_b5_cases.py`, `scripts/eval_e1_b5_js.mjs` | E1, Bảng `e1-b5-js` (M1/M2/M3 của ứng dụng, hạt giống gốc) |
| `b5_seeds.json`, `e1_b5_seeds.txt`, `e1_b5_seeds_python.txt` | `experiments/dump_b5_seeds.py`, `scripts/eval_e1_b5_seeds.mjs` | E1, cột "50 hạt giống" của hai bảng B5 và kết luận về M3 |
| `m3_smoothed_fixtures.json`, `e2_metrics.csv`, `e2_summary.md`, `e2_comparison.png` | `scripts/export_m3_for_e2.mjs`, `experiments/experiment.py`, `experiments/build_e2_report.py` | E2 (thời gian đo lại 10/12/2026) |
| `metrics.csv` | `experiments/experiment.py` | Thử nghiệm sơ bộ V6 (RDP và Bézier trên 7 nét mẫu), các số "nhóm đo" ở Chương 2 |
| `e3_quickdraw_metrics.json`, `e3_summary.md`, `e3_confusion.png`, `e3_rerun_10-12.txt` | `scripts/eval_e3.mjs`, `experiments/build_e3_report.py` | E3 trên Quick, Draw!. Khóa `mouseResult` trong json là phép thử phụ (50 mẫu mỗi lớp, tính trên nét thô), **không** phải số của báo cáo |
| `e3_app.txt` | `scripts/eval_e3_app.mjs` | E3 theo cấu hình của ứng dụng (24 lớp, 213 mẫu) trên 42 mẫu vẽ chuột (top-5 90,5%) |
| `e4_summary.md` | tóm tắt kết quả của `scripts/eval_e4.mjs` (script chỉ in ra màn hình, file này được ghi lại từ kết quả chạy) | E4 (gom nét) |
| `e5_summary.md` | `scripts/aggregate_e5.mjs` | E5, chưa có số liệu (cần người dùng thử) |

File sao lưu và bản cũ nằm ở `_luu_tru_10-12-2026/` (ngoài thư mục mã nguồn).

Thư mục `e3_14_lop/` giữ kết quả E3 lần đo trên 14 lớp (trước 11/12/2026, 210 mẫu kiểm thử, top-5 93,8% đến 97,1%), để đối chiếu; báo cáo dùng bản 24 lớp ở thư mục này.

`e2_bezier_js.txt` (`scripts/eval_bezier_js.mjs`): khớp Bézier của ứng dụng (src/bezier.js, eps = 2) trên 4 nét B5 sau M3 và một nét lượn sóng trơn (số tọa độ Bézier so với số điểm); thêm ngày 11/12/2026. Đây là số đo của mã JavaScript trong ứng dụng, khác bảng E2 (Python, 7 nét).
