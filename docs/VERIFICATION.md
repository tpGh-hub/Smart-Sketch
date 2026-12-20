# Verification — Experimental Stroke Cleaning Prototype

Kiểm tra ngày **20/10/2026 (Asia/Saigon)**. Artifact benchmark dùng ISO UTC (`2026-10-19T18:03:09.373Z`), tương ứng 01:03 ngày 20/10 tại Việt Nam. Không deploy hoặc cài dependency.

## Những kiểm tra đã chạy

- `npm.cmd test`: prototype gốc **19/19 tests pass**; sau cập nhật dashboard **23/23 tests pass**, thêm bốn tests cho viewport, Diff và numeric inputs. Test runner Node, không phải kết quả chạy notebook tham khảo.
- `node --check` cho ES modules: đã qua. ES modules thuật toán được dùng chung trong Node và browser Worker.
- `npm.cmd run bench`: đã chạy, lưu [benchmark-results.json](../results/benchmark-results.json), gồm raw samples của 20 runs/method/case, 3 warmups và thông tin môi trường.
- Browser Chromium qua Playwright: mở ứng dụng qua HTTP localhost, không có page errors trong hai lượt kiểm tra tương tác. Đã xem screenshot desktop.
- PDF/source tham khảo không được sửa; trạng thái Git của `shortstraw/` sạch. Chỉ thêm `prototype/` và ghi chú giai đoạn triển khai ở cuối `Docs/implementation_plan.md`.

### Unit/integration cases

| Kiểm tra | Kết quả được assert |
|---|---|
| Kernel MA/SG | Tổng hệ số=1, SG moments bậc 1/2=0, giữ quadratic tại interior |
| Resample | Tích lũy cạnh <h, endpoint dư chính xác, source mapping và work cap |
| Duplicate/timestamp | Cạnh 0 không chia 0, không xóa điểm khác tọa độ nhưng cùng t |
| ShortStraw | Minimum thật, một góc vuông đơn có một corner gần nhãn |
| Anchor/window | Raw anchor chính xác; cửa sổ không lọc qua anchor hoặc phần dư không đều |
| Raw invariance | Deep-frozen snapshot không đổi qua cả ba methods và đổi tham số |
| Tám thách thức | Fixture hình học có finite output, giữ stroke count/endpoints; giới hạn intent ghi rõ |
| Outlier/gap | Flag spike biết trước; default fallback giữ raw, không tự xóa |
| Fidelity rollback | Budget 0 trả raw; kiểm cả raw knots bị resample bỏ qua |
| Synthetic quality | SG giảm GT RMSE trên noisy-line fixture với budget cho phép |
| Nonuniform sampling | GT error nhỏ trên hai lịch; sampling comparison được tính |
| Junction | T-junction có manual anchor giữ gap=0 trong M3 |
| Trust boundaries | Từ chối NaN/Infinity, t giảm, invalid options/anchors/schema |
| Missing labels | GT/intent không bị bịa; dữ liệu không reference có GT=null |
| Work cap | M1/M2 có thể tiếp tục khi chỉ diagnostic detector quá budget; M3 fallback |

Các test không khẳng định ShortStraw luôn tìm đúng góc, giữ mọi loop/detail hay bảo toàn mọi junction.

### Browser interaction đã kiểm

1. Capture một nét qua mouse down/move/up: thu 37 raw points trong lượt đầu, xử lý sau mouse-up.
2. Đổi spacing sang 4 và chọn method: chuỗi JSON raw trong localStorage không đổi.
3. Hiển thị resampled points, switch cạnh nhau/chồng lớp; vẽ thêm được trong overlay.
4. Nạp outlier case: thông báo fallback hiện rõ, không trình bày như outlier đã bị sửa.
5. Nạp T-junction, chọn M3: measured junction gap 0; sửa anchor bằng controls raw index, raw coordinates giữ nguyên.
6. Nút benchmark ×20 trả p50/p95/max, không kẹt worker.
7. JSON invalid version bị từ chối, raw point count vẫn giữ; JSON raw export được đọc và so khớp đúng state.
8. Bản vẽ mới → undo phục hồi đúng raw; nhập lại JSON hợp lệ và reload khôi phục autosave.
9. Nét tự vẽ chỉ có GT “—”; capture metadata có ms, stroke-start, DPR và clipping.
10. Viewport **1440×1050/1000** và **375×900**; không overflow ngang toàn trang. Reduced-motion được bật khi kiểm mobile. Chưa kiểm người dùng dùng screen reader thật.

