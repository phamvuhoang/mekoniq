# Qualification A0 (tay máy đứng riêng + hợp đồng bàn giao X0): bảng case, cách ghi

A0 cho tay máy một project, kịch bản (`ARM-PP01` trên mock, `MJ-ARM-PP01` trên MuJoCo), set, runner, báo cáo việc và record riêng; chỗ ghép với AMR là tài liệu `HandoffInterfaceV1` mà mỗi phía tự chứng minh mình tuân thủ, và demo ghép `MJ-CELL-BV01` được chấm sau khi chạy bằng gate chung G-JOINT1. Bảng case và gate ở [`scripts/sim-extension-a0.mjs`](../../scripts/sim-extension-a0.mjs): 21 case trong sáu gate; hai gate ngoài `G-ARM-HW` (tay máy thật chạy chương trình này) và `G-HIF-HW` (một lần bàn giao thật đo so với giao diện) luôn `blocked_external`. Mọi record `accepted:false`. Chấp nhận chỉ là sidecar `acceptance.json` do người viết. Trạng thái và số liệu: [`status-a0.md`](../implementation/arm-track/status-a0.md).

| Gate | Case | Suite (bảng `SUITES_A0`) |
|---|---|---|
| G-ARM1 | ARS01–ARS07: scenario `armTask`, admit, mock, MuJoCo, ba hỏng hóc, cô lập, cấu hình kẹp/nhả trùng đường ghép | `ars-unit`, `ars-gateway`, `ars-mujoco` |
| G-HIF1 | HIF01–HIF04: giao diện, tuân thủ tĩnh bên nhận và bên giao, campaign `handoff-standin-v1` | `hif-unit`, `hif-standin` |
| G-JOINT1 | JNT01 suite `cell-contracts` + `cell-runtime` của bảng R2b; JNT02 run `MJ-CELL-BV01` được chấm; JNT03 digest bốn fixture; JNT04 phép thử âm của bộ chấm | `cell-contracts`, `cell-runtime`, `joint`, `hif-unit` |
| G-WEB5 | WEB17 hành trình trên runtime MuJoCo thật; WEB18 nhóm kịch bản (ba ngôn ngữ, ba bề rộng, axe); WEB19 mẫu tĩnh offline | `e2e-arm-journey` (launcher MuJoCo, cổng 42455/42456), `web-unit`, `e2e-arm-groups`, `e2e-arm-sample` |
| G-REG8 | REG08 record R6 **cùng tuple** đọc lại sạch; test cơ chế record tuyến xanh | `inputs/r6`, `track-unit` |
| G-CLOUD5 | CLD10 image x86-64 chạy `MJ-ARM-PP01` cho cùng kết quả với Mac; CLD11 Cloud Run phục vụ kịch bản | `not_run` trong bảng cho tới khi có lệnh push nhánh và lệnh deploy |

ARS05 chọn `ars-unit` và `ars-mujoco`. `GRIP_NOT_FORMED` **chỉ được chứng minh trên mock** (`tests/unit/armtask-runner-mock.test.ts`, trong `ars-unit`). Trên MuJoCo, má kẹp trơn nghĩa là việc gắp không bao giờ `completed` và kết thúc bằng đúng một trong hai cặp (`failed`, `LIFT_NOT_REACHED`) hoặc (`unknown`, `ARM_COLLISION`), tùy ma sát; việc đặt `skipped` và không được gửi, run `needs_attention`, không gửi lại (quyết định của người dùng về phát hiện ARS05, xem `status-a0.md`).

## Ghi record

Tiền điều kiện (recorder kiểm tất cả trước khi chạy suite nào):
- cây source và Lab sạch; Lab pin = source commit theo đường dẫn (`chore: pin source runtime …`) và cùng `portableToolsDigest` (`LAB_PIN_MISMATCH`);
- `.venv-mujoco` có (`A0_PREREQUISITE_MISSING:.venv-mujoco/bin/python`); không `__pycache__`/`.pytest_cache` dưới các tool root (`BYTECODE_UNDER_TOOL_ROOTS`);
- `--out` chưa tồn tại và nằm ngoài cả hai cây; `--r6-record` là record phát hành R6 của **đúng tuple này**, không phải record tuyến (`RECORD_KIND_TRACK`);
- cổng 4175 và 42455/42456 trống, màn hình mở khóa **suốt chuỗi** (recorder R1 từ chối `SCREEN_LOCKED`; `caffeinate -dims` chỉ giữ máy thức, không mở khóa), `caffeinate -dims`; Docker cho các bước cũ của chuỗi cần nó.

```sh
export PATH="$HOME/.nvm/versions/node/v24.22.2/bin:$PATH"
node scripts/record-sim-extension-a0.mjs --plan                                   # bảng suite/case/gate, missingSelectors, missingPrerequisites; không ghi gì
node scripts/record-sim-extension-a0.mjs --out $OUT/a0 --candidate-id a0-candidate-01 --r6-record $OUT/r6-…   # bước cuối của chuỗi, sau R6 cùng tuple
node scripts/a0-readback.mjs $OUT/a0                                              # đọc lại toàn thư mục
LAB_SIMEXT_EVIDENCE_DIR=$OUT/a0 pnpm test:acceptance -- sim-extension             # guard
```

