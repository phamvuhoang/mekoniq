# R6 candidate 02: source `75be1edb`, Lab `dee62ef1` (03/12/2026)

Record Venue Readiness hiện hành, `accepted:false`, chưa có sidecar chấp nhận. Nó thay `r6-candidate-01` (source `6cc68e05`, Lab `80de7069`); bản đó vẫn còn trong lịch sử Git. `75be1edb` chỉ thêm vào workflow `r6-cld-native.yml` bước lưu chính image đã test (artifact `r6-image-…`), để CLD08 deploy đúng image CI đó. Run của candidate-01 không giữ `image.tar`.

Archive thô nằm ở `robot/evidence-archive/r6-chain-75be1edb-4/`, ngoài Git. Guard cần thư mục đã giải nén. Trong cây chỉ có:
- các JSON cấp đầu;
- `index.json`;
- timeline `status.ndjson`;
- log các bước cuối.

Identity ổn định. Status: [status-2026-12-03.md](../../../venue-readiness/status-2026-12-03.md).

| Gate | Trạng thái |
|---|---|
| G-VEN1, G-CLR1, G-RDY1, G-IMP1, G-WEB4, G-REG7 | `tested` |
| G-CLOUD4 | `not_run` trong record. Supplement có đủ bằng chứng: [native](../../cloud-run/mekoniq-r6-native-75be1edb-2026-12-03/README.md) cho CLD07 và CLD09 trên x86-64 thật, [CLD08](../../cloud-run/mekoniq-r6-75be1edb-2026-12-04/README.md) trên Cloud Run `00009-9hr`; guard `cloud-run` qua |
| G-SITE1, G-HW-VEN | `blocked_external` |

19/22 case `tested`, 3 `not_run`, 0 `failed`.

REG07 đọc lại record `r5-r6-chain` cùng tuple (`records/r5-qualification.json`). Record đó có 42/48 case `tested`; G-VIO1 và G-CLOUD3 `not_run`, cả hai đã cắt khi đóng R5. Bản R5 đã chấp nhận vẫn là `r5-candidate-04`.

## Kết quả mặt bằng mẫu

Nguồn: `records/readiness-report.json`, `records/fleet-comparison.json`. Ba artifact mặt bằng giống hệt candidate-01 từng byte.

- **Q1:** cả 4 bàn tới được từ `pass`, đều ở mức `aligned_only`.
- **Q2:** cửa D1 đo 0.90 m. Robot `amr-1` cần 0.58 m khi đi thẳng và 0.97 m khi xoay, nên phải đi thẳng qua cửa.
- **Q4** (seed 61, 4 đơn):
  - 1 robot (IR-VEN01): `completed`, 4/4, makespan 183 s.
  - 2 robot (IR-VEN02): `needs_attention` `COMMAND_EXPIRED`, 3/4. Người dùng quyết định ngày 02/12 ghi đúng như vậy.

## Chuỗi

Driver `robot/evidence-archive/r6-handover-75be1edb/run-r6-chain-v2.sh` giống v1, khác hai điểm:
- đổi id candidate;
- commissioning venv đặt ở `r6-handover-75be1edb/commissioning-python311`, dựng lại với đúng các phiên bản đã ghim sau khi dọn đĩa.

Chuỗi chạy từ 03/12 02:43Z tới 14:32Z. Mọi bước exit 0, kết thúc `finished ["0","1"]`. Guard 17c (r2b), 27 (R4) và 34 (R6) đều 13/13.

Ba lần chạy trước ở cùng tuple hỏng và được giữ lại:
- `r6-chain-75be1edb`: tiến trình bị hệ thống dừng khi máy thiếu bộ nhớ.
- `r6-chain-75be1edb-2`: thiếu commissioning venv, exit 2.
- `r6-chain-75be1edb-3`: hỏng ở bước 02. Test `bench-cli` KCF02 báo `HOST_TICK_LATE` khi load 12–14; chạy riêng qua 3/3.

Các lần hỏng ở tuple cũ hơn được ghi trong lịch sử của candidate-01.