## Snapshot số đo

Môi trường: **Windows 10.0.26200 x64, Node v22.20.0, Intel Core i7-14650HX, 24 logical CPUs**. Options mặc định, cùng seeded fixtures. Các số dưới lấy từ artifact, không là SLA.

| Workload | M1 p95 ms | M2 p95 ms | M3 p95 ms | Ghi chú |
|---|---:|---:|---:|---|
| Đường synthetic 100 điểm | 1.024 | 1.057 | 0.867 | Không fallback |
| Đường synthetic 500 điểm | 1.973 | 1.868 | 1.523 | Không fallback |
| Đường synthetic 2.000 điểm | 4.928 | 4.739 | 4.651 | Không fallback, thấp hơn mục tiêu 50 ms **trên fixture này** |
| Stress 10.000 điểm | 32.174 | 32.230 | 41.478 | Không fallback; M3 max 53.742 ms |
| 100.000 điểm | 237.616 | 238.746 | 244.161 | **Fallback giữ raw**, thời gian vẫn gồm validation/preprocess |

Pipeline bao gồm detector chẩn đoán cho cả M1/M2/M3 và fidelity check; không gồm metrics/render/storage/Worker transfer. Worker browser, Node engine, garbage collection và lịch CPU có thể cho kết quả khác. Heap process sau toàn bộ benchmark khoảng 174,7 MB; **chưa đo peak memory từng method**.

Noisy-line fixture: raw GT RMSE **1.739 px**; M2 **1.392 px**, endpoint error **0**, max raw displacement **1.133 px** với default budget 2. M1 fallback trên fixture này vì budget, nên không diễn giải M1 fidelity=0 là chất lượng smoothing tốt. S-curve trong artifact cho MA GT RMSE thấp hơn SG; dữ liệu hiện tại không đủ kết luận một phương pháp luôn thắng.

## Chưa kiểm và giới hạn

### Kiểm tra bổ sung sau cập nhật dashboard

- Đã kiểm tra gõ spacing `1.25`, kéo slider `3.17`, nhập strength `35%` → tham số `0.35`; từ chối `99` ngoài khoảng và reset được cả ô sai đang focus. Đã sửa lỗi reset chỉ đưa slider về mặc định còn ô đang focus giữ giá trị sai.
- M1/M2 ẩn nhóm detector/anchor của M3; method đang chọn hiện mô tả, các method khác gập phần mô tả. Dark/Paper và layer controls chuyển được; Diff chọn đúng chế độ và không thay raw/autosave.
- Desktop 1440×900, 1366×768, 1280×720 và 1024×768 đã được kiểm kích thước. Khi drawer mở ở 1366×768, document height vẫn 768, canvas cao khoảng 162 px, KPI và drawer vẫn trong viewport. Drawer cuộn riêng khi cần xem thêm số liệu.
- Kiểm capture ở **devicePixelRatio=2** trong viewport 1280×720: tọa độ mong đợi `(100,200)` → `(700,400)` được thu với sai số <0.01 đơn vị sau letterboxing; benchmark ×20 vẫn chạy được. Mobile 375×812 có scrollbar dọc, không overflow ngang toàn trang; bảng rộng cuộn trong drawer.
- Đã xem screenshot Dark Grid và Diff; các lượt browser tương tác không phát sinh page errors. Bốn unit tests mới kiểm transform/inverse ở nhiều aspect ratios, Diff đúng raw-arc correspondence và không mutate raw, giới hạn vector, từ chối numeric input không hợp lệ.
- Không thay đổi ba thuật toán hoặc chạy lại benchmark core vì thay đổi này chỉ ảnh hưởng UI/visualization. `benchmark-results.json` giữ số đo core trước đó; thời gian render/round-trip mới được đo trực tiếp trong UI.

Chưa có pilot 5 người như kế hoạch, dữ liệu chuột thật nhiều thiết bị/DPI, thử Safari/Firefox, full accessibility audit hoặc peak-memory profiler. Scripted mouse events chỉ kiểm cơ chế capture/UI, không thay thử nghiệm người vẽ.

Outlier chỉ gắn cờ; threshold MAD là heuristic. ShortStraw có thể nhầm góc/curve và bỏ detail. T-junction được giữ nhờ manual anchor, không phải tự suy luận topology. localStorage/undo hữu ích trong nghiên cứu nhưng không là hệ thống backup; cần xuất raw JSON để giữ bản lâu dài.

