# Trạng thái A0 + X0 — tay máy đứng riêng và hợp đồng bàn giao

**Plan:** `robot/docs/2026-12-03-arm-amr-tracks/plans/01-a0-x0-arm-standalone-handoff.md`. Làm trực tiếp trên `main` local theo lệnh người dùng (không worktree, không nhánh). Record phát hành `a0-candidate-01` ghi ngày 05–06/12/2026. Record hiện hành là `a0-candidate-02`, ghi ngày 13/12/2026 trên `main` local. Cả hai chưa ký, `accepted:false`. `a0-candidate-02` chưa push, chưa deploy.

## Record phát hành `a0-candidate-02` (13/12/2026)

Ghi theo bước 2 trong lệnh của chủ dự án.
- Tuple: source `9fba2c53d37a788a4c757a87055119279474d905`, Lab `91528668af0ec60daa75f179bda465c11aa49c35`, pin `9fba2c53` (artifact `2b5ab80d…`, schema `cba488d7…`), nền tảng `darwin-arm64`.
- Bằng chứng: [`evidence/arm-track/a0-candidate-02-9fba2c53-lab-9152866-2026-12-13/`](../evidence/arm-track/a0-candidate-02-9fba2c53-lab-9152866-2026-12-13/README.md).
- Archive thô: `robot/evidence-archive/release-chain-9fba2c53/` (25 GB, ngoài Git).

| Gate | Trạng thái trong record |
|---|---|
| G-ARM1, G-HIF1, G-JOINT1, G-WEB5 | `tested` |
| G-REG8 (record R6 cùng tuple `r6-7525e01f-chain`) | `tested` |
| G-CLOUD5 (CLD10, CLD11) | `not_run`: `PUSH_ORDER_PENDING`, `DEPLOY_ORDER_PENDING` |
| G-ARM-HW, G-HIF-HW | `blocked_external` |

- Case: 19/21 `tested`, 2 `not_run`, 0 `failed`. Reader không báo lỗi nào. Guard `sim-extension` 13/13.
- Chín giá trị canh trùng `a0-candidate-01`.
- Record đầu vào cùng tuple:
  - IR-SIM 30/30, R1 18/19, R1.1 11/11, R2a 21/22, R2b 20/21;
  - `r4-7525e01f-chain` 54/56, `r5-7525e01f-chain` 42/48, `r6-7525e01f-chain` 19/22.
