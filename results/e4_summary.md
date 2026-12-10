# Kết quả thực nghiệm E4 — Gom nét (`A13`)

Chạy: `npm run eval:e4` (9/12/2026), dữ liệu `data/mouse_drawings_dataset.json` (3 người vẽ w01–w03, 42 mẫu, 9 kịch bản hai hình liên tiếp), mặc định `GROUPING_DEFAULTS` (T = 2500 ms, D₀ = 65 px, α = 0,35, D_max = 120 px).

| Kịch bản | Số nét | Nhóm đúng | Nhóm dự đoán | Khớp hoàn toàn | ms |
|---|---:|---:|---:|---|---:|
| w01 triangle + square (xa) | 2 | 2 | 2 | có | 1,862 |
| w01 circle + cross (nghỉ lâu) | 2 | 2 | 2 | có | 0,732 |
| w01 house + tree | 6 | 2 | 2 | có | 1,495 |
| w02 triangle + square (xa) | 2 | 2 | 2 | có | 0,235 |
| w02 circle + cross (nghỉ lâu) | 2 | 2 | 2 | có | 0,211 |
| w02 house + tree | 7 | 2 | 2 | có | 0,231 |
| w03 triangle + square (xa) | 2 | 2 | 2 | có | 0,219 |
| w03 circle + cross (nghỉ lâu) | 2 | 2 | 2 | có | 0,253 |
| w03 house + tree | 8 | 2 | 2 | có | 1,037 |

**Tỷ lệ khớp hoàn toàn: 9/9 (100%).**

## Khoảng cách trong dữ liệu (đo ngày 9/12)

Giữa hai nét liên tiếp: khoảng nghỉ (ms) theo công thức g_i và khoảng cách giữa hai khung bao (px).

- Hai nét cùng một hình (chỉ các kịch bản `house_tree`): nghỉ lớn nhất 598 / 765 / 1261 ms (w01 / w02 / w03), khoảng cách khung bao lớn nhất 23 / 54 / 99 px.
- Hai nét thuộc hai hình khác nhau: nghỉ nhỏ nhất 3726 ms, khoảng cách khung bao nhỏ nhất 137 px (cả hai đều vượt ngưỡng T = 2500 ms và D_max = 120 px).

## Giới hạn (cần nêu khi diễn giải)

- Chỉ 3 người vẽ, 9 kịch bản; không đủ để kết luận về độ tổng quát.
- Mọi kịch bản đều là ca dễ: khoảng cách giữa hai hình luôn vượt rõ các ngưỡng; chưa có ca hai hình sát nhau vẽ liên tiếp nhanh, và chưa có hình mà các nét cách nhau gần D_max.
- Chỉ 3 kịch bản `house_tree` kiểm tra việc gom nhiều nét vào một hình; 6 kịch bản còn lại mỗi hình chỉ một nét.
- Ngưỡng chưa được tinh chỉnh trên dữ liệu thật; 100% chưa cho biết biên an toàn của các ngưỡng.