## Auto: kiểm tra bổ sung

- `npm.cmd test`: 28/28 pass, gồm 5 tests Auto: phân nhánh thẳng/cong/góc/anchor; MA fallback chuyển SG đạt kiểm tra; giữ anchor khi M3 fallback; detector lỗi; empty/tap/duplicate; toàn bộ 9 fixtures giữ raw/endpoints; quyết định không dùng nhãn đánh giá; benchmark Auto chạy ứng viên.
- Chromium 1366×768: Auto mặc định, bảng có 4 hàng, góc chọn M3, jitter-line chọn M2, spike/gap giữ raw kèm lý do; chuyển Auto/thủ công và chỉnh strength không đổi localStorage raw. Chạy ×20 cho Auto và ba phương pháp. Không page errors; document height vẫn 768, canvas khoảng 251 px. Mobile 375×812 không overflow ngang.
- Benchmark artifact cũ chưa chạy lại: số đo trước đó chỉ cho ba phương pháp. Chưa validation quy tắc Auto/ngưỡng 0.995 trên tập chuột thật hoặc chứng minh Auto tốt hơn chọn thủ công; không có xác suất tin cậy hay tối ưu tham số tự động.
- Đã kiểm JSON tải xuống: chứa `report.methods.auto.results[].selection` và 20 mẫu benchmark Auto. Test junction chọn M3 cho nét có anchor, M2 cho nét còn lại; bản vẽ rỗng xử lý không lỗi. Trong test trình duyệt, F1 có thể là “—” khi thiếu nhãn: đây là trạng thái hợp lệ, không phải thiếu benchmark.

## Diff rõ hơn: kiểm tra bổ sung

- 29/29 unit tests pass; test mới kiểm profile có knot resample, ngưỡng đếm raw 0.1 px, maximum đúng, factor ×1/×5 và không mutate input, identity/empty.
- Chromium: test noisy-line hiển thị 213/241 raw points lệch ≥0.1 px, Max thật 1.133 px. Chuyển ×5→×20 làm thay đổi hình canvas nhưng không đổi raw autosave hoặc KPI; ×1 có chú giải đúng tỷ lệ. Dark/Paper, chuyển Diff/Cạnh nhau hoạt động; controls Diff ẩn ngoài Diff. Fixture spike/gap fallback báo raw/output trùng nhau.
- Desktop 1366×768 vẫn không cuộn document (canvas khoảng 215 px); mobile 375×812 không tràn ngang. Không phát sinh page errors. Node syntax checks cho app/renderer pass.
- Không chạy lại benchmark thuật toán vì thay đổi chỉ ở visualization; chưa đo render latency của Diff mới trên nét 100.000 điểm, chưa kiểm Firefox/Safari. Ghost phóng đại có thể bị cắt ở mép canvas; luôn dùng output xanh và KPI để đọc kết quả thật.

## Zoom/pan canvas: kiểm tra bổ sung

- `npm.cmd test`: 31/31 pass. Hai tests mới kiểm zoom/pan inverse capture ở nhiều aspect ratios, cùng tâm logic giữa hai canvas, zoom quanh con trỏ, giới hạn 100–800%, reset vừa khung và không mutate view đầu vào.
- Chromium DPR=2, 1366×768: +/−, wheel, kéo trên canvas Processed ở chế độ Cạnh nhau, phím mũi tên, Diff và reset hoạt động; hai canvas cùng tâm. Zoom/pan không đổi raw autosave hoặc KPI. Wheel khi đang vẽ không thay đổi zoom. Vẽ lúc zoom khoảng 180% cho tọa độ đầu sai số <0.001 đơn vị so với inverse transform dự kiến.
- Đã kiểm zoom đạt 800% và nút + bị disable; nút mũi tên pan hoạt động. Chọn raw anchor index 120 bằng click trên canvas đang zoom nhận đúng index 120.
- 1366×768 vẫn giữ document height=768, canvas khoảng 179 px khi có Diff và thanh zoom. Mobile 375×812 không tràn ngang. Không page errors trong lượt capture/pan; syntax checks app/renderer pass.
- Chưa kiểm pinch hai ngón, Firefox/Safari hoặc hiệu năng render ở zoom cao với 100.000 điểm. Không chạy lại benchmark thuật toán vì không đổi pipeline. Có nút +/− thay wheel và nút mũi tên thay thao tác kéo.

