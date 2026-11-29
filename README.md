# SmartSketch · Prototype (Nhóm Cloudy)

Ứng dụng làm đẹp bản phác vẽ bằng chuột theo luồng 7 công đoạn của đồ án Smart Sketch, chạy trực tiếp bằng **JavaScript ES modules** trên trình duyệt và **Node.js 22+** (không phụ thuộc thư viện ngoài ở phần app chính).

## Hai chế độ hoạt động (`A10`)

1. **Chế độ Vẽ (mặc định):**
   - Thu nét chuột `(x, y, t)` kèm `capture.startedAt`, tự làm mượt bằng **M3 (ShortStraw + kiểm tra góc hai thang + Savitzky–Golay từng đoạn)**.
   - Gom nét nhiều nét rời theo khoảng nghỉ thời gian và khoảng cách khung bao (`src/grouping.js`, **A9**).
   - Nhận diện đám mây điểm **\$P (Vatavu 2012)** (`src/recognizer.js`, **A8**) cho 9 lớp hình học (`circle`, `triangle`, `square`, `hexagon`, `octagon`, `line`, `zigzag`, `star`, `diamond`) và 5 lớp vật thể (`house`, `cat`, `tree`, `fish`, `crown`).
   - **Panel gợi ý (`B7`):** Luôn hiển thị đủ $k$ ứng viên (không che canvas), rê chuột để xem trước, bấm để thay thế bằng hình sạch (`src/fit.js`, **V7**), bấm **Bỏ qua** hoặc vẽ nét mới để bỏ qua, hỗ trợ **Hoàn tác** và **Giữ nét gốc**.
   - **Chỉnh sửa (`V13`):** Chọn hình sạch để kéo thả di chuyển hoặc kéo 8 tay nắm co giãn (`src/editor.js`).
   - **Xuất SVG (`V8`) & JSON:** Xuất `<polygon>`, `<circle>`, `<path>`, `<image href="assets/objects/<label>.svg">`.
2. **Chế độ Lab:**
   - Bàn thử nghiệm đối chiếu **Auto / M1 (Moving Average) / M2 (Savitzky–Golay) / M3 (ShortStraw + SG)** trong Web Worker, xem Diff phóng đại, Zoom/Pan, Anchor thủ công, 10 bộ test case và Benchmark ×20.

## Chạy ứng dụng

```powershell
node server.mjs
```

Mở **http://127.0.0.1:4173**.

## Kiểm thử & Thực nghiệm

```powershell
npm.cmd test              # Chạy toàn bộ unit/integration tests bằng Node (A6, A8, A9, V7, V8, V13, M1-M3, Auto, View)
npm.cmd run bench         # Benchmark pipeline M1/M2/M3/Auto
npm.cmd run eval:e1       # Thử nghiệm E1 trên bộ thách thức tổng hợp (JS)
npm.cmd run eval:e3       # Thử nghiệm E3 cho $P (top-1/3/5, thời gian)
npm.cmd run eval:e4       # Thử nghiệm E4 cho groupStrokes trên kịch bản hai hình liên tiếp
```

### Script Python tái lập Ch2 / E1 / E2 (`V6`, `B9`)

```powershell
python experiments/experiment.py --out-dir results        # V6 / E2: RDP & Bézier trên 7 nét mẫu -> results/metrics.csv
python experiments/eval_e1_python.py --out-dir results  # B9 / E1: AMA-inspired & Quadratic smoothing -> results/e1_python_metrics.csv
```

### Tải dữ liệu Quick, Draw! simplified (`A7`, giấy phép CC BY 4.0)

```powershell
npm.cmd run download:quickdraw -- --per-class 250 --ref 50
```
