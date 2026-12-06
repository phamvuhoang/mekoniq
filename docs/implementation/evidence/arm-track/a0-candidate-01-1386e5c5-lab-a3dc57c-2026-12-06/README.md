# A0 candidate 01: source `1386e5c5`, Lab `a3dc57cb` (05–06/12/2026)

Record phát hành đầu tiên của tuyến tay máy (A0 + X0), `accepted:false`, chưa có sidecar chấp nhận. Runbook: [a0-qualification.md](../../../../operations/a0-qualification.md). Trạng thái: [status-a0.md](../../../arm-track/status-a0.md).

Archive thô nằm ở `robot/evidence-archive/a0-chain-1386e5c5/` (19 GB), ngoài Git. Guard cần thư mục đã giải nén. Trong cây chỉ có:
- `qualification.json` của record A0 và `sentinels.json`;
- `index.json`;
- `records/`: các JSON cấp đầu của chuỗi và năm artifact A0 nhỏ;
- timeline `status.ndjson`;
- `logs/`: log các bước cuối.

`joint-run-report.json` (9,5 MB) chỉ có trong archive thô; `index.json` ghi sha256 của nó.

## Gate của `a0-candidate-01`

| Gate | Trạng thái |
|---|---|
| G-ARM1, G-HIF1, G-JOINT1, G-WEB5, G-REG8 | `tested` |
| G-CLOUD5 | `not_run`: CLD10 (`PUSH_ORDER_PENDING`), CLD11 (`DEPLOY_ORDER_PENDING`) |
| G-ARM-HW, G-HIF-HW | `blocked_external` |

19/21 case `tested`, 2 `not_run`, 0 `failed`. Identity ổn định. Reader (`36-a0-readback`) trả `{"problems":[]}`; guard `sim-extension` (`37-a0-guard`) 13/13.

`GRIP_NOT_FORMED` chỉ được chứng minh trên mock (`ars-unit`). Mọi số đo là mô phỏng trên Mac arm64, MuJoCo 3.17.0; chưa gì được kiểm trên phần cứng.

## Giá trị canh (`sentinels.json`, nền tảng `darwin-arm64`)

| Canh | Giá trị | Luật so (`scripts/track-sentinels.json`) |
|---|---|---|
| `arm.mock.jobsCompleted` | 4 | bằng |
| `arm.mujoco.jobsCompleted` | 4 | bằng |
| `arm.mujoco.endTick` | 1319 | ±1 tick |
| `arm.mujoco.maxPlaceOffsetM` | 0.007890283949538963 m | ±0.0001 m |
| `serve.mock.fd01Served` | 1 | bằng |
| `serve.mock.fd01EndTick` | 1695 | bằng |
| `joint.served` | 2 | bằng |
| `joint.handoffsPassed` | 2 | bằng |
| `joint.endTick` | 10844 | ±1 tick |

Ba dung sai do người dùng chốt ngày 04/12. Các số đo `arm.mujoco.*` và `joint.endTick` trùng năm lần đo lặp ở Task 17. Giá trị canh chỉ so trên cùng nền tảng (TQ-04).

## Suite của record A0

| Suite | Test |
|---|---|
| `ars-unit` | 119/119 |
| `ars-gateway` | 7/7 |
| `hif-unit` | 87/87 |
| `cell-contracts` | 49/49 |
| `cell-runtime` | 19/19 |
| `joint` | 3/3 |
| `ars-mujoco` | 7/7 |
| `hif-standin` | 1/1 (12 run) |
| `track-unit` | 15/15 |
| `web-unit` | 25/25 |
| `e2e-arm-journey` | 1/1 |
| `e2e-arm-groups` | 10/10 |
| `e2e-arm-sample` | 5/5 |

## Record đầu vào cùng tuple

`r4-a0-chain`, `r5-a0-chain`, `r6-a0-chain` là đầu vào của A0, không phải bản phát hành R4/R5/R6 mới.

