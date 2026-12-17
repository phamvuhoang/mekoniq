# A0 candidate 02: source `9fba2c53`, Lab `91528668` (13/12/2026)

Đây là record phát hành của tuyến tay máy (A0 + X0) trên `main` local, ghi theo bước 2 trong lệnh của chủ dự án. Record mang `accepted:false`, không có sidecar chấp nhận, chưa ký.
- Runbook: [a0-qualification.md](../../../../operations/a0-qualification.md).
- Trạng thái: [status-a0.md](../../../arm-track/status-a0.md), [status-a1.md](../../../arm-track/status-a1.md).

Archive thô ở `robot/evidence-archive/release-chain-9fba2c53/` (25 GB), ngoài Git. Guard cần thư mục đã giải nén. Trong cây chỉ có:
- `qualification.json` của record A0 và `sentinels.json`;
- `index.json`;
- `records/`: các JSON cấp đầu của chuỗi, năm artifact A0 nhỏ, record tuyến A1 (`a1-track-*.json`) và báo cáo khả thi A1;
- timeline `status.ndjson`, gồm cả lượt hỏng và lượt chạy tiếp;
- `logs/`: log các bước cuối, log của bước `04-r1` hỏng (`04-r1.log.failed-1`) và kết quả lần thăm dò Webots (`04-r1-probe-results.ndjson`).

`joint-run-report.json` (9,5 MB) chỉ có trong archive thô. `index.json` ghi sha256 của nó.

## Tuple

- Source `9fba2c53d37a788a4c757a87055119279474d905`, Lab `91528668af0ec60daa75f179bda465c11aa49c35`.
- Pin `9fba2c53`: artifact `2b5ab80d68e8f32fb641ed455bec50a6ac8c730c90c984c628eacb1142c5dbe1`, schema `cba488d798bc55b5dbd0fb4fefe77704b01a9d947238847a9e7e7192fae6816c`.
- Nền tảng `darwin-arm64`, Node v24.22.2.
- Mọi `qualification.json` của chuỗi mang source `9fba2c53` và `accepted:false`. Identity ổn định.
- CI GitHub của tuple: run 48933224071 trên `91528668`, xanh cả 7 job.

## Gate của `a0-candidate-02`

| Gate | Trạng thái |
|---|---|
| G-ARM1, G-HIF1, G-JOINT1, G-WEB5, G-REG8 | `tested` |
| G-CLOUD5 | `not_run`: CLD10 (`PUSH_ORDER_PENDING`), CLD11 (`DEPLOY_ORDER_PENDING`) |
| G-ARM-HW, G-HIF-HW | `blocked_external` |

- Case: 19/21 `tested`, 2 `not_run`, 0 `failed`.
- Reader (`36-a0-readback`) trả `{"problems":[]}`. Guard `sim-extension` (`37-a0-guard`) đạt 13/13.
- Mọi số đo là mô phỏng trên Mac arm64 với MuJoCo 3.17.0. Chưa gì được kiểm trên phần cứng.

## Giá trị canh (`sentinels.json`, `darwin-arm64`)

| Canh | Giá trị |
|---|---|
| `arm.mock.jobsCompleted` | 4 |
| `arm.mujoco.jobsCompleted` | 4 |
| `arm.mujoco.endTick` | 1319 |
| `arm.mujoco.maxPlaceOffsetM` | 0.007890283949538963 m |
| `serve.mock.fd01Served` | 1 |
| `serve.mock.fd01EndTick` | 1695 |
| `joint.served` | 2 |
| `joint.handoffsPassed` | 2 |
| `joint.endTick` | 10844 |

Cả chín giá trị trùng `a0-candidate-01`.

## Suite của record A0

| Suite | Test |
|---|---|
| `ars-unit` | 119/119 |
| `ars-gateway` | 9/9 |
| `hif-unit` | 87/87 |
| `cell-contracts` | 49/49 |
| `cell-runtime` | 19/19 |
| `joint` | 3/3 |
| `ars-mujoco` | 7/7 |
| `hif-standin` | 1/1 |
| `track-unit` | 16/16 |
| `web-unit` | 30/30 |
| `e2e-arm-journey` | 1/1 |
| `e2e-arm-groups` | 10/10 |
| `e2e-arm-sample` | 5/5 |

## Record đầu vào cùng tuple

- `r4-7525e01f-chain`, `r5-7525e01f-chain`, `r6-7525e01f-chain` là đầu vào của A0, không phải bản phát hành R4/R5/R6 mới.
- Id của chúng mang `7525e01f` vì id được đặt cố định từ driver v2. Identity của cả ba là source `9fba2c53`.

| Record | Case `tested` | Gate không `tested` | Guard / reader |
|---|---|---|---|
| IR-SIM | 30/30 | — | |
| R1 | 18/19 (ALG04 `not_run`) | — | |
| R1.1 | 11/11 | — | |
| R2a | 21/22 | G-CLOUD1 `blocked_external` | |
| R2b | 20/21 | G-HOST1 `blocked_external` | guard 17c 13/13 |
| `r4-7525e01f-chain` | 54/56 | G-CLOUD2 `not_run` | guard 27 13/13 |
| `r5-7525e01f-chain` | 42/48 | G-VIO1, G-CLOUD3 `not_run`; G-BENCH1, G-SAFE1 `blocked_external` | reader 31 không có issue |
| `r6-7525e01f-chain` | 19/22 | G-CLOUD4 `not_run`; G-SITE1, G-HW-VEN `blocked_external` | reader 33 không có problem; guard 34 13/13 |

