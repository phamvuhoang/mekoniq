# R5 candidate 04 — source `e4dadcab`, Lab `7b965a64` (01–02/12/2026)

Hoàng Pham(Henry) đã chấp nhận bảy gate `tested` lúc `2026-12-02T03:27:04Z`. [Phạm vi và điều kiện đã ký](acceptance.json). Bản ghi gốc giữ `accepted:false`. Archive thô ở `robot/evidence-archive/r5-chain-e4dadcab/` (ngoài Git; guard cần thư mục đã giải nén); CLD05 (CI x86-64 thật, run GitHub Actions `46532153404`, nhánh `r5/cld05` ở `e4dadcab`) ở `robot/evidence-archive/r5-cld05-e4dadcab/`. Cây bằng chứng gồm các JSON cấp trên, `index.json` và `acceptance.json`. Identity ổn định (`sha256` record `91a271a2…`). Thay thế `r5-candidate-03` (`9de1a285` / `a3b2f9f4`, còn trong lịch sử git).

| Gate | Trạng thái |
|---|---|
| G-DEV1, G-ELE1, G-DOC1, G-STP1, G-DGN1, G-WEB3, G-REG6 | `tested` |
| G-VIO1 | `not_run`: VIO01–04, E14 cắt (quyết định 26/11) |
| G-CLOUD3 | `not_run`: CLD04, CLD05 `tested`; CLD06 `deploy_order_pending` tại thời điểm ghi. Xem [bản bổ sung trên 00008-dkf](../../cloud-run/mekoniq-r5-cld06-2026-12-02/README.md) |
| G-BENCH1, G-SAFE1 | `blocked_external` |

43/48 case `tested`, 5 `not_run`, 0 `failed`. REG06 = `r4-candidate-06` cùng tuple (`records/r4-qualification.json`; 10/11 gate, 54/56 case; CLD02, CLD03 `not_run`). Bản R4 phát hành vẫn là `r4-candidate-02`.

## Vì sao có tuple này
`e3530a3f` (người băng qua và kẹp nông) đưa chương trình kẹp lên revision 2; chuỗi ở tuple đó dừng ở bước `26-r4` với `WEB10_SAMPLE_FAILED:belief-recovery`, vì verifier bác mẫu replay công khai chụp bằng revision 1 (giữ ở `robot/evidence-archive/r5-chain-e3530a3f-FAILED-web10-retired-grasp-revision/`). `e4dadcab` cho **chỉ đường đọc replay** chấp nhận revision 1, với đúng digest (`tests/integration/replay-shipped-samples.test.ts`); `922a6ea7` đưa xử lý SIGINT/SIGTERM của `lab-runtime` lên trước dòng "ready" (race làm hỏng một test ở bước 02 của chuỗi trước). Revision 1 ngoài đường replay vẫn bị gắn `GRASP_PROGRAM_IDENTITY_MISMATCH`.

## Chuỗi và guard
Driver `run-final-chain-v10.sh` (= v9 + `r4-candidate-06`), 01/12 09:37Z → 19:55Z (10 giờ 18 phút), mọi bước exit 0 tới bước 31, `finished ["0","1"]`. Guard trong chuỗi: 17c r2b, 27 R4, 31 R5, đều 13/13. Supabase `mekoniq-w00-w04` dừng ở bước 16, chạy lại ở bước 18.

## Những lần không đạt phải nêu
- **CI `7b965a64`, lần 1 thất bại** ở hai test nhạy thời gian trên runner chậm hơn khoảng 31 %: `lab-v2-bv01-sil` "missing-cup window" (đọc `run.json` sau một giấc ngủ 500 ms cố định, thực tế tới 786 ms) và `lab-v2-paced-step` (giới hạn 3 % thời gian thực, +6.5 % khi tải). Cả hai tái hiện cục bộ dưới tải CPU; file test không đổi so với commit sửa; **không sửa**. Lần 2 xanh toàn bộ (112/112 ca cũ có chủ). Log ở `robot/evidence-archive/ci-engine-hosts-7b965a64/`.
- **Lần chạy chuỗi đầu ở cùng tuple thất bại ở bước 02** (bốn test trình duyệt của Lab; Mac chạy bằng pin): hai lần Chrome hệ thống chết khi khởi động (dyld thiếu framework 158.0.8127.89; không tái hiện, nguyên nhân chưa xác định), thêm `arm-cell` framing 0.302 và `engineering-design` MOUNT_MISMATCH (cùng kiểu chập chờn ngày 18/11). Không đổi mã; chạy lại trên nguồn AC với thư mục ra mới; bước 02 đạt (84/0/42). Giữ ở `…/r5-chain-e4dadcab-FAILED-lab-browser-regression/` và `…-browser-rerun-diag/`.

- **CI trên `main` ở `fdfad3f4`** trượt một ca `lab-v2-paced-step` ở lượt 1. Lượt 2 chạy lại riêng job `verify` trên cùng SHA và giữ nguyên ngưỡng 3%. Workflow đạt 5/5 lúc 03:16 UTC ngày 02/12. Integration có 218 file, 1.493 test đạt, 70 bỏ qua, 0 fail và 0 error. Nguyên nhân phép đo thời gian trượt ở lượt 1 vẫn chưa được xác nhận. [Lượt 1](https://github.com/phamvuhoang/mekoniq/actions/runs/46754266693/attempts/1) · [Lượt 2](https://github.com/phamvuhoang/mekoniq/actions/runs/46754266693/attempts/2)

## Giới hạn còn lại
Mọi số điện là `assumed`/`candidate`; mọi số dừng là mô hình chưa hiệu chuẩn; `hardwareValidated:false`, `controlAuthority:false`. Giới hạn mở ngón kẹp 76 mm là giả định từ một lần kẹp nông quan sát (73.8 mm; lần kẹp tốt thấp nhất cao hơn 1.5 mm). Tham số người băng qua đã sửa một lần sau lần chạy đầu. Hành vi Cloud Run cho các ca này chưa đo.

## Kết quả đóng sau deploy

CLD06 ghi nhận `CLD06_TOLERANCE_EXCEEDED:peakDecelerationMps2`. Các gate được cắt là `G-VIO1`, `G-CLOUD3`. Guard đóng candidate 04 đạt 13/13. Tên phát hành **R5 không có I/O ảo, CLD06 chuyển sang R6**. [Bằng chứng và log guard](../../cloud-run/mekoniq-r5-cld06-2026-12-02/README.md)