### WASD / mũi tên khi zoom

Chromium self-check có assertions: W/S và A/D di chuyển đúng và trả về tâm ban đầu; ArrowRight/Left và nút ↑ hoạt động khi không bật chế độ kéo. Bốn nút hướng luôn hiện. Dropdown ArrowDown và Ctrl+A không bị biến thành pan; raw localStorage không đổi; mobile 375 px không overflow ngang, không page errors. `node --check src/app/app.js` pass. Không chạy lại benchmark hoặc unit suite vì thay đổi ở mapping sự kiện UI; chưa kiểm Firefox/Safari.

### Mở rộng canvas

Chromium self-check có assertions ở DPR2, 1366×768: canvas Processed từ khoảng 531×214 px tăng thành 674×529 px trong Cạnh nhau. Sidebar ẩn; trạng thái và cảnh báo fallback vẫn hiện. Diff, zoom và WASD hoạt động, raw không đổi. Escape và nút thu gọn phục hồi bố cục/aria-pressed; mobile 375×812 không tràn ngang, nút thoát trong viewport. Không page errors. Syntax check app pass; không chạy lại benchmark/core unit suite vì chỉ đổi trình bày và sự kiện mở rộng. Chưa kiểm Firefox/Safari.

## Giảm răng cưa — 21/10/2026

- 36/36 tests pass: thêm kiểm kernel SG 5–21 và tái tạo quadratic, từ chối window chẵn/ngoài miền; giảm GT error răng cưa ở cùng budget, giữ raw/endpoints; xác minh góc vuông, manual anchor và T-junction; strict zero-budget/spike fallback; thu cửa sổ trước khoảng resample cuối không đều. Các test trước vẫn chạy.
- Chromium: mặc định window=11, budget=6; nạp fixture răng cưa, đổi window5→21 giảm GT RMSE 1.547→0.218 px; nhập10 bị từ chối; reset về11, raw localStorage không đổi. Diff, mở rộng, zoom hoạt động. Report tải xuống chứa windowSize và cornerCandidates. Không page errors; syntax checks pass.
- Đã chạy lại `npm.cmd run bench`, artifact hiện gồm Auto và 10 fixtures + runtime sizes. Node trên máy này: jagged p95 Auto 13.018 ms, M3 3.716 ms; runtime 2k Auto 9.712 ms; stress10k Auto 71.165 ms; 100k fallback Auto399.644 ms. Đây là pipeline, không gồm metrics/render/transfer; Auto chạy cả3 ứng viên. Không cam kết đạt50ms cho mọi nét.
- Đã tạo `cleaning-evaluation.json` bằng script riêng để so window5/11/21 ở cùng budget6 và cùng heuristic góc mới. Auto jagged: rawGT2.826, output5=1.547, 11=0.456, 21=0.218 px, không fallback. Detail: rawGT0.120, 11=0.185, 21=0.403 px: cửa sổ lớn gây mất chi tiết. Bản5 trong artifact không phải tái hiện toàn bộ code cũ, vì cùng dùng kiểm góc mới.
- Chưa validation chuột thật, pinch nhiều ngón, Firefox/Safari, human intent hoặc peak-memory. Các số/nhận xét SG5/budget2 trong phần kiểm tra lịch sử ở trên mô tả phiên bản trước; kết quả hiện tại nằm trong artifact mới và mục này.

### Độ dày nét

Chromium self-check: nhập6 đồng bộ slider và thay đổi bitmap canvas; kéo0.5 đồng bộ số; từ chối9 ngoài miền; nhận1.25/8. Diff và mở rộng giữ control; raw autosave và toàn bộ KPI không đổi. Mobile375px không overflow ngang, không page errors. Syntax checks app/renderer pass. Không chạy lại core tests/benchmark vì chỉ đổi visualization; chưa kiểm Firefox/Safari.

### Giảm mặc định về7 điểm

Đổi default pipeline và cả slider/input HTML từ11→7 để lọc nhẹ hơn theo yêu cầu mức khoảng8; SG đối xứng cần số lẻ. 36/36 tests pass, self-check validateOptions default=7; test so cửa sổ rộng dùng11 tường minh. Detail fixture Auto GT RMSE7=0.146 vs11=0.185 px. Chưa chạy lại browser/benchmark cho thay đổi giá trị mặc định; benchmark artifact vẫn ghi tham số11 của lượt đo trước.
