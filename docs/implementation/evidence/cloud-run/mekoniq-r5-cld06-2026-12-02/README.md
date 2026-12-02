# CLD06 của r5-candidate-04 trên Cloud Run

CLD06 ghi nhận `CLD06_TOLERANCE_EXCEEDED:peakDecelerationMps2`. `checkR5Closing` trả `closed:true` với tên phát hành **R5 không có I/O ảo, CLD06 chuyển sang R6**. Áp dụng quyết định phạm vi ngày 27/11 cho kết quả đọc lại trên candidate 04, hai gate được cắt là `G-VIO1` và `G-CLOUD3`. [Quyết định phạm vi](../mekoniq-r5-cld06-2026-11-27/README.md#quyết-định-phạm-vi-và-triển-khai)

Candidate giữ `accepted:false`. [Acceptance của candidate](../../hardware-electrical/r5-candidate-04-e4dadcab-lab-7b965a6-2026-12-01/acceptance.json) ghi phạm vi bảy gate đã được người duyệt chấp nhận.

## Đối tượng đo

- Source `e4dadcab13f1d8e134bb5852e5fcd9cbe4467015`, Lab `7b965a640cb6d8010380fc726ee4ce62b1fe9a43`. SHA-256 của `qualification.json` là `91a271a2d6d2e252968beb1de69e1e5e731d7c9ba4721b4d32b717bf85df5396`. [Hồ sơ candidate 04](../../hardware-electrical/r5-candidate-04-e4dadcab-lab-7b965a6-2026-12-01/README.md)
- Revision `mekoniq-lab-runtime-00008-dkf` chạy image `asia-southeast1-docker.pkg.dev/mekoniq/lab/mekoniq-lab-runtime@sha256:6df09ece5fba78e34753aa33368890cee086f40af2aeb36988bf0094efdd15ec`. Recorder kiểm tra revision và digest trước và sau phép đo. [Bản ghi triển khai](../mekoniq-r5-e4dadcab-2026-12-02/README.md)
- Tham chiếu chạy native macOS arm64 trên runtime đã pin với cấu hình mobile của Lab và access key qua biến môi trường. Ca MJ-TRAY01 dùng `tray-stop-coast-v1`, seed 7. Lệnh dừng lúc 12.000 ms ứng với tick 601.
- Recorder tải và đọc lại toàn bộ chunk vật lý (7 trên Mac và 7 trên Cloud Run). Cả hai run đã được archive. Health và ba digest điện khớp kỳ vọng. [Các checksum](checksums.json)

## Kết quả

Điều kiện đầu vào trong 25 tick trước khi dừng đạt. Controller ghi receipt dừng ở tick 601. Torque của cả hai bánh về 0 ngay tick đó. Hai run kết thúc `needs_attention`, served 0, cốc còn trên khay. Mac đứng yên ở tick 765, cloud ở tick 763. Dung sai cho từng phép so là 5%. [Verdict từ stream](summary.json)

| Chỉ số | Mac | Cloud Run | Độ lệch | Kết quả |
|---|---:|---:|---:|---|
| Quãng đường dừng (m) | 0.813776 | 0.814523 | 0.092% | đạt |
| Thời gian dừng (ms) | 3280 | 3240 | 1.220% | đạt |
| Giảm tốc đỉnh (m/s²) | 0.172052 | 0.181025 | 5.215% | vượt ngưỡng |

## Đọc lại

Guard đóng chạy với `LAB_R5_CLOSING=1`, `LAB_R5_CUT=G-VIO1,G-CLOUD3`, `LAB_SIMEXT_EVIDENCE_DIR` trỏ tới archive candidate 04 và `LAB_CLOUD_EVIDENCE_DIR` trỏ tới bản bổ sung này. Kết quả 13/13. Log nằm ngoài Git ở `robot/evidence-archive/r5-closing-e4dadcab/guard.log`, SHA-256 `d9df7d979890fba5ef27660566321f8d231114a2851e4c7725fe883d4fcdd29c`. [Quy trình R5](../../../../operations/r5-qualification.md)

Phép đo này bao phủ ca dừng khẩn CLD06. Kết quả thử crossing và grasp trên CI được lưu riêng.