Recorder chạy suite theo thứ tự bảng (`joint` trước `ars-mujoco`, vì ARS07 đọc `suites/joint/artifacts/joint-run-report.json` qua `LAB_A0_JOINT_REPORT`), mỗi suite với `LAB_A0_ARTIFACT_DIR = suites/<suite>/artifacts`. Reader dựng lại từ artifact: báo cáo việc danh nghĩa (`arm-task-nominal.json`, schema, mọi điều khoản `pass`, va chạm 0), campaign stand-in (`handoff-standin-v1.json`, chấm lại từng case với giao diện và campaign ở source commit của record), điểm run ghép (`joint-handoff-score.json`: `gaps` rỗng, `handoffsPassed` 2, không vi phạm) và `sentinels.json`. Artifact thiếu thì case `not_run`; seal hỏng, tuple khác hay `accepted:true` thì case `failed`. A0 là record phát hành đầu tiên mang `sentinels.json` (giá trị canh của [`scripts/track-sentinels.json`](../../scripts/track-sentinels.json), đọc theo listing ở chính source commit của record).

## Thứ tự chuỗi

`Lab regression → IR-SIM → r1 → r1.1 → r2a → r2b → r3 → r4 → r5 → r6 → a0` ở **một tuple**, mỗi bước exit 0, không commit nào vào `source/` ở giữa. Driver đã chạy trọn chuỗi là `robot/evidence-archive/a0-handover-1386e5c5/run-a0-chain-v1.sh` (ngoài Git): bản `run-r6-chain-v2.sh` (xem [r6-qualification.md](r6-qualification.md); không có bước r3 riêng, r4 đọc thẳng r2b) thêm bước 00 nạp trước `.venv-cad` và `.venv-armkin` (lần đầu một venv mới cài có thư viện native lớn có thể mất vài phút trên macOS; `cad-poc` CIN03 chỉ cho 60 s), đổi id đầu vào thành `r4-a0-chain`/`r5-a0-chain`/`r6-a0-chain`, và sau bước 34 thêm `35-a0` (recorder A0 với `--r6-record` là thư mục R6 vừa ghi), `36-a0-readback`, `37-a0-guard`. Mọi điều kiện khác của chuỗi R6 giữ nguyên (`MEKONIQ_RETAINED_INPUTS`/`_SHA256`, `MEKONIQ_COMMISSIONING_PYTHON`, bước `owned-source-ci` dừng stack Supabase `mekoniq-w00-w04` rồi bật lại, umask 022 ở các bước dựng, archive thô ngoài Git).

Đo trên Mac arm64 ở chuỗi 05–06/12/2026: 12 giờ 16 phút (dài nhất: `17a` 168 phút, `perception-gap-v1` 126 phút, R4 80 phút); thư mục ra 19 GB, đĩa trống giảm từ 56 GiB còn khoảng 34 GiB. Cần ít nhất 50 GiB trống trước khi chạy. Ghi cần lệnh của người dùng.

### Chạy tiếp khi một bước hỏng (TQ-09, người dùng chốt 06/12/2026)

Khi một bước hỏng, giữ nguyên thư mục ra và đọc log của bước đó, rồi:

1. **Được chạy tiếp** từ bước hỏng khi tuple không đổi (cùng source commit, cùng Lab commit, cây sạch, pin khớp) và nguyên nhân nằm ngoài tuple: phép so thời gian trượt lúc máy bận, tiến trình bị thu hồi, Docker hay cổng không sẵn sàng, đĩa đầy, máy khởi động lại.
2. **Không được chạy tiếp**, phải chạy lại cả chuỗi từ đầu vào thư mục mới, khi: phải commit bất cứ gì vào `source/` (kể cả chỉ sửa test); image của bước 01 không còn đúng digest đã ghi; output của một bước đã qua bị sửa, xóa hay tạo lại.
3. **Giới hạn:** mỗi bước tối đa hai lần chạy lại, cả chuỗi tối đa bốn. Một bước hỏng hai lần cùng một kiểu mà không tìm ra nguyên nhân bên ngoài thì dừng và báo. Không làm một bước qua bằng cách sửa kỳ vọng, nới ngưỡng hay bỏ bước.