| Record | Case `tested` | Gate không `tested` |
|---|---|---|
| IR-SIM | 30/30 | — |
| R1 | 18/19 (ALG04) | — |
| R1.1 | 11/11 | — |
| R2a | 21/22 | G-CLOUD1 `blocked_external` |
| R2b | 20/21 | G-HOST1 `blocked_external` |
| `r4-a0-chain` | 54/56 | G-CLOUD2 `not_run` |
| `r5-a0-chain` | 42/48 | G-VIO1, G-CLOUD3 `not_run` |
| `r6-a0-chain` | 19/22 | G-CLOUD4 `not_run` |

Ba artifact mặt bằng của `r6-a0-chain` (`venue-mission`, `fleet-comparison`, `readiness-report`) trùng từng byte với bản của `r6-candidate-02` đã có trong cây.

## Chuỗi

Driver `robot/evidence-archive/a0-handover-1386e5c5/run-a0-chain-v1.sh` là `run-r6-chain-v2.sh` với các khác biệt:
- bước 00 nạp trước `.venv-cad` và `.venv-armkin` (hạn 600 s, rồi 30 s);
- id đầu vào `r4-a0-chain`, `r5-a0-chain`, `r6-a0-chain`;
- sau bước 34: `35-a0`, `36-a0-readback`, `37-a0-guard`;
- một dòng chú thích đầu file và nhãn trạng thái cuối `A0_recorded`.

Chuỗi chạy từ 05/12 11:56Z tới 06/12 00:12Z (12 giờ 16 phút). 50 bước đều exit 0 trong một lượt, kết thúc `finished ["0","1"]`. Guard 17c (r2b), 27 (R4), 34 (R6) và 37 (A0) đều 13/13.

**Chạy lại theo TQ-09: không có.** Không bước nào hỏng, không sự kiện `skip` hay `resume`, không dựng `run-a0-chain-v2.sh`, không output `.failed-<n>`.

`17a-full-source-ci`: unit 262/262 file (3164 test), contracts 18/18 (169), integration 226 file qua và 1 bỏ qua (1610 test qua, 9 bỏ qua).

| Bước | Phút | Bước | Phút |
|---|---|---|---|
| 00a–00d nạp venv | 0,1 | campaign + verify `cil-v2` | 38,8 + 1,1 |
| 01-container | 5,7 | `bench-v2` | 0,4 + 0,1 |
| 02-regression | 29,6 | `fault-v1` | 24,6 + 0,4 |
| 03-irsim | 18,5 | `tray-v1` | 9,5 + 0,2 |
| 04-r1 | 27,2 | `perception-gap-v1` | 125,6 + 1,7 |
| 05-r11 | 6,1 | `mj-cell-recovery-v2` | 22,9 + 1,2 |
| 06-r2a | 15,9 | 25-calibration | 1,2 |
| 07-build | 0,1 | 26-r4 | 79,5 |
| 08-web05 | 3,6 | 27-acceptance-guard | 5,7 |
| 09-web-capture | 3,8 | `stop-v1` | 4,1 + 0,2 |
| 10-web-verify | 0,3 | 29-container-r5 | 0,5 |
| 11-physics, 12 | 9,7 + 0,1 | 30-r5 | 16,9 |
| 13-cell, 14 | 13,0 + 0,7 | 31-r5-readback | 6,1 |
| 15-semantic-study | 1,0 | 32-r6 | 16,7 |
| 16-supabase-stop | 0,1 | 33-r6-readback | 6,1 |
| 17a-full-source-ci | 168,4 | 34-r6-guard | 6,1 |
| 17b-r2b | 24,8 | 35-a0 | 22,1 |
| 17c-r2b-guard | 0,9 | 36-a0-readback | 6,4 |
| 18-supabase-start | 0,4 | 37-a0-guard | 6,5 |

## Kiểm trước chuỗi

Chạy ở cùng tuple, ngoài chuỗi:
- `test:unit` với retained inputs: 262/262 file, 3164/3164 test.
- Bước 01 và 08 của driver R6 vào thư mục tạm; bốn file container (`lab-runtime-container`, `lab-runtime-container-r4`, `r5-container`, `r6-container`) và `recovery-cell-recorded` đều xanh.
- Chạy thử recorder A0 vào thư mục tạm với record R6 cũ (`r6-candidate-02`): 13 suite exit 0, lỗi duy nhất `R6_RECORD_TUPLE_MISMATCH`, guard 12/13 vì cùng lỗi đó. Đó không phải record và không được giữ làm bằng chứng.