## Record tuyến A1 (bước 38–39)

- `records/a1-track-qualification.json` (thư mục thô `a1-7525e01f/`). Tên thư mục cố định trong driver; identity của record là source `9fba2c53`, `identityStable: true`. Record tuyến không bao giờ được ký.
- Gate:
  - G-KIN1 `tested`.
  - **G-FEA1 `failed`.** Trạm `handoff` mang `needs_measurement` với lý do `CLEARANCE_LOW`: cặp `link-6:tray` có khoảng hở 0,013702875906487742 m, dưới ngưỡng 0,02 m. Trạm `nozzle-stand` `reachable`, 8/8 góc.
  - G-WEB6 `tested`, G-JOINT1 `tested`, G-CLOUD6 `not_run`.
- Kết quả G-FEA1 `failed` là đúng. Nó trùng mốc trước khi đo (`a1-track-8da6b3fb`, 13,7 mm) và được ghi nguyên như vậy.
- Reader (`39-a1-readback`) trả `{"problems":[]}`.
- Lần chạy MuJoCo của A1: 4 việc xong, chu kỳ 645 tick.
- Suite: `kin-unit` 35/35, `kin-oracle` 32/32, `kin-py` 3/3, `fea-unit` 64/64, `fea-gateway` 11/11, `web-unit-a1` 32/32, ba e2e 1/1 + 10/10 + 4/4.

## Image container

Bước 01b và 29b lưu đúng image mà các bước container đã kiểm. Hai file `image.tar` nằm ở `images/r4/` và `images/r5/` trong archive thô; giữ cho quy tắc "chỉ deploy image đã kiểm".

| | Image id | SHA-256 của `image.tar` |
|---|---|---|
| R4 (bước 01) | `sha256:6955dd7bdf0f0e4c2aa6cbac34e57da0756194c8f5f669743315051883d9045e` | `f30803af47057dc60c20412fc776a60c1ded72abea000124ac096d69d5535312` |
| R5 (bước 29) | `sha256:6955dd7bdf0f0e4c2aa6cbac34e57da0756194c8f5f669743315051883d9045e` | `a20d28459d40d7b7292d4739a74bc5d112bcbb7b5475201f52a904eb07d6744c` |

- Đây là image `linux/arm64`. Image amd64 cho Cloud Run chưa được dựng trong chuỗi này.
- Hai tar cùng image id nhưng khác sha256.

## Chuỗi

- Driver: `robot/evidence-archive/release-handover-7525e01f/run-release-chain-v4.sh`. Nó là v3 nguyên vẹn, chỉ đổi tuple. v3 là driver A0 v1 với các thay đổi sau:
  - id đầu vào mới;
  - thêm các bước 01b, 29b (lưu image), 38-a1 và 39-a1-readback;
  - giữ bước `17a`.
- Chuỗi chạy từ 13/12 00:27:47Z tới 12:04:45Z (11 giờ 37 phút). Kết thúc `local_chain_done release_recorded accepted_false`, `finished ["0","1"]`.
- Có 54 bước khác nhau, đều exit 0 ở lần chạy cuối. Tám bước 00a–03 chạy ở lượt đầu; 46 bước từ `04-r1` trở đi chạy ở lượt tiếp.

### Một lần chạy tiếp theo TQ-09

- **Lỗi.** `04-r1` exit 1 lúc 01:50:10Z, chuỗi dừng `finished ["1","0"]`.
  - Campaign R1 chạy 20 run: 17 đạt, 3 không đạt.
  - Run gốc gây lỗi là `002-WB-FD01-serve-3d-v1-s5-r2`: `RUN_ERROR:PLANT_START_FAILED:WEBOTS_VERSION_MISMATCH`. Ở lần đó `webots --version` không trả chuỗi dạng `R\d{4}[a-z]`.
  - Hai run 001 và 003 của seed 5 chỉ hỏng `REPEATABLE`, vì run 002 không có trace.
- **Vì sao lỗi nằm ngoài tuple:**
  - `22af0505..9fba2c53` không đổi gì trong `robotics/simulation-3d` hay `packages/lab-runtime/src/v2/simulation3d`.
  - Lượt chuỗi 2 đã qua `04-r1` trên cùng mã Webots.
  - 19 run còn lại khởi động cùng binary đó mà không lỗi.
- **Thăm dò** (`logs/04-r1-probe-results.ndjson`). Lời gọi `host_engine()` được chạy y hệt 20 lần, cùng argv, env và hạn 30 s. Kết quả 20/20: exit 0, phiên bản `R2025a`, 148–407 ms.
- **Chạy tiếp lần 1.** Đây là lần thử lại 1/2 của bước và 1/4 của chuỗi.
  - Driver: bản chép `run-release-chain-v4-resume.sh`. Nó chỉ thêm chế độ chạy tiếp: bỏ qua các bước trước `04-r1`, và các file đầu chuỗi mang hậu tố `.resume-1`.
  - Bắt đầu lúc 01:52:42Z. `04-r1` exit 0, 18/19 case, cả sáu gate `tested`.
