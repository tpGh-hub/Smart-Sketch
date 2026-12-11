# Kết quả thực nghiệm E3 — Nhận diện `$P` trên Quick, Draw! (`A11`)

Đánh giá cân bằng `15` mẫu kiểm thử/lớp × 24 lớp = `360` mẫu kiểm thử.

| Mẫu tham chiếu / lớp | Tổng mẫu tham chiếu | Top-1 | Top-3 | Top-5 | Trung bình (ms/lượt) |
|---:|---:|---:|---:|---:|---:|
| 10 | 240 | 51.67% | 74.44% | 86.94% | 69.859 |
| 50 | 1200 | 64.72% | 85.00% | 91.94% | 333.579 |
| 200 | 4800 | 68.06% | 86.11% | 92.22% | 1377.057 |

## Các cặp nhầm lẫn phổ biến nhất (mốc 200 mẫu/lớp)

- `hexagon` → nhầm thành `octagon`: **8** lần
- `octagon` → nhầm thành `circle`: **5** lần
- `cloud` → nhầm thành `hexagon`: **4** lần
- `tree` → nhầm thành `umbrella`: **3** lần
- `circle` → nhầm thành `octagon`: **3** lần
- `sun` → nhầm thành `star`: **2** lần
- `sailboat` → nhầm thành `bicycle`: **2** lần
- `octagon` → nhầm thành `sun`: **2** lần
- `octagon` → nhầm thành `hexagon`: **2** lần
- `flower` → nhầm thành `sun`: **2** lần
