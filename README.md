# SmartSketch (Nhóm Cloudy)

Ứng dụng làm đẹp bản phác vẽ bằng chuột theo luồng 7 công đoạn của đồ án Smart Sketch, chạy trực tiếp bằng **JavaScript ES modules** trên trình duyệt và **Node.js 22+** (không phụ thuộc thư viện ngoài ở phần app chính).

## Tính năng chính

- **Thu nét & làm mượt M3:** Thu nét chuột `(x, y, t)` kèm `capture.startedAt`, tự làm mượt bằng **M3 (ShortStraw + kiểm tra góc hai thang + Savitzky–Golay từng đoạn)** (`src/core/pipeline.js`), hỗ trợ bật/tắt hiển thị **Góc M3** và **Nét gốc**.
- **Gom nét (`src/core/grouping.js`, A9):** Tự gom các nét vẽ rời gần nhau về thời gian và không gian thành một nhóm hình.
- **Nhận diện `$P` (`src/core/recognizer.js`, A8):** Thuật toán **\$P (Vatavu 2012)** cho 9 lớp hình học (`circle`, `triangle`, `square`, `hexagon`, `octagon`, `line`, `zigzag`, `star`, `diamond`) và 15 lớp vật thể (`house`, `cat`, `tree`, `fish`, `crown`; thêm ngày 11/12: `sun`, `moon`, `cloud`, `flower`, `car`, `bicycle`, `umbrella`, `apple`, `airplane`, `sailboat`). Quick, Draw! không có pentagon, hình chữ nhật riêng hay trái tim nên các hình này chưa có.
- **Khớp Bézier (`src/core/bezier.js`):** nét tự do khi *Xuất SVG* là đường Bézier bậc ba (Schneider, ε = 2, cắt tại góc M3) thay cho chuỗi đoạn thẳng; đo: `node scripts/eval_bezier_js.mjs`.
- **Làm đều (`src/core/beautify.js`, nút *Làm đều*):** hình đang chọn thành hình chữ nhật/vuông chuẩn, đa giác đều, hoặc cạnh ngang/dọc khi đã gần đúng (ngưỡng 12°/15°/6°); hoàn tác được.
- **Nét ngòi (`src/core/ink.js`, ô *Nét ngòi*):** độ dày nét theo tốc độ vẽ (chuột) hoặc lực nhấn (bút cảm ứng); chỉ đổi hiển thị, tắt được.
- **Màu nét (bảng 9 màu và ô *Màu khác*):** chọn màu cho nét vẽ; hình gợi ý, hình thay thế và vật thể (vẽ lại thành nét một màu) dùng đúng màu đó. Màu được lưu trong JSON và SVG xuất ra.
- **Gôm (nút *Gôm*):** cục tẩy, kéo để xóa từng phần nét hoặc đường viền của hình (phần còn lại thành các nét/đường mới, nét được làm mượt M3 lại); hoàn tác được. Ảnh vật thể không tẩy từng phần được (chọn rồi Xóa chọn). Gợi ý được tính lại từ các nét còn lại.
- **Hướng vật thể:** nét vẽ ngược hoặc nằm ngang thì ảnh vật thể gợi ý và thay thế xoay theo (0, 90, 180, 270 độ, thử nghiệm trên 15 vật thể; fish, moon, sun luôn thẳng đứng vì gần đối xứng). Chỉ đổi hướng ảnh, không đổi thứ hạng $P: nét ngược quá thì lớp đúng có thể không nằm trong gợi ý.
- **Công thức (nút *ƒ Công thức*, thử nghiệm):** màn hình chia 6:4, bên trái viết tay hàm số một biến (vd `y = 2x^2 - 3`; chữ số, `x`, `y`, `+ - = ( ) /`, số mũ viết nhỏ và cao hơn), bên phải là khung đồ thị có trục x y. Không nhận diện từng nét: dừng tay khoảng 0,9 giây thì app nhận diện cả công thức một lượt (quy hoạch động chia nét thành ký hiệu, khớp mẫu bằng $P, rồi chọn tổ hợp ký hiệu thành công thức hợp lệ), ghi vào ô sửa được và đồ thị vẽ ngay; sửa chữ trong ô thì đồ thị đổi theo. Phân tích công thức không dùng `eval` (`src/core/formula.js`). Bảng viết riêng với bản vẽ: nét công thức chỉ hiện ở chế độ này và không vào SVG xuất ra. Mẫu ký hiệu dựng tay, chưa đo trên chữ viết thật. Chưa có sin, cos, căn, phân số xếp tầng khi viết tay (gõ trong ô thì được); công thức vật lý, hóa học là hướng phát triển.
- **Panel gợi ý (`B7`):** Luôn hiển thị đủ $k$ ứng viên (Top 3 / Top 5), rê chuột xem trước, bấm thay thế bằng hình sạch (`src/core/fit.js`, **V7**), bấm **Bỏ qua** hoặc vẽ nét mới để bỏ qua, hỗ trợ **Hoàn tác** và **Giữ nét gốc**.
- **Chỉnh sửa (`src/core/editor.js`, V13):** Kéo thả di chuyển và co giãn 8 tay nắm trực tiếp trên hình sạch (`polygon`, `circle`, `path`, `object`).
- **Xuất SVG (`V8`) & JSON:** Xuất `<polygon>`, `<circle>`, `<path>`, `<image href=...>` cho vật thể: xuất từ giao diện thì ảnh được nhúng dạng địa chỉ `data:` (tệp tự chứa), còn gọi `exportDrawingToSvg` mà không truyền cách tra ảnh thì trỏ `assets/objects/<label>.svg`.