- **Output hỏng được giữ** trong archive thô: `r1.failed-1/` và `logs/04-r1.log.failed-1`. `status.ndjson` có dòng lý do `tq09_resume_reason`.

`17a-full-source-ci` (namespace Supabase riêng):
- unit: 284/284 file (3563 test);
- contracts: 19/19 file (170 test);
- integration: 230 file qua và 1 bỏ qua (1643 test qua, 9 bỏ qua).

Guard 17c, 27, 34 và 37 đều 13/13.

| Bước | Phút | Bước | Phút |
|---|---|---|---|
| 00a–00d nạp venv | 0,1 | campaign + verify `cil-v2` | 31,9 + 0,9 |
| 01-container, 01b | 4,9 + 0,2 | `bench-v2` | 0,4 + 0,1 |
| 02-regression | 33,9 | `fault-v1` | 25,9 + 0,4 |
| 03-irsim | 17,8 | `tray-v1` | 9,7 + 0,2 |
| 04-r1 (hỏng, rồi chạy tiếp) | 25,4; 26,0 | `perception-gap-v1` | 96,1 + 1,6 |
| 05-r11 | 5,4 | `mj-cell-recovery-v2` | 19,8 + 1,1 |
| 06-r2a | 14,9 | 25-calibration | 1,1 |
| 07-build | 0,1 | 26-r4 | 69,9 |
| 08-web05 | 3,5 | 27-acceptance-guard | 5,5 |
| 09-web-capture | 3,8 | `stop-v1` | 4,1 + 0,2 |
| 10-web-verify | 0,3 | 29-container-r5, 29b | 0,3 + 0,2 |
| 11-physics, 12 | 8,2 + 0,1 | 30-r5 | 14,0 |
| 13-cell, 14 | 10,2 + 0,6 | 31-r5-readback | 5,5 |
| 15-semantic-study | 0,9 | 32-r6 | 16,2 |
| 16-supabase-stop | 0,1 | 33-r6-readback | 5,7 |
| 17a-full-source-ci | 156,9 | 34-r6-guard | 5,9 |
| 17b-r2b | 21,2 | 35-a0 | 20,5 |
| 17c-r2b-guard | 0,9 | 36-a0-readback | 5,9 |
| 18-supabase-start | 0,4 | 37-a0-guard | 6,3 |
| | | 38-a1, 39-a1-readback | 8,6 + 0,1 |

## Trước chuỗi này

Hai lượt trước trên cùng bản phát hành đều hỏng vì lỗi nằm trong tuple, nên chuỗi phải chạy lại từ đầu:

1. **`release-chain-7525e01f/`** (driver v2, Lab `9ab7531c`): hỏng ở `02-regression`. Spec WEB24 chạy trong lượt trình duyệt không có runtime mà thiếu mã ghép phiên. Sửa ở Lab `22af0505`: WEB24 chạy qua launcher mock.
2. **`release-chain-7525e01f-2/`** (driver v3, Lab `22af0505`): hỏng ở `06-r2a`. Ba schema A2 (`arm-program-set-v1`, `arm-teach-policy-v1`, `arm-teach-record-v1`) không có `$id`, gây `KeyError` trong `test_compile.py`. Sửa ở source `9fba2c53`, kèm test `tests/contracts/schema-ids.test.ts`; pin ở `d26dd157`, WEB25 ở `91528668`.

Trước lượt 3 có một lượt quét toàn bộ suite của các recorder bước 06–39: `robot/evidence-archive/release-handover-7525e01f/sweep-3/`, 111 suite. Sáu kết quả khác 0, được phân loại trong `sweep-3/reruns/README.md`:
- `r2a-ma-py`, `r2b-regression` và `r4-rec-engine` là lỗi của trình chạy lượt quét:
  - `r2a-ma-py` chạy sai thư mục làm việc. Chạy lại: 335 qua.
  - `r2b-regression` chạy không qua owned-source-ci. Chạy lại qua đó: 62 qua, 1 bỏ qua vì cổng env.
  - `r4-rec-engine` vướng giới hạn 600 s của lượt quét, trong khi recorder cho 6100 s. Chạy lại: 7/7, 1088 s.
- Ba spec e2e R4 báo `MUJOCO_WORKER_LEFT_RUNNING`. Chạy lại mỗi spec 2 lần: 0/6 lần tái hiện.
- Không ngưỡng hay phép kiểm nào bị nới.

## Chưa có trong chuỗi

- Các giai đoạn chưa có recorder: S-SCAN, A2 (teach / Cell), bench, S-LADDER.
- Năm spec Playwright của Lab không recorder hay script nào chạy: `arm-teach-journey` (bị cấu hình bỏ qua), `ladder-mock`, `mujoco-fault-sample`, `twin-replay-inplace`, `twin-runbar-layout`.
