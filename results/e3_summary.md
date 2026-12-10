# Kết quả thực nghiệm E3 — Nhận diện `$P` trên Quick, Draw! (`A11`)

Đánh giá cân bằng `15` mẫu kiểm thử/lớp × 14 lớp = `210` mẫu kiểm thử.

| Mẫu tham chiếu / lớp | Tổng mẫu tham chiếu | Top-1 | Top-3 | Top-5 | Trung bình (ms/lượt) |
|---:|---:|---:|---:|---:|---:|
| 10 | 140 | 60.48% | 85.71% | 93.81% | 34.977 |
| 50 | 700 | 71.43% | 90.95% | 96.67% | 242.147 |
| 200 | 2800 | 76.67% | 92.38% | 97.14% | 1197.203 |

## Các cặp nhầm lẫn phổ biến nhất (mốc 200 mẫu/lớp)

- `hexagon` → nhầm thành `octagon`: **8** lần
- `octagon` → nhầm thành `circle`: **5** lần
- `octagon` → nhầm thành `hexagon`: **4** lần
- `zigzag` → nhầm thành `crown`: **3** lần
- `circle` → nhầm thành `octagon`: **3** lần
- `zigzag` → nhầm thành `fish`: **2** lần
- `fish` → nhầm thành `crown`: **2** lần
- `cat` → nhầm thành `tree`: **2** lần
- `zigzag` → nhầm thành `star`: **1** lần
- `zigzag` → nhầm thành `circle`: **1** lần