Cách làm:
- Không sửa file driver đang chạy (bash đọc script trong lúc chạy). Chép nó thành bản mới cạnh đó (ví dụ `run-a0-chain-v2.sh`, ngoài Git) và thêm chế độ chạy tiếp vào bản mới; chỉ dựng khi cần lần đầu.
- Bản mới nhận cùng OUT và cùng hai sha, cộng tên bước chạy tiếp và một dòng lý do. Nó từ chối khi: dòng `tuple` trong `status.ndjson` khác tham số; bước được nêu không phải bước đầu tiên chưa có `end 0`; nó không xác định được mọi đường dẫn output của bước hỏng.
- Nó bỏ qua các bước trước (ghi sự kiện `skip`), đổi tên output và log của lần hỏng thành `.failed-<n>`, ghi một sự kiện `resume` kèm lý do, rồi chạy bước đó và mọi bước sau theo đúng thứ tự. `status.ndjson` chỉ ghi thêm.
- Bước nạp trước venv luôn chạy lại. Nếu chạy tiếp ở 17a–17c thì stack Supabase được dừng lại như bước 16 và bật lại ở cuối.
- Trước lần chạy tiếp thật: chạy lại các kiểm tra trước chuỗi (không tiến trình ghi record nào, cây sạch, pin khớp, không bytecode dưới tool root, đĩa, Docker, cổng), kiểm image bước 01 còn đúng digest, và chạy chế độ chỉ in kế hoạch (bước nào bỏ qua, bước nào chạy, đường dẫn nào đổi tên). Đối chiếu kế hoạch với `status.ndjson` rồi mới chạy.

Báo cáo và bằng chứng: báo cáo liệt kê từng bước đã chạy lại (tên bước, số lần, nguyên nhân, thời điểm, kế hoạch đã in); index bằng chứng trong Git và tài liệu trạng thái ghi cùng danh sách đó; output `.failed-<n>` ở lại trong archive thô. Mọi luật khác giữ nguyên: `accepted:false`, không push, không deploy, không ký khi chưa có lệnh.

## Record tuyến (sau A0)

```sh
node scripts/track-record.mjs record --track arm|serve --stage a0|a1 --release-record $OUT/a0 --out <dir> --suites <id,…>
node scripts/track-record.mjs verify <dir>
```

`--stage` nhận `a0` hoặc `a1` (stage khác: `UNKNOWN_STAGE`).

Stage `a1`:
- `--suites` phải là đủ chín suite của bảng A1 (`scripts/sim-extension-a1.mjs`); thiếu suite nào thì báo `A1_SUITES_INCOMPLETE`.
- Sau các suite, recorder chạy theo thứ tự, ghi vào `a1/`:
  - oracle động học (`lab-arm.mjs oracle`);
  - một run MuJoCo thật `MJ-ARM-PP01` seed 7 (`lab-armtask.mjs run`), nên cần slot MuJoCo;
  - báo cáo khả thi của `coffee-bar-cell-v1` so với run đó (`lab-arm.mjs feasibility --simulated-report`).
- Reader kiểm lại oracle với cây hiện tại, sinh lại báo cáo, kiểm run theo manifest của nó và kiểm báo cáo đã so là của run đó.
- Reader tính lại KIN01, KIN02, FEA03, FEA04 và các gate A1 từ bằng chứng. Record khai khác bằng chứng thì bị từ chối (`A1_EVIDENCE_MISMATCH`, `ARTIFACT_DISPOSITION_MISMATCH`, `A1_GATE_MISMATCH`).
- Một gate mà bằng chứng làm hỏng (ví dụ G-FEA1 khi FEA03 không đạt) được record ghi là `failed`; đó không phải lỗi đọc lại.

Recorder tuyến từ chối khi còn dung sai canh nào chưa điền trong listing đã commit (`SENTINEL_TOLERANCE_UNSET:…`), khi listing đang dùng khác listing đã commit (`SENTINEL_LISTING_NOT_COMMITTED`) và khi record vào là record tuyến. Dung sai đã được người dùng chốt: `arm.mujoco.endTick` 1 tick, `arm.mujoco.maxPlaceOffsetM` 0,0001 m, `joint.endTick` 1 tick. Giá trị canh chỉ so trên **cùng nền tảng** (TQ-04): `sentinels.json` của record phát hành và record tuyến ghi `platform` (`process.platform-process.arch`, ví dụ `darwin-arm64`); recorder tuyến từ chối trước khi chạy suite nào khi nền tảng khác baseline hoặc baseline không ghi (`SENTINEL_PLATFORM_MISMATCH`), reader kiểm lại (record phát hành thiếu `platform`: `SENTINEL_PLATFORM_MISSING`; reader không so với máy đang đọc). Record tuyến không bao giờ được ký.

## Phần cloud (G-CLOUD5)

CLD10 cần một host x86-64 thật chạy `MJ-ARM-PP01` (seed 7) ở đúng source commit và so với kết quả Mac trong dung sai; CLD11 cần Cloud Run phục vụ kịch bản. Cả hai chỉ làm khi người dùng ra lệnh push nhánh và lệnh deploy, theo quy trình phát hành ở [r5-qualification.md](r5-qualification.md#cld06-quy-trình-phát-hành-hiện-hành) và [lab-runtime-cloud-run.md](lab-runtime-cloud-run.md). Push `main` deploy Lab với pin và schema hash mới trong khi Cloud Run vẫn phục vụ runtime cũ; deploy Cloud Run trước, rồi mới push.