## Chạy ứng dụng

```powershell
node server.mjs
```

Mở **http://127.0.0.1:4173** (ứng dụng Vẽ).

Vùng vẽ lấp đầy khung giao diện; 1 đơn vị tọa độ = 1 điểm ảnh CSS, nên tệp JSON và SVG mang kích thước vùng vẽ lúc lưu (góc `canvas` trong JSON). Mở bản vẽ rộng hơn cửa sổ hiện tại thì phần ngoài bị che, ứng dụng báo ở dòng trạng thái; phóng to cửa sổ để thấy đủ.

## Cấu trúc thư mục

```
index.html, styles.css, server.mjs   Ứng dụng vẽ (chạy: node server.mjs)
src/app/    Giao diện: app.js, draw.js (sự kiện, vẽ canvas, chế độ Công thức), view.js (màu, khung nhìn)
src/core/   Thuật toán của ứng dụng: pipeline, corners, filters, resample, flags, geometry (làm mượt M3);
            grouping (gom nét); recognizer ($P, hướng vật thể); fit, beautify, bezier (dựng hình, Làm đều, xuất SVG);
            editor (kéo thả, co giãn, cục tẩy); ink (nét ngòi); session (lưu và mở JSON); formula (chế độ Công thức);
            contracts (hợp đồng giữa các module)
src/lab/    Chỉ phục vụ thử nghiệm và kiểm thử (ứng dụng vẽ không nạp): experiment, metrics, store, export, fixtures, auto
assets/     Ảnh SVG của 15 vật thể
data/       Quick, Draw! (data/quickdraw) và nét chuột thu được (xem data/README.md)
scripts/    Script Node: đánh giá E1–E4, benchmark, minh họa (eval_*.mjs, benchmark.mjs, ...)
experiments/ Script Python: E1/E2 đối chứng và dựng báo cáo, hình
results/    Kết quả thử nghiệm đã chạy (xem results/README.md), gồm cả benchmark và cleaning-evaluation
test/       Kiểm thử tự động (node --test)
docs/       Ghi chú kiểm chứng (VERIFICATION.md)
schema/     Lược đồ JSON và ví dụ cho tệp bản vẽ (sketch.schema.json, sketch.example.json)
tools/      collect_standalone.html: công cụ thu nét chuột độc lập (mở trực tiếp bằng trình duyệt)
```

Các module trong `src/lab/` được `scripts/` và `test/` dùng, nên không xóa.

## Kiểm thử & Thực nghiệm (E1–E4)

```powershell
npm.cmd test              # Chạy toàn bộ unit/integration tests bằng Node
npm.cmd run bench         # Benchmark pipeline M1/M2/M3/Auto
npm.cmd run eval:e1       # E1: Đánh giá M1, M2, M3 và Auto trên bộ thách thức tổng hợp (JS)
npm.cmd run eval:e3       # E3: Đánh giá $P (top-1/3/5, ma trận nhầm lẫn, thời gian)
npm.cmd run eval:e4       # E4: Đánh giá groupStrokes trên kịch bản hai hình liên tiếp
```

Script bổ sung: `node scripts/eval_e3_app.mjs` (E3 theo cấu hình của ứng dụng trên nét chuột thật, cần `data/mouse_drawings_dataset.json`), `python experiments/dump_b5_cases.py` rồi `node scripts/eval_e1_b5_js.mjs` (M1/M2/M3 trên nét chữ V của B5), `node scripts/demo_triangle.mjs` (ví dụ minh họa $P và dựng hình).

B5 nhiều hạt giống (50 lần nhiễu khác nhau cho nét chữ V): `python experiments/dump_b5_seeds.py --n 50` (in số liệu Python và ghi `results/b5_seeds.json`), rồi `node scripts/eval_e1_b5_seeds.mjs` (M1/M2/M3 của ứng dụng, ghi `results/e1_b5_seeds.txt`).

### Script Python cho E1 / E2 (`V6`, `V11`, `B9`)

```powershell
python experiments/experiment.py --out-dir results        # V6: RDP & Bézier trên 7 nét mẫu -> results/metrics.csv
node scripts/export_m3_for_e2.mjs                       # V11: Xuất nét đã làm mượt M3 -> results/m3_smoothed_fixtures.json
python experiments/experiment.py --input-json results/m3_smoothed_fixtures.json --out-dir results
python experiments/build_e2_report.py --results-dir results
python experiments/eval_e1_python.py --out-dir results  # B9 / E1: AMA-inspired & Quadratic smoothing -> results/e1_python_metrics.csv
python experiments/build_e1_report.py --results-dir results
```

### Tải dữ liệu Quick, Draw! simplified (`A7`, giấy phép CC BY 4.0)

```powershell
npm.cmd run download:quickdraw -- --per-class 250 --ref 50
```
