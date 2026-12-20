# Dữ liệu Smart Sketch (`A7` & `V9`)

## 1. Quick, Draw! simplified (`A7`)
- **Nguồn:** Google Quick, Draw! (`https://storage.googleapis.com/quickdraw_dataset/full/simplified/`)
- **Giấy phép:** Creative Commons Attribution 4.0 International (**CC BY 4.0**)
- **Tập lớp (9 hình học + 15 vật thể; 5 vật thể đầu tải 04/12, 10 vật thể sau thêm 11/12 bằng `--append`, cùng 300 mẫu/lớp, 200 mẫu tham chiếu):**
  - Hình học: `circle`, `triangle`, `square`, `hexagon`, `octagon`, `line`, `zigzag`, `star`, `diamond`
  - Vật thể: `house`, `cat`, `tree`, `fish`, `crown`, `sun`, `moon`, `cloud`, `flower`, `car`, `bicycle`, `umbrella`, `apple`, `airplane`, `sailboat`
- **Tải về máy:**
  ```powershell
  npm.cmd run download:quickdraw -- --per-class 250 --ref 50
  ```
  Script lưu từng lớp vào `data/quickdraw/<label>.json`, kèm `manifest.json` ghi rõ số mẫu tham chiếu/kiểm thử mỗi lớp.

## 2. Kịch bản thu thập nét chuột thật (`V9` · Kiệt)
- **Số người vẽ đã thu:** 3 người vẽ (`w01`, `w02`, `w03`), gồm 42 mẫu (14 lớp đầu) và 9 kịch bản vẽ hai hình liên tiếp cho **E4**; do số người còn ít nên chưa chia tập train / validation / test theo người vẽ.
- **Lớp thu thập:** 9 lớp hình học + 5 lớp vật thể + **kịch bản vẽ hai hình liên tiếp** (ví dụ: vẽ tam giác 3 nét, nghỉ tự nhiên hoặc vẽ tiếp hình vuông ở vị trí khác) để đánh giá **E4 (`groupStrokes`)**.
- **Nhãn bắt buộc:**
  - `label`: lớp hình dự định vẽ.
  - `strokeToShape`: ánh xạ chỉ số nét → chỉ số hình (`[0, 0, 0, 1, 1, 1, 1]`).
  - `capture.startedAt` (ms epoch) và `t` (ms từ đầu nét) để đo khoảng nghỉ giữa các nét.
- **Thỏa thuận người tham gia:** Chỉ ghi tọa độ `(x, y, t)` ẩn danh theo mã `writerId`, không thu thập thông tin định danh cá nhân.

### Thu bằng file độc lập `tools/collect_standalone.html`
1. Mở trực tiếp `tools/collect_standalone.html` bằng trình duyệt (không cần cài Node.js hay chạy server).
2. Nhập `writerId` (vd `w01`, `w02`, `w03`), chọn gói **Gọn (17 lượt)** hoặc **Đầy đủ (45 lượt)**, vẽ hết rồi tải về `mouse_drawings_<writerId>.json`.
3. Đặt các file thu được vào `data/mouse_raw/` rồi chạy:
   ```powershell
   node scripts/merge_mouse_dataset.mjs
   ```
   Lệnh tạo `data/mouse_drawings_dataset.json` để chạy trực tiếp `npm.cmd run eval:e4` và `node scripts/eval_e3_app.mjs`.