- Record tuyến A1 của cùng chuỗi: G-FEA1 `failed`, đúng như mốc. Xem [status-a1.md](status-a1.md#record-tuyến-a1-trong-chuỗi-phát-hành-13122026).
- Chuỗi chạy từ 13/12 00:27:47Z tới 12:04:45Z. 54 bước đều exit 0 ở lần chạy cuối.
- **Chạy tiếp theo TQ-09: 1 lần.**
  - `04-r1` hỏng vì `WEBOTS_VERSION_MISMATCH` ở 1 trong 20 run campaign R1. Lỗi nằm ngoài tuple.
  - Thăm dò `webots --version` 20/20 sạch.
  - Lần thử lại 1/2 của bước (1/4 của chuỗi) đạt.
  - Output hỏng giữ ở `r1.failed-1/`.
- `17a`: unit 284/284 file (3563 test), contracts 19/19 file (170 test), integration 230 file qua và 1 bỏ qua (1643 test qua, 9 bỏ qua).
- Image arm64 đã kiểm được lưu lại, `sha256:6955dd7b…`. Chi tiết ở README bằng chứng.
- Trước lượt này có hai chuỗi hỏng vì lỗi trong tuple:
  - WEB24, sửa ở Lab `22af0505`;
  - `$id` của ba schema A2, sửa ở source `9fba2c53`.
- Sau đó là một lượt quét 111 suite. Sáu kết quả khác 0: ba lỗi của trình chạy lượt quét, và `MUJOCO_WORKER_LEFT_RUNNING` không tái hiện trong 6 lần chạy lại. Phân loại ở README bằng chứng.
- Chưa có recorder, nên chưa có trong chuỗi: S-SCAN, A2 (teach / Cell), bench, S-LADDER.
- Record `accepted:false`. Không có sidecar, không ai ký.
- **Cloud Run (13/12, bước 3):** revision `mekoniq-lab-runtime-00013-dv9` phục vụ `9fba2c53`.
  - Image CI `sha256:b38cc85a…` (run `49107868906`), digest registry `sha256:fa69dce7…`.
  - CLD07, CLD08, CLD09 không có issue: [supplement](../evidence/cloud-run/mekoniq-r6-9fba2c53-2026-12-13/README.md).
  - Đường lùi: `00012-4p8` (`e610ea0d`).
  - G-CLOUD5 của `a0-candidate-02` vẫn `not_run`: chưa chạy với image x86-64. `scripts/a0-cloud.mjs` nhận candidate theo tham số `--candidate-id` và đã có hàng của `a0-candidate-02`; việc chạy thuộc phát hành kế tiếp (PH-2).

## Record phát hành `a0-candidate-01` (05–06/12/2026)

Mục này giữ nguyên như đã ghi. Record hiện hành là [`a0-candidate-02`](#record-phát-hành-a0-candidate-02-13122026).


Theo lệnh ghi record của người dùng. Tuple: source `1386e5c56b790114a283349c434561799d23eef6`, Lab `a3dc57cb5373d86bbe3d2298275baba6150ebd05`, nền tảng `darwin-arm64`. Bằng chứng: `evidence/arm-track/a0-candidate-01-1386e5c5-lab-a3dc57c-2026-12-06/` (đã gỡ khỏi cây vì `a0-candidate-02` thay thế; còn trong lịch sử Git: `git show beeb4e43:<đường dẫn>`); archive thô `robot/evidence-archive/a0-chain-1386e5c5/` (ngoài Git).

| Gate | Trạng thái trong record |
|---|---|
| G-ARM1 (ARS01–ARS07) | `tested` |
| G-HIF1 (HIF01–HIF04) | `tested` |
| G-JOINT1 (JNT01–JNT04) | `tested` |
| G-WEB5 (WEB17–WEB19) | `tested` |
| G-REG8 (REG08, record R6 cùng tuple `r6-a0-chain`) | `tested` |
| G-CLOUD5 (CLD10, CLD11) | `not_run` trong record; [supplement](../evidence/cloud-run/mekoniq-a0-1386e5c5-2026-12-06/) ngày 06/12: CLD10, CLD11 không lỗi, guard `cloud-run` đạt (chưa ký) |
| G-ARM-HW, G-HIF-HW | `blocked_external` |

- 19/21 case `tested`, 2 `not_run`, 0 `failed`. Reader không báo lỗi nào; guard `sim-extension` 13/13.
- Giá trị canh: mock 4 việc; MuJoCo 4 việc, tick 1319, độ lệch đặt lớn nhất 0,007890283949538963 m; FD01 mock phục vụ 1, tick 1695; run ghép phục vụ 2, 2 lần bàn giao đạt, tick 10844. Trùng các lần đo trước.
- Chuỗi 50 bước exit 0 trong một lượt, 12 giờ 16 phút (05/12 11:56Z tới 06/12 00:12Z). **Chạy lại theo TQ-09: không có.** Thời gian từng bước ở README của thư mục bằng chứng.
- `17a` chạy cả phần mà các đợt trước chưa chạy được sau khi gộp: unit 262/262 file (3164 test), contracts 169, integration 226 file qua và 1 bỏ qua (1610 test qua, 9 bỏ qua), gồm 22 file Supabase.
- Sau chuỗi, trước commit bằng chứng (chỉ đổi tài liệu), `test:unit` chạy lúc máy quá tải (load tới 45, `fseventsd` và `mediaanalysisd` mỗi tiến trình trên 150 % CPU) cho 3158/3164: sáu test hỏng vì thời gian (hết hạn 45–60 s, `HOST_TICK_LATE`, tiến trình con hết giờ). Chạy lại riêng: năm file xanh; `sim-extension-qualification` còn một test hết hạn ở lượt chạy lại đó, rồi cả file 48/48 trong 26 s khi chạy một mình. Không test nào bị sửa.
- Record `accepted:false`. Chấp nhận chỉ là sidecar do người viết; chưa có.

## Kết quả đợt chốt trước record (đo ngày 04/12/2026, source `1386e5c5`)

Chạy sau khi gộp `arm/a1-cell-analysis` (`068828c2`) và `mfg/cad-intake` (`80173801`), không phải record:

| Kiểm | Kết quả |
|---|---|
| `contracts:check`, `typecheck`, `lint`, `build` | exit 0 |
| `test:unit` | 3160/3162. Ba file đỏ: `web-replay-capture` và `cell-campaign-actual-reader` thiếu `MEKONIQ_RETAINED_INPUTS`; `cad-poc` CIN03 `CAD_MEASURE_TIMEOUT` sau 60 s ở lượt đầy đủ, chạy riêng 13/13 (8,5 s). Ngày 05/12, với retained inputs: 262/262 file, 3164/3164 |
| contracts / adapters / unit Lab | 169/169, 50/50, 826/826 |
| Python CI / `arm-controller` / `arm-analysis` / `cad-intake` | 819 qua 1 bỏ qua / 160 qua 1 bỏ qua / 3/3 / 15/15 |
| Integration, security của A0 và A1, CIN05 | `armtask-gateway` 7/7, world-authority 10/10, world-rig 13/13, cell-readiness 6/6, `joint-handoff` 3/3, `mujoco-arm-task` 7/7, stand-in 1/1, `arm-oracle` 32/32, CIN05 2/2 |
| Sau pin: `check:source`, unit Lab, ba e2e A0 | đạt, 826/826, 1/1 + 10/10 + 5/5 |

## Đợt chốt trước record (04/12/2026)

Theo lệnh người dùng sau plan 01:
- **ARS05 đã quyết, cách (a)** ([phát hiện ARS05](#phát-hiện-ars05-má-kẹp-trơn-không-cho-grip_not_formed)). File `mujoco-arm-grip-injection.test.ts` và suite `ars-mujoco-grip` đã xóa; ARS05 chọn `ars-unit` và `ars-mujoco`. `GRIP_NOT_FORMED` chỉ được chứng minh trên mock. `mujoco-arm-task` 7/7 sau khi sửa. Không còn test đỏ có chủ ý.
- **Ba dung sai canh đã chốt** trong `scripts/track-sentinels.json`: `arm.mujoco.endTick` 1, `arm.mujoco.maxPlaceOffsetM` 0.0001, `joint.endTick` 1.
- **Giá trị canh so trên cùng nền tảng** (TQ-04): `sentinels.json` ghi `platform`; record tuyến khác nền tảng bị từ chối (`SENTINEL_PLATFORM_MISMATCH`).
- Các mục dưới đây về lần chạy Task 17 giữ nguyên như đã đo; chỗ nào đợt này thay thì ghi rõ.

## Điểm xuất phát (Task 0, 04/12/2026)

- Source SHA `318a5cbfe52ec44a5229008a302c25bde848cf27`, trùng `origin/main` (kiểm bằng `git ls-remote`), cây sạch.
- Node 24.22.2, pnpm 10.32.1, `.venv-mujoco` có `mujoco` 3.17.0; không chuỗi ghi record nào đang chạy.
- Baseline: `arm-cell-scene` 10, `capabilities-mujoco-arm` 8, `world-handoff-policy` 27 test — 45/45 qua.

## Trạng thái cuối plan 01 (Task 17, 04/12/2026; trước record)

Mục này và các mục đo của Task 17 giữ nguyên như đã ghi lúc đó; trạng thái gate hiện hành là [record `a0-candidate-01`](#record-phát-hành-a0-candidate-01-0506122026).

- Task 1–16, đợt sửa sau review toàn nhánh và Task 17 đã commit trên `main` local, từ `318a5cbf`. Chưa push, chưa deploy, chưa ký. Runbook ghi record: [`docs/operations/a0-qualification.md`](../../operations/a0-qualification.md).
- **Chưa chạy chuỗi ghi record A0 nào, nên không gate nào mang `tested` từ một record.** Mọi kết quả dưới đây là lần chạy test thật trên Mac (arm64, MuJoCo 3.17.0), không phải record. Phần lớn chạy ở source `870276ec` (Task 17, trước commit tài liệu đầu); các lần chạy lại sau bản sửa WEB17 ở source `61a28070` ghi rõ ở [WEB17](#web17-đỏ-rồi-xanh-preset-mujoco-của-nhóm-tay-máy-bị-tắt-dưới-labmujoco). Bảng [nguồn của từng kết quả](#nguồn-của-từng-kết-quả) nói kết quả nào lấy ở SHA nào.
- **G-ARM1:** ở lần chạy Task 17 test ARS05 nguyên văn spec còn đỏ; đợt chốt trước record đã thay theo quyết định của người dùng và ARS05 xanh.
- **G-WEB5:** WEB17 (hành trình trên runtime MuJoCo thật) **đỏ** ở lần chạy Task 17 (`870276ec`, pin `9a5498d4`) vì một lỗi do đợt sửa sau review gây ra; đã sửa ở `61a28070` và **xanh** lại (xem [WEB17](#web17-đỏ-rồi-xanh-preset-mujoco-của-nhóm-tay-máy-bị-tắt-dưới-labmujoco)).
- **G-REG8:** REG08 cần record R6 **cùng tuple** (source commit của A0). Chưa có: record R6 hiện có (`r6-candidate-02`) ở source `75be1edb`.
- **G-CLOUD5:** record giữ CLD10, CLD11 `not_run`. Bằng chứng bổ sung ngày 06/12 ([supplement](../evidence/cloud-run/mekoniq-a0-1386e5c5-2026-12-06/)) ràng buộc đúng bytes `qualification.json` (`df112138…`): CLD10 và CLD11 không lỗi; guard `cloud-run` đạt. Chi tiết ở [Cloud Run G-CLOUD5](#cloud-run-g-cloud5-06122026).

### Cloud Run G-CLOUD5 (06/12/2026)

Lệnh của người dùng, từng bước một: push nhánh `r6/cld-native`, deploy ở 0 % traffic, rồi mở cửa sổ traffic tạm.
- **CI:** run [47619569568](https://github.com/phamvuhoang/mekoniq/actions/runs/47619569568) attempt 1. Image `sha256:77168061…` linux/amd64, label revision `1386e5c5`. Tag registry `a0-1386e5c5`, digest `sha256:7c7fe707c3c8c721502cb26a7973f8f367e391d86cdd33ebea99b5e8b69510fb`.
- **Revision:** `mekoniq-lab-runtime-00011-rng`, deploy với `--no-traffic`. Cửa sổ traffic 100 % từ 08:37:30Z đến 08:46:04Z, sau đó trả về `00010-z2w` (`50d8b63d`). Lab production ghép nối được sau khi trả.
- **Producer:** `record-a0-cloud.mjs execute`, toolCommit `fcb16dbf`, exit 0. CLD10 không lỗi: endTick 1319 (Mac 1319), 4 việc, lệch đặt lớn nhất 0,007891595826517819 m. CLD11 không lỗi. Deployment trước và sau run khớp nhau.
- **Guard:** `LAB_SIMEXT_EVIDENCE_DIR=<a0-candidate-01> LAB_CLOUD_EVIDENCE_DIR=<supplement> pnpm test:acceptance -- cloud-run` đạt 1/1.
- **Ngoài Git:** nhật ký cửa sổ traffic ở `evidence-archive/a0-cloud-1386e5c5/window-drive.log`, log guard ở `guard-cloud-run.log`. Cùng thư mục: bản ghi rollback trước deploy, biên bản deploy, plan và smoke Mac.
- **Chưa làm:** production vẫn chạy `00010-z2w`. Chuyển traffic vĩnh viễn đi cùng push `main`. Record vẫn `accepted:false`, chưa có sidecar ký.

### Kết quả theo gate (lần chạy Task 17, không phải record)

| Gate | Case | Kết quả chạy | Ghi chú |
|---|---|---|---|
| G-ARM1 | ARS01–ARS07 | ARS01–ARS07 xanh (ARS05 theo quyết định (a); ở Task 17 còn đỏ) | `GRIP_NOT_FORMED` chỉ trên mock |
| G-HIF1 | HIF01–HIF04 | xanh | campaign 12/12 đúng kỳ vọng; run 12 hỏng đúng cách |
| G-JOINT1 | JNT01–JNT04 | xanh | run ghép seed 7: phục vụ 2, 2/2 lần bàn giao đạt, 0 vi phạm, 0 gap |
| G-WEB5 | WEB17–WEB19 | xanh (WEB17 đỏ ở `870276ec`, xanh ở `61a28070`) | lỗi preset đã sửa, xem dưới |
| G-REG8 | REG08 | `track-unit` 14/14 xanh; **thiếu record R6 cùng tuple** | không thể `tested` cho tới khi chạy chuỗi |
| G-CLOUD5 | CLD10, CLD11 | không chạy ở Task 17; đạt trong [supplement](../evidence/cloud-run/mekoniq-a0-1386e5c5-2026-12-06/) ngày 06/12 | revision `00011-rng`, cửa sổ traffic tạm |
| G-ARM-HW, G-HIF-HW | — | `blocked_external` | ngoài A0 |

### Kết quả theo suite của bảng A0

| Suite | File | Kết quả | Thời gian |
|---|---|---|---|
| `ars-unit` | 7 file unit `armtask-*` | 118/118 (24+10+21+13+16+16+18) | trong `pnpm test:unit` |
| `ars-gateway` | `armtask-gateway` | 7/7 | 4,3 s |
| `hif-unit` | 6 file unit | 87/87 (18+12+9+30+16+2) | trong `pnpm test:unit` |
| `cell-contracts` | 4 file unit `world-*` + `tests/security/mujoco-world-authority` | 39/39 + 10/10 | security 0,8 s |
| `cell-runtime` | `mujoco-world-rig`, `mujoco-cell-readiness` | 13/13, 6/6 | 173 s, 22 s |
| `joint` | `joint-handoff` | 3/3 | 155 s |
| `ars-mujoco` | `mujoco-arm-task` | 7/7 | 186 s (ARS07 169 s vì tự chạy một run ghép khi không có `LAB_A0_JOINT_REPORT`; ARS04 5,9 s) |
| `hif-standin` | `mujoco-handoff-standin` | 1/1 (12 run) | 28 s |
| `track-unit` | `track-record` | 14/14 | 0,3 s |
| `web-unit` | `scenario-groups`, `arm-task-report`, `samples` (Lab) | 25/25 | 1 s |
| `e2e-arm-journey` | `mujoco-arm-task.spec.ts` (launcher MuJoCo, 42455/42456) | 0/1 (đỏ) ở `870276ec`; **1/1** ở `61a28070` | 17 s; 15 s |
| `e2e-arm-groups` | `arm-groups.spec.ts` | 10/10 | 12 s |
| `e2e-arm-sample` | `arm-sample-offline.spec.ts` | 5/5 | 8 s |

Lab e2e chạy với runtime source hiện tại nhập tạm vào `apps/lab` (không commit; pin trả lại sau khi chạy). `pnpm test:mock-e2e` (twin-recovery 1/1, coffee-journey 1/1) và `twin-layout.spec.ts` 9/9 cũng xanh.

`node scripts/record-sim-extension-a0.mjs --plan`: 14 suite, `missingSelectors: []`, `missingPrerequisites: []`, nên mọi file của `SUITES_A0` có mặt.

### Kiểm theo thứ tự CI (Task 17)

| Lệnh | Kết quả |
|---|---|
| `pnpm contracts:check`, `typecheck`, `lint`, `build` | exit 0 (1 s, 21 s, 14 s, 64 s) |
| `pnpm test:unit` | 248/250 file, 3009/3010 test. Hai file đỏ vì môi trường: `cell-campaign-actual-reader` và `web-replay-capture` cần `MEKONIQ_RETAINED_INPUTS` (`RETAINED_INPUTS_NOT_CONFIGURED`). Cả hai không đổi từ `318a5cbf`. Ở `61a28070`: 248/250 file, 3010/3011 test (thêm một test R29 trong `armtask-backends`), cùng hai file đỏ vì môi trường |
| `pnpm --filter mekoniq-robot-lab test:unit` | 98/98 file, 826/826 (cả ở `61a28070`) |
| `pnpm test:contracts` | 18/18 file, 169/169 |
| `pnpm test:adapters` | 4/4 file, 50/50 |
| `pnpm test:integration` (152 phút) | 199 file xanh, 5 bỏ qua (container, không có image), 23 đỏ: 22 file Supabase dừng ở `OWNED_TEST_SERVICE_REQUIRED` (phải chạy qua `scripts/owned-source-ci.mjs`, việc này dừng stack `mekoniq-w00-w04`; không làm; các file này không đổi từ `318a5cbf`) và đúng một test đỏ dự kiến `mujoco-arm-grip-injection` |
| Python CI (`robotics/agent/tests`, `tests/hardware`, `tests/contracts/test_schema_python.py`) | 593 passed; không `__pycache__`/`.pytest_cache` mới dưới các tool root |
| Clone nông (`--depth 1`, như CI) | `track-record`, `a0-track-readback`, `a0-qualification` 31/31; 18 file unit mới từ `318a5cbf` 253/253 |

Trước Task 17, `tests/unit/track-record.test.ts` đọc `aa66368c^` và hỏng trong checkout một commit của CI; Task 17 thay bằng một id 40 hex có thật nhưng không chứa listing (blob của chính listing ở HEAD), cùng hành vi: listing không đọc được ở commit của record thì bị từ chối, không thay bằng listing của cây làm việc.

### WEB17 đỏ rồi xanh: preset MuJoCo của nhóm Tay máy bị tắt dưới `lab:mujoco`

- Hiện tượng (Task 17, source `870276ec`, pin tạm rồi pin `9a5498d4`): nút "MuJoCo · Cell tay máy" bị tắt với lý do `ENGINEERING_CAPABILITY_REQUIRED`.
- Nguyên nhân: launcher `lab:mujoco` không bật dịch vụ engineering. Health của runtime (`requirementsByBackendSet` trong `scenario-matrix.ts`) trả `supported:false, ENGINEERING_CAPABILITY_REQUIRED` cho mọi set không phải mock có `scenarioIds` khi runtime không có engineering. Cổng thật của gateway (tạo run và readiness) chỉ đòi engineering cho set có `scenarioIds` **và cần bundle** (`bundle!==false`); set `bundle:false` chạy từ project của request. Trước đợt sửa sau review, Lab không đọc dòng này. Từ commit Lab `bcbf83bf` (đợt sửa F2), Lab tắt preset theo lý do của runtime khi kiểm của chính Lab không thấy gì. Ở Task 15 cùng spec này xanh (tick 1319, 4/4 việc).
- Kiểm thật dưới `lab:mujoco` ở pin `9a5498d4` (không engineering): health ghi `ENGINEERING_CAPABILITY_REQUIRED` cho `MJ-ARM-PP01`/`engineering-mujoco-arm-only-v1` và `MJ-BV01`/`engineering-mujoco-arm-v1`, nhưng `POST /runs` cho cả hai trả 201 (`ready`). Health và gateway lệch nhau.
- Rà mọi preset đổi trạng thái qua `bcbf83bf` trên từng launcher (health thật của mỗi launcher, so `backendReasons` có và không có dòng của runtime):

| Launcher | Preset bị tắt mới | Lý do runtime | Gateway có từ chối không |
|---|---|---|---|
| `lab:mock` | không | — | — |
| `lab:irsim`, `lab:webots`, gói offline | `arm-mock` (ARM-PP01, `mock-arm`) | `ARM_CELL_FIXTURE_UNAVAILABLE` | có: `POST /runs` trả 422 `BACKEND_UNAVAILABLE` (worker root không có `arm-cell-v1`); đúng ý đợt sửa F2 |
| `lab:mujoco` (không engineering) | `mujoco-coffee` (MJ-BV01), `arm-mujoco` (MJ-ARM-PP01) | `ENGINEERING_CAPABILITY_REQUIRED` | **không**: cả hai 201. Dòng health sai |
| `lab:mujoco --mobile` (có engineering) | không | — | — |

- Phạm vi sửa: miễn theo `def.armTask` là **sai phạm vi**: `MJ-BV01` (không phải armTask) cũng bị tắt sai, và set `bundle:false` khác (`engineering-webots-arm-v1`, `engineering-mujoco-cell-v1`, `engineering-mujoco-bench-v1`) cũng mang dòng sai. Sửa đúng chỗ mọi bên gọi đi qua, `requirementsByBackendSet`, bằng chính điều kiện của gateway: thêm `bundle!==false`. Set cần bundle (`engineering-rigid-v1`, `engineering-contact-v1`, `engineering-irsim-2d-v1`, `engineering-webots-3d-v1`, `engineering-mujoco-3d-v1`) vẫn `ENGINEERING_CAPABILITY_REQUIRED`. Lab không đổi.
- Sửa ở commit `61a28070` (`fix: exempt bundle-free sets from the engineering gate of health requirements`). Test viết trước, đỏ trước bản sửa: `tests/unit/armtask-backends.test.ts` (mọi cặp kịch bản/set không engineering: set `bundle:false` bằng dòng có engineering, set cần bundle vẫn `ENGINEERING_CAPABILITY_REQUIRED`) và `tests/integration/mujoco-arm-gateway.test.ts` (health không engineering và `POST /runs` khớp nhau: MJ-BV01 201, IR-FD01 422 `ENGINEERING_REF_REQUIRED`). Digest bảng cũ đóng băng vẫn giữ, đọc lại với đúng các dòng `bundle:false` không engineering mà R29 đổi.
- Kết quả mới (source `61a28070`, runtime nhập tạm, rồi pin cuối): WEB17 1/1 (15 s), `arm-groups` 10/10, `arm-sample-offline` 5/5, `test:mock-e2e` mặc định 2/2, `twin-layout` 9/9.

### Nguồn của từng kết quả

| Kết quả | Source SHA |
|---|---|
| `pnpm test:integration` đầy đủ (152 phút), Python CI, clone nông, `test:adapters` | `870276ec` |
| Năm lần đo lặp canh (`arm.mujoco.*`, `joint.endTick`), campaign HIF04, thời gian chạy | `870276ec` |
| WEB17 đỏ, WEB18/WEB19 lần đầu | `870276ec` (runtime nhập tạm) |
| `contracts:check`, `typecheck`, `lint`, `build`, `test:unit`, `test:contracts`, Lab `test:unit`, `--plan`; 26 file integration chạm health/matrix/readiness/gateway (gồm `armtask-gateway`, `mujoco-arm-task`, `mujoco-arm-gateway`, `lab-v2-scenario-matrix`, `engineering-profile-routing`, `engineering-gateway`, `lab-v2-readiness`, `mujoco-arm-readiness`, `mujoco-arm-faults`, `mujoco-bench`, `mujoco-payload-campaign`) và `tests/security/lab-bench` | `61a28070` |
| Lab e2e WEB17, `arm-groups`, `arm-sample-offline`, `test:mock-e2e`, `twin-layout` | `61a28070` (runtime nhập tạm) |
| Pin cuối, mẫu `samples/arm-task`, kiểm sau pin | commit tài liệu này (`robot/evidence-archive/arm-a0-plan01-4b0a843d/reports/task-17-report.md`, ngoài Git) |

Lượt `test:integration` đầy đủ và năm lần đo lặp **không chạy lại** ở `61a28070`. Chúng vẫn áp dụng: bản sửa chỉ đổi giá trị trả về của `requirementsByBackendSet`, chỉ dùng cho `scenarioRequirementsByBackendSet` của health (Lab đọc để bật/tắt preset); không đổi việc tạo, chạy hay chấm run, nên tick, độ dời đặt cốc và kết quả bàn giao không đổi. Các file integration đọc health hoặc matrix đã chạy lại ở `61a28070` (bảng trên); các file Supabase vẫn chỉ chạy được qua `owned-source-ci`, như ở `870276ec`.

## Phát hiện ARS05: má kẹp trơn không cho `GRIP_NOT_FORMED`

Spec §10 ARS05: "kẹp không hình thành (ma sát má kẹp thấp) cho việc gắp `failed` với `GRIP_NOT_FORMED` dù chương trình báo xong, và việc đặt sau nó `skipped`". Ở plan 01, test nguyên văn spec (`mujoco-arm-grip-injection.test.ts`, ma sát má kẹp 0,01, seed 7) **đỏ** và được để nguyên (ruling R17, R24); quyết định ở cuối mục này đã thay nó. Lần chạy Task 17 cho đúng kết quả của Task 11: `pick-1 unknown ARM_COLLISION` ở tick 226, `objectPresent:true`, `openingM` 0,0779, `liftM` 5,7e-5, `maxSlipM` 0,0645, một tiếp xúc không cho phép; run `needs_attention`, place-1, pick-2, place-2 `skipped`.

Bằng chứng từng tick (ma sát 0,01, phản hồi `step` thô của worker, Task 11):
- Tick 200–225: hai má giữ `cup-1` (`heldPropIds:["cup-1"]`, độ mở ≈ 0,0794 m). Tay nâng nhưng cốc nằm ở z ≈ 0,1500–0,1502 m: đầu tiên trên `nozzle-stand`, rồi `restingOn:null` từ khoảng tick 216; cốc trượt theo x từ 0,49003 tới 0,49223 m.
- Tick 226: `heldPropIds:[]`. Một má đã rời trong khi kẹp còn chạm cốc, engine báo tiếp xúc không cho phép `["cup-1"]`, plant chốt `ARM_COLLISION`, chương trình đang chạy thành `unknown` và không bao giờ báo `completed`, nên kết quả việc là `unknown`, không phải `GRIP_NOT_FORMED`.

Quét ma sát má kẹp (cùng runner, plant, scene; probe ngoài cây, không sửa test):

| padFriction | pick-1 | tick kết thúc | objectPresent | openingM | liftM | maxSlipM |
|---|---|---|---|---|---|---|
| 0,001 | unknown ARM_COLLISION | 227 | true | 0,0730 | 1,0e-5 | 0,0642 |
| 0,01 (spec) | unknown ARM_COLLISION | 226 | true | 0,0779 | 5,7e-5 | 0,0645 |
| 0,02 | failed LIFT_NOT_REACHED | 260 | true | 0,0016 | −6e-8 | 0,0643 |
| 0,05 | unknown ARM_COLLISION | 226 | true | 0,0785 | 1,5e-4 | 0,0642 |
| 0,1 | failed LIFT_NOT_REACHED | 260 | true | 0,0016 | −1,4e-7 | 0,0640 |
| 0,2 | completed (run xong tick 1316) | 260 | true | 0,0793 | 0,1514 | 0,0029 |
| 0,3 | completed (run xong tick 1323) | 260 | true | 0,0793 | 0,1515 | 0,0028 |

(ma sát 0 bị từ chối trước khi chạy.) `objectPresent` được quyết lúc kẹp ổn định, khi cả hai má còn chạm cốc; với ma sát thấp hai má vẫn khép trên cốc, nên `objectPresent` luôn true. Ma sát thấp làm mất cốc **khi nâng**: hoặc `LIFT_NOT_REACHED` (chương trình xong, má khép vào khoảng không, độ mở 1,6 mm), hoặc `ARM_COLLISION` được chốt (một má rời khi má kia còn chạm cốc không được giữ). Không phải lỗi nối dây: override tới scene (`armtask-admission` ghim `padFriction === 0.01`), và ở 0,1 đường arm task cho đúng điều test trượt của `MJ-BV01` (`mujoco-arm-faults`) khẳng định.

Ở Task 17, test nguyên văn spec nằm riêng trong suite `ars-mujoco-grip` và đỏ; phần an toàn được ghim bằng hai test `ARS05 safety` (ma sát 0,01 và 0,1).

**Đã quyết (04/12/2026), cách (a):** trên MuJoCo, má kẹp trơn nghĩa là việc gắp không bao giờ `completed` và kết thúc bằng đúng một trong hai cặp (`failed`, `LIFT_NOT_REACHED`) hoặc (`unknown`, `ARM_COLLISION`); việc đặt `skipped` và không được gửi; run `needs_attention`; không gửi lại. Hai test cũ nay là test ARS05 trong `mujoco-arm-task.test.ts` và so cặp (status, reasonCode), không ghim một mã cho từng giá trị ma sát. Test nguyên văn spec và suite `ars-mujoco-grip` đã xóa. `GRIP_NOT_FORMED` **chỉ được chứng minh trên mock** (`ars-unit`); không thêm seam runtime nào.

## Campaign `handoff-standin-v1` (HIF04, lần chạy Task 17)

Seed 7, MuJoCo 3.17.0, độ dời trong hệ trục trạm (m). `interfaceDigest` `40bdb40d24de1447b46f782bf2e273f845590096ef445bcf3b0d0c0cbc61efa2`, `accepted:false`. Tick kết thúc là `endedTick` của việc cuối. Biên gần nhất là điều khoản phía giao gần giới hạn nhất, (giới hạn − đo) / giới hạn.

| Run | Độ dời | Kết quả | Việc | Tick | Độ lệch đặt lớn nhất (m) | Điều khoản | Biên gần nhất |
|---|---|---|---|---|---|---|---|
| run-01 | 0, 0, 0 | pass | 4 xong | 1318 | 0,007890 | 22/22 | relativeSpeed cup-2 0,006743 (32,6 %) |
| run-02 | +0,012718, 0, 0 | pass | 4 xong | 1318 | 0,007891 | 22/22 | cup-1 0,008398 (16,0 %) |
| run-03 | +0,008993, +0,008993, 0 | pass | 4 xong | 1318 | 0,007890 | 22/22 | cup-2 0,009070 (9,3 %) |
| run-04 | 0, +0,012718, 0 | pass | 4 xong | 1318 | 0,007890 | 22/22 | cup-1 0,004360 (56,4 %) |
| run-05 | −0,008993, +0,008993, 0 | pass | 4 xong | 1318 | 0,007891 | 22/22 | cup-2 0,008415 (15,8 %) |
| run-06 | −0,012718, 0, 0 | pass | 4 xong | 1318 | 0,007890 | 22/22 | **cup-1 0,009585 (4,1 %)** |
| run-07 | −0,008993, −0,008993, 0 | pass | 4 xong | 1318 | 0,007891 | 22/22 | cup-1 0,008406 (15,9 %) |
| run-08 | 0, −0,012718, 0 | pass | 4 xong | 1318 | 0,007891 | 22/22 | cup-2 0,008952 (10,5 %) |
| run-09 | +0,008993, −0,008993, 0 | pass | 4 xong | 1318 | 0,007890 | 22/22 | cup-1 0,008505 (14,9 %) |
| run-10 | 0, 0, +0,001 | pass | 4 xong | 1317 | 0,007943 | 22/22 | cup-2 0,004943 (50,6 %) |
| run-11 | 0, 0, −0,001 | pass | 4 xong | 1318 | 0,007837 | 22/22 | cup-1 0,005224 (47,8 %) |
| run-12 | 0, +0,12, 0 (ngoài phong bì) | pass (hỏng đúng cách) | pick-1 xong; place-1 `failed RELEASE_NOT_ON_RECEIVER`; pick-2, place-2 `skipped` | 655 | — | `receiver.center` hỏng (0,12 so với 0,012718), 10 điều khoản `not_run` | — |

**Độ lệch đặt lớn nhất 0,007943 m (run-10), so với `placeToleranceM` 0,042282 m** (18,8 % dung sai). Run danh nghĩa `MJ-ARM-PP01` (ARS04): 4/4 việc, tick 1319, độ lệch đặt lớn nhất 0,007890 m, 22/22 điều khoản, va chạm 0. Kết quả trùng số của Task 12.

## Thời gian chạy (Mac arm64, lần chạy Task 17)

| Suite | Thời gian |
|---|---|
| `ars-mujoco` (`mujoco-arm-task`, 7 test) | 186 s trong lượt `test:integration` đầy đủ; ARS07 tự chạy một run ghép (169 s) vì không có `LAB_A0_JOINT_REPORT`. Trong recorder, ARS07 đọc báo cáo của suite `joint`, nên suite ngắn hơn nhiều (Task 11 đo 18 s) |
| `hif-standin` (12 run) | 28 s |
| `joint` (`joint-handoff`) | 155 s; năm lần đo lặp: 187, 202, 207, 176, 168 s (thời gian test; tính cả khởi động: 170–210 s) |

## Đo độ lặp và dung sai canh đề xuất

Năm lần mỗi thứ, cùng seed 7, lần lượt từng lần, trên Mac arm64, source `870276ec` (Task 17):
- `node scripts/lab-armtask.mjs run --scenario MJ-ARM-PP01 --seed 7 --out <thư mục tạm>` năm lần (4–6 s mỗi lần). `arm.mujoco.endTick` lấy đúng như artifact `arm-task-nominal.json` của test định nghĩa: `view.tick` lúc run `completed` (CLI in ra là `tick`). `arm.mujoco.maxPlaceOffsetM` lấy như artifact: giá trị lớn nhất của `place.offsetFromStationM` trên các việc `cup-place` của `arm-task-report.json`. Đối chiếu: artifact của test `mujoco-arm-task` trong lượt `test:integration` cho đúng 1319 và 0,007890283949538963, cùng `endedTick` của bốn việc (260, 670, 908, 1318).
- `LAB_A0_ARTIFACT_DIR=<thư mục tạm> pnpm test:integration -- tests/integration/joint-handoff.test.ts` năm lần (3/3 mỗi lần). `joint.endTick` là trường `endTick` của `joint-handoff-score.json` mà test ghi, tức `completionTick(report)`: tick ảo của sự kiện cuối trong nhật ký run, nơi robot đã nhả và đứng yên ở chỗ đỗ (không phải biên bước của test).

| Canh | Lần 1 | Lần 2 | Lần 3 | Lần 4 | Lần 5 | Biên độ | Dung sai đề xuất = max(3 × biên độ, sàn) |
|---|---|---|---|---|---|---|---|
| `arm.mujoco.endTick` | 1319 | 1319 | 1319 | 1319 | 1319 | 0 | **1 tick** (sàn) |
| `arm.mujoco.maxPlaceOffsetM` | 0,007890283949538963 | như lần 1 | như lần 1 | như lần 1 | như lần 1 | 0 | **0,0001 m (0,1 mm)** (sàn) |
| `joint.endTick` | 10844 | 10844 | 10844 | 10844 | 10844 | 0 | **1 tick** (sàn) |

Mười run trùng nhau tới từng bit ở các trường trên; các bước bàn giao của run ghép cũng trùng (cup-1: place 1873, receipt 1903, depart_allowed 2073; cup-2: place 6537, receipt 6567, depart_allowed 6737), phục vụ 2, 2/2 lần bàn giao đạt, 0 vi phạm, 0 gap.

**Người dùng đã chốt đúng ba giá trị đề xuất** (04/12/2026) và chúng đã điền vào `scripts/track-sentinels.json`: 1, 0.0001, 1. (Task 17 không điền.) Năm lần lặp cùng seed **chỉ trên Mac** nên biên độ 0 không nói gì về độ lệch giữa Mac và x86-64 (CLD10 chưa chạy; lần R5 CLD06 cho thấy Mac và x86-64 khác nhau tới vài phần trăm ở một metric động học). Vì vậy giá trị canh chỉ so trên cùng nền tảng (TQ-04): `sentinels.json` ghi `platform` và record tuyến khác nền tảng bị từ chối.

## Năm điểm "dừng và báo" của plan

Không điểm nào xảy ra.

| Điểm dừng | Điều kiện | Kết quả | Biên gần nhất |
|---|---|---|---|
| Task 5 | `topHeightToleranceM` < 0,5 mm hoặc không dương | không | khe hở 2,000 mm → `topHeightToleranceM` 1,000 mm |
| Task 6 | fixture ghép làm `GIVER_SWEEP_HITS_BODY` | không | khe hở quét nhỏ nhất 0,0176 m (lòng bàn tay với trụ đỡ trái ở `placeApproach`); hộp `receiver.body` ở dung sai đã commit chỉ còn khoảng 1–2 mm |
| Task 8 | JNT02 có vi phạm | không | 22/22 điều khoản; yaw bên nhận của cup-2 ở 73 % dung sai lúc `receiver_ready` và 69 % lúc `receiver.stay` |
| Task 11 | cốc không nằm yên trên tấm 0,2 m trong `releaseTimeoutTicks` | không | ARS04 4/4 việc, 22/22 điều khoản |
| Task 12 | run 10 hoặc 11 của campaign hỏng | không | biên mỏng nhất run-06 `giver.relativeSpeed` 0,009585 so với 0,01 (4,1 %) |

## Mười hai lựa chọn của plan (P1–P12)

| # | Lựa chọn | Trạng thái |
|---|---|---|
| P1 | `arm-cell-v1` không sao model/vật lý/mesh tay máy; manifest ghi sha256 của `xarm6-g2-v1/component.json`, `physics.json`; reader kiểm hash và trùng với fixture ghép | làm như plan |
| P2 | Script sinh `scripts/generate-arm-cell-fixture.mts` (spec ghi `.mjs`) | làm như plan |
| P3 | Độ dời bên nhận là trường tùy chọn `armTask.receiverOffsetM` của `CreateRunRequest` | làm như plan |
| P4 | Báo cáo việc là tài liệu riêng `ArmTaskReportV1` ở key `armTask` cạnh `RunReport` | làm như plan; artifact `arm-task-nominal.json` là vỏ `{report, completedJobs, endTick, maxPlaceOffsetM}` (R7) |
| P5 | Cấu hình kẹp/nhả dựng riêng; ARS07 so từng trường với khối của run `MJ-CELL-BV01` thật | làm như plan; ARS07 xanh |
| P6 | Mã admit thứ sáu `ARM_TASK_PROJECT_NOT_ARM_ONLY` | làm như plan |
| P7 | Hộp `receiver.body` nới theo từng hộp; thêm hộp `lower-body` | làm như plan |
| P8 | Nhóm "Ghép" xét backend kịch bản cần trên set | làm như plan |
| P9 | `payload.radiusM`, `payload.heightM` là số | làm như plan |
| P10 | Điều khoản xét theo thứ tự cố định; điều khoản hỏng đầu tiên chặn các điều khoản sau (`not_run`, `blocked_by`) | làm như plan (run-12: `receiver.center` hỏng, 10 điều khoản `blocked_by`) |
| P11 | Mẫu tĩnh `samples/arm-task` chỉ gồm báo cáo việc, chưa có phát lại 3D | làm như plan |
| P12 | Vật thứ hai chỉ sinh khi mặt đỡ trống, kẹp rỗng, không việc nào đang chạy | làm như plan |

## Chỗ lệch spec/plan và lệch có chủ ý

- **R13 (lỗi plan):** test HIF02 yaw 0,05 của brief không thể chỉ cho `RECEIVER_CENTER_TOLERANCE_EXCEEDED` theo chính quy tắc chín tư thế của nó (link thật ra ngoài hộp đã nới cho 0,02 rad). Test kỳ vọng cả hai mã `RECEIVER_CENTER_TOLERANCE_EXCEEDED` và `RECEIVER_BODY_OUTSIDE`; thêm một ca `xyToleranceM` 0,011 cho riêng mã tâm. Không nới gì.
- **R14:** `place` coi vật là đang giữ ở tick lệnh hoặc tick ngay trước, vì tick ghi lại mang lệnh đã tạo ra nó (cốc rời `heldPropIds` ở 1873/6537 của run ghép).
- **`centerToleranceM`** được đánh dấu là suy ra, nhưng đầu vào của nó (dung sai dock, cánh tay đòn 0,1359 m) không phải trường của giao diện (theo định nghĩa spec §7.2); chỉ việc sinh lại mới bắt được sai lệch.
- **Lệnh `sample` của `lab-armtask.mjs`:** brief Task 16 nói lệnh có từ Task 12, brief Task 12 lại giao cho Task 16 (lỗi plan, R22); làm ở Task 16.
- **Spec §6.5** ghi "Trang Kịch bản" và "Trang Kết quả", là tên trang của điều hướng v1; công việc theo cách plan ánh xạ: nhóm kịch bản ở bộ chọn của bản sao số, báo cáo việc ở tab Report.
- **ARS05 khác spec §10:** theo quyết định của người dùng, trên MuJoCo case khẳng định hai cặp (status, reasonCode) ở trên thay cho `GRIP_NOT_FORMED`; mã đó chỉ chứng minh trên mock. Spec trong `robot/docs/` chưa được sửa.
- Các lệch tên và chữ ký khác: `robot/evidence-archive/arm-a0-plan01-4b0a843d/deviations.md` (ngoài Git).

## Còn lại cho người dùng

0. **`a0-candidate-02` (13/12):**
   - Soát và ký nếu chấp nhận. Sidecar chưa có.
   - Bước 3 (Cloud Run) xong ngày 13/12: `00013-dv9` phục vụ `9fba2c53`. Bước 4 (push `main`) theo lệnh cùng ngày.
   - Supplement G-CLOUD5 cho `a0-candidate-02`: `scripts/a0-cloud.mjs` đã nhận candidate theo tham số (E3, hai commit `fix:`), nên không cần đổi lại hằng. Còn lại là một hàng `A0_CANDIDATES` cho candidate của phát hành kế tiếp, chốt trước khi đo, và tuple mới của phát hành đó. Việc đó do chủ dự án quyết.
   - Commit bằng chứng này đổi source commit theo đường dẫn. Pin và record vẫn ở `9fba2c53`.

Các mục dưới đây là của `a0-candidate-01`, giữ như đã ghi.

1. **Soát record và ký** nếu chấp nhận (sidecar `acceptance.json` do người viết; chưa có).
2. **Phát hành:** deploy Cloud Run theo lệnh của người dùng **trước**, rồi mới push `main` (push deploy Lab với pin `1386e5c5` và schema hash mới trong khi Cloud Run vẫn phục vụ runtime cũ, `50d8b63d` theo lần kiểm ở Task 15). CLD10, CLD11 (G-CLOUD5) chỉ chạy được sau lệnh push nhánh và lệnh deploy. Tooling của G-CLOUD5 (producer `record-a0-cloud.mjs`, reader `a0-cloud.mjs`, guard `cloud-run` nhánh A0, quy tắc CLD10 chốt 06/12) và trình tự traffic, điều kiện trước push `main`, rollback cặp Lab–runtime: [`a0-qualification.md`](../../operations/a0-qualification.md#phần-cloud-g-cloud5). Smoke producer trên loopback với runtime đã ghim ngày 06/12: CLD10 không lỗi, tick 1319. Commit bằng chứng này làm source commit theo đường dẫn đổi; pin và record vẫn ở `1386e5c5`.
3. Sót đã biết: câu `note` mà `record-sim-extension-a0.mjs --plan` in ra vẫn nhắc suite `ars-mujoco-grip` đã xóa. Nó không đi vào record; chưa sửa vì đó là thay đổi code.

## Ghi chú cho plan 02/03

- `validateArmTaskReport()` trả `{ok,...}`, không phải mảng (đoạn mẫu TCH của plan 03 so với `[]`).
- Mảng điều khoản bàn giao có đúng 11 phần tử (`HANDOFF_CLAUSES`).
- Bộ chấm lấy `robots[0]`/`arms[0]`, không khớp theo `armId`; id mặt đỡ `'tray'` viết cứng.
- Artifact `arm-task-nominal.json` là vỏ `{report, ...}` (R7), không phải `ArmTaskReportV1` trần.
- CI không có `.venv-mujoco`, nên các suite MuJoCo tự bỏ qua ở CI.
