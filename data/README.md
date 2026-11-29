# Dữ liệu Smart Sketch (`A7` & `V9`)

## 1. Quick, Draw! simplified (`A7`)
- **Nguồn:** Google Quick, Draw! (`https://storage.googleapis.com/quickdraw_dataset/full/simplified/`)
- **Giấy phép:** Creative Commons Attribution 4.0 International (**CC BY 4.0**)
- **Tập lớp (9 hình học + 5 vật thể ít nét):**
  - Hình học: `circle`, `triangle`, `square`, `hexagon`, `octagon`, `line`, `zigzag`, `star`, `diamond`
  - Vật thể: `house`, `cat`, `tree`, `fish`, `crown`
- **Tải về máy:**
  ```powershell
  npm.cmd run download:quickdraw -- --per-class 250 --ref 50
  ```
  Script lưu từng lớp vào `data/quickdraw/<label>.json`, kèm `manifest.json` ghi rõ số mẫu tham chiếu/kiểm thử mỗi lớp.

## 2. Kịch bản thu thập nét chuột thật (`V9` · Kiệt)
- **Số người vẽ:** 5–8 người (chia tập train / validation / test **theo người vẽ**, không chia ngẫu nhiên theo nét).
- **Lớp thu thập:** 9 lớp hình học + 5 lớp vật thể + **kịch bản vẽ hai hình liên tiếp** (ví dụ: vẽ tam giác 3 nét, nghỉ tự nhiên hoặc vẽ tiếp hình vuông ở vị trí khác) để đánh giá **E4 (`groupStrokes`)**.
- **Nhãn bắt buộc:**
  - `label`: lớp hình dự định vẽ.
  - `strokeToShape`: ánh xạ chỉ số nét → chỉ số hình (`[0, 0, 0, 1, 1, 1, 1]`).
  - `capture.startedAt` (ms epoch) và `t` (ms từ đầu nét) để đo khoảng nghỉ giữa các nét.
- **Thỏa thuận người tham gia:** Chỉ ghi tọa độ `(x, y, t)` ẩn danh theo mã `writerId`, không thu thập thông tin định danh cá nhân.
