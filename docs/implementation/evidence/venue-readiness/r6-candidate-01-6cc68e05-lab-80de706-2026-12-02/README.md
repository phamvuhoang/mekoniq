# R6 candidate 01: source `6cc68e05`, Lab `80de7069` (02/12/2026)

Record Venue Readiness đầu tiên. `accepted:false`, chưa có sidecar chấp nhận. Archive thô ở `robot/evidence-archive/r6-chain-6cc68e05/`, nằm ngoài Git. Guard cần thư mục đã giải nén. Trong cây chỉ có các JSON cấp đầu, `index.json`, timeline `status.ndjson` và log các bước cuối. Identity ổn định. Status: [status-2026-12-03.md](../../../venue-readiness/status-2026-12-03.md).

| Gate | Trạng thái |
|---|---|
| G-VEN1, G-CLR1, G-RDY1, G-IMP1, G-WEB4, G-REG7 | `tested` |
| G-CLOUD4 | `not_run` trong record. CLD07 và CLD09 có bằng chứng x86-64 ở [supplement native](../../cloud-run/mekoniq-r6-native-6cc68e05-2026-12-03/README.md) (run `46995328470`, guard `cloud-run` qua). CLD08 chờ lệnh deploy |
| G-SITE1, G-HW-VEN | `blocked_external` |

19/22 case `tested`, 3 `not_run`, 0 `failed`. REG07 đọc lại `r5-r6-chain` cùng tuple (`records/r5-qualification.json`). Record đó có 42/48 case; G-VIO1 và G-CLOUD3 `not_run`, cả hai đã cắt khi đóng R5. Bản R5 đã chấp nhận vẫn là `r5-candidate-04`.

## Kết quả mặt bằng mẫu (`records/readiness-report.json`, `records/fleet-comparison.json`)

- Q1: cả 4 bàn tới được từ `pass`, đều ở mức `aligned_only`.
- Q2: cửa D1 đo 0.90 m. Robot `amr-1` cần 0.58 m khi đi thẳng và 0.97 m khi xoay, nên phải đi thẳng qua cửa.
- Q4, seed 61, 4 đơn:
  - 1 robot (IR-VEN01): `completed` 4/4, makespan 183 s.
  - 2 robot (IR-VEN02): `needs_attention` `COMMAND_EXPIRED`, 3/4. Đơn `t-02` hết hạn khi robot01 giữ đặt chỗ `__venue_movement__`. Người dùng quyết định ngày 02/12 ghi đúng như vậy.

## Chuỗi

Driver `robot/evidence-archive/r6-handover-6cc68e05/run-r6-chain-v1.sh` là R5 v10 sửa lại: bỏ CLD05, đổi R5 guard thành `r5-readback.mjs`, thêm các bước 32–34 cho R6. Chuỗi chạy từ 02/12 13:25Z tới 23:29Z, mọi bước exit 0, kết thúc `finished ["0","1"]`. Guard 17c (r2b), 27 (R4) và 34 (R6) đều 13/13.

Ba lần chạy trước ở các tuple cũ đã hỏng và được giữ lại (`r6-chain-ef4b7c57`, `r6-chain-b22363ad`, `r6-chain-b22363ad-2`). Lý do ghi trong status.
