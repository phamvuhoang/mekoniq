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
node scripts/record-sim-extension-a0.mjs --out $OUT/a0 --candidate-id <candidate-id> --r6-record $OUT/r6-…   # bước cuối của chuỗi, sau R6 cùng tuple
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

`--stage` nhận `a0`, `a1` hoặc `a2` (stage khác: `UNKNOWN_STAGE`).

Stage `a1`:
- `--suites` phải là đủ chín suite của bảng A1 (`scripts/sim-extension-a1.mjs`); thiếu suite nào thì báo `A1_SUITES_INCOMPLETE`.
- Sau các suite, recorder chạy theo thứ tự, ghi vào `a1/`:
  - oracle động học (`lab-arm.mjs oracle`);
  - một run MuJoCo thật `MJ-ARM-PP01` seed 7 (`lab-armtask.mjs run`), nên cần slot MuJoCo;
  - báo cáo khả thi của `coffee-bar-cell-v1` so với run đó (`lab-arm.mjs feasibility --simulated-report`).
- Reader kiểm lại oracle với cây hiện tại, sinh lại báo cáo, kiểm run theo manifest của nó và kiểm báo cáo đã so là của run đó.
- Reader tính lại KIN01, KIN02, FEA03, FEA04 và các gate A1 từ bằng chứng. Record khai khác bằng chứng thì bị từ chối (`A1_EVIDENCE_MISMATCH`, `ARTIFACT_DISPOSITION_MISMATCH`, `A1_GATE_MISMATCH`).
- Một gate mà bằng chứng làm hỏng (ví dụ G-FEA1 khi FEA03 không đạt) được record ghi là `failed`; đó không phải lỗi đọc lại.

Stage `a2` và G-CLOUD7 (CLD14):
- Không truyền cờ nào thì CLD14 và G-CLOUD7 là `not_run` (giữ nguyên lý do `deploy_order_pending…`). Record như trước.
- `--cld14 DIR` là thư mục artifact `a2-cld14-native-<sha>-<run>-<attempt>` của workflow `a2-cld14-native.yml`, đã tải về. `--cld14-image DIR` (không bắt buộc) là thư mục artifact image; chỉ `handoff.json` được giữ trong record, `image.tar` ở lại archive thô. Cả hai chỉ dùng với `--stage a2`; image không đi riêng (`CLD14_IMAGE_WITHOUT_EVIDENCE`).
- Recorder kiểm bằng chứng trước khi chạy suite nào, sao nguyên văn vào `inputs/cld14/` và ghi khối `cld14` vào `qualification.json`. Bằng chứng sai bị từ chối với mã `CLD14_EVIDENCE_REFUSED:<mã,…>`.
- Reader (`track-record.mjs verify`) đọc lại bằng chứng đã sao cho **đúng source commit của record** và so với khối đã ghi (`A2_CLD14_BLOCK_MISMATCH`, `A2_CLD14_UNDECLARED`, `A2_CLD14_EVIDENCE_MISSING`). Bằng chứng của source khác bị từ chối (`CLD14_SOURCE_MISMATCH`), kể cả khi tự nó hợp lệ.
- Reader kiểm: `SHA256SUMS` của artifact; run đã push lên `refs/heads/arm/a2-cld14-native`, URL run và attempt khớp nhau, `dry_run=0`, `commits_after_source=0`, runner X64, daemon `linux/amd64`, image `linux` `amd64` có nhãn revision = source; `handoff.json` khi có; `records.sha256` bằng đúng ba record committed ở source; `tolerance.json` bằng đúng bản đã khóa (sha256 `0f55f97a…`); replay ở chế độ `tolerance`, dq so theo trung bình tick; record C đúng seed 11, manifest `fa3247ec…`, 705 tick; **mọi số đo được tính lại từ `deviation.ndjson`**, `summary.json` chỉ để đối chiếu.
- Trạng thái CLD14: `tested` khi replay C thoát 0, `match:true`, không phân kỳ, không khác biệt rời rạc và mọi đại lượng nằm trong ngưỡng theo P1; `failed` khi C phân kỳ (thoát 1), vượt ngưỡng hoặc có khác biệt rời rạc; `not_run` khi replay bị từ chối (thoát 2) hoặc môi trường không hợp lệ (`dry_run`, runner không X64, bước build/qualification thoát khác 0). Bằng chứng hỏng hoặc sai danh tính không rơi vào `not_run`: bị từ chối với mã `CLD14_*`.
- Reader kiểm kiểu từng tệp JSON trước khi đọc trường nào (`image.json`, `guest-identity.log`, `handoff.json` khi có, `replay-result.json`, `summary.json`, manifest ở Git). Tệp có mà hỏng, sai kiểu (`null`, mảng, chuỗi, số, thiếu trường, thừa khóa, kiểu lồng nhau sai) bị từ chối với mã (`CLD14_EVIDENCE_SHAPE:<tệp>`, `CLD14_EVIDENCE_UNREADABLE:<tệp>`, `CLD14_IMAGE_HANDOFF:shape`), không bao giờ là TypeError và không bao giờ rơi về `tested`. Tệp không bắt buộc mà vắng (handoff không truyền) vẫn là "không dùng".
- Miền số đo theo đúng thứ công cụ `a2-cld14-deviation.mjs` ghi: mọi sai khác là `|a-b|` hữu hạn, không âm (không `-0`); `propM` là `null` đúng khi hai bên lệch tập vật (`propsEqual:false`), còn lại là số; `dqBasis` thuộc `engine|derived` và khác nhau giữa hai bên là khác biệt rời rạc (kết quả `failed`, không phải dòng hỏng). Dòng sai miền bị từ chối `CLD14_TRACE_ROW:<record>`; không có kẹp, không có `Math.abs`, không có "thiếu thì 0", không có giá trị gác `-1`. Đỉnh `prop` là `null` khi không có số nào.
- Danh tính: kho GitHub khóa ở `phamvuhoang/mekoniq`; run id và attempt là số nguyên dương không có số 0 đầu; khóa lặp với giá trị khác nhau trong `host.txt`/`run.txt` (`CLD14_EVIDENCE_AMBIGUOUS`), tên lặp trong `SHA256SUMS` (`CLD14_EVIDENCE_CHECKSUM_DUPLICATE`) hay `records.sha256` bị từ chối, không chọn dòng có lợi. `summary.json` được đối chiếu với manifest ở Git: runId, scenario, platform, seed, ticks, manifestSha256, engineVersion (cũng so với bản MuJoCo của `guest-identity.log`).
- Replay: `replay-result.json` luôn có đủ mười khóa (kể cả `firstDivergence`: `null` hoặc một Difference đầy đủ) và không có khóa `accepted`. `match` phải là boolean, bằng `firstDivergence===null` và bằng `thoát 0`; phân kỳ phải thoát 1 với `ticks` bằng tick phân kỳ. Mâu thuẫn bị từ chối `CLD14_REPLAY_CONTRADICTION:<record>`. Khóa `accepted` khác `false` ở bất kỳ độ sâu nào của tài liệu CLD14 bị từ chối (`CLD14_EVIDENCE_ACCEPTED:<tệp>`); định dạng cũ chưa có khóa này vẫn đọc bình thường. Đỉnh dq tức thời của replay chỉ đối chiếu với trace khi replay chạy hết bản ghi.
- **JSON chặt (không khóa trùng):** `JSON.parse` giữ khóa cuối khi một object có hai khóa cùng tên, nên `{"accepted":true,"accepted":false}` đọc ra `accepted:false`. Mọi JSON mà reader đọc (`image.json`, `guest-identity.log`, `handoff.json`, `replay-result.json`, `summary.json`, `tolerance.json`, manifest ở Git và từng dòng của `deviation.ndjson`) đi qua `scripts/strict-json.mjs`: parser đệ quy trên ký tự, từ chối khóa trùng ở mọi độ sâu, dù giá trị giống hay khác nhau, và so khóa **sau khi giải mã escape** (`accepted` và `\u0061ccepted` là một khóa). Cùng tên khóa ở hai object khác nhau, dấu ngoặc/phẩy/hai chấm/nháy escape trong chuỗi không bị bắt nhầm. Mã: `CLD14_EVIDENCE_DUPLICATE_KEY:<tệp>` (với handoff: `CLD14_IMAGE_HANDOFF:duplicate`), cú pháp sai hoặc lồng quá 64 tầng là `CLD14_EVIDENCE_UNREADABLE:<tệp>`; manifest không chặt coi như không phải manifest (`CLD14_LOCK_MISMATCH:manifest:<n>`). Giới hạn kích thước đọc không đổi (`boundedEvidenceRead`, 256 MiB mỗi tệp).
- **`host.txt` và `run.txt` (khóa=giá trị):** producer (`a2-cld14-native.sh`, `a2-cld14-native.yml`) viết mỗi khóa đúng một lần; artifact thật của run 50185726951 không có khóa lặp. Khóa lặp, **dù cùng giá trị**, bị từ chối `CLD14_EVIDENCE_AMBIGUOUS:<tệp>`.
- **Kiểu trước regex:** mọi trường digest, SHA, id, run, attempt phải là chuỗi (hoặc số nguyên) trước khi qua regex; `RegExp.test` tự ép kiểu nên mảng một phần tử chứa digest từng lọt qua. Áp dụng cho `stateDigest`, `recordedStateDigest`, digest manifest, `source`, image ID, các digest của handoff.
- **Khối `cld14` được kiểm trước khi suy ra trạng thái:** `cld14Decision` (và `qualifyA2Structure` đi qua nó) từ chối khối thiếu hoặc sai kiểu trường, số ngoài miền, `accepted` khác `false` ở bất kỳ độ sâu, run id/attempt không khớp URL, image id không phải `sha256:<64 hex>`, `lock` hoặc `recordC` khác giá trị đã khóa, `p1`/`oldMeasure` không khớp số đo, `replays` mâu thuẫn (thoát 0 mà `match:false`, thoát 1 mà `match:true`, ticks sai) bằng đúng một thông điệp `CLD14_BLOCK_INVALID`, không bao giờ `tested` và không TypeError. Đường đọc đầy đủ (`track-record verify`) không tin khối đã lưu: nó dựng lại khối từ bằng chứng đã sao và so (`A2_CLD14_BLOCK_MISMATCH`), nên khối đã lưu bị sửa không qua được; kiểm khối trực tiếp là lớp phòng thủ thứ hai cho ai gọi `qualifyA2Structure` bằng khối tự dựng.
- **Đọc trạng thái cổng: thoát 0 không có nghĩa G-CLOUD7 `tested`.** `track-record.mjs record` và `verify` thoát 0 khi record đã tạo (hoặc đọc lại) nhất quán, thoát 1 khi `problems` không rỗng, thoát 2 khi lỗi dùng. Một record có G-CLOUD7 `failed` hoặc `not_run` vẫn thoát 0 miễn là nhất quán với bằng chứng. Trạng thái cổng đọc ở `qualification.json` → `a2.gates['G-CLOUD7'].status` (dòng JSON mà `record` in cũng có). `accepted` vẫn `false`; chỉ người ký ở `acceptance.json`.
- A và B chỉ để chẩn đoán. Dq tức thời được lưu cạnh số đo P1 (`dqInstant`, `oldMeasure`) và không dùng để phán quyết.
- Giới hạn: đây là kiểm tính nhất quán của archive, không phải xác thực của GitHub (kho, run, attempt, ref, runner do job ghi vào `host.txt` và `run.txt`; reader chạy offline và không gọi GitHub). Khi đã tải artifact, kiểm tay thêm: `gh run view <id> --attempt <n> --repo phamvuhoang/mekoniq --json headSha,event,headBranch,conclusion,workflowName` (headSha bằng source, event `push`, nhánh `arm/a2-cld14-native`, conclusion `success`). Reader không có `image.tar`, nên `archiveSha256` trong handoff chỉ được kiểm là hex hợp lệ; việc `/app/runtime.mjs` trong image bằng `artifactSha256` của pin phải kiểm tay trên tệp tar. Phạm vi là replay bản ghi Mac trong image `linux/amd64` trên runner GitHub: không phải Cloud Run (G-CLOUD5), không phải thiết bị, không có hiệu chuẩn. `accepted:false` ở mọi chỗ.

Recorder tuyến từ chối khi còn dung sai canh nào chưa điền trong listing đã commit (`SENTINEL_TOLERANCE_UNSET:…`), khi listing đang dùng khác listing đã commit (`SENTINEL_LISTING_NOT_COMMITTED`) và khi record vào là record tuyến. Dung sai đã được người dùng chốt: `arm.mujoco.endTick` 1 tick, `arm.mujoco.maxPlaceOffsetM` 0,0001 m, `joint.endTick` 1 tick. Giá trị canh chỉ so trên **cùng nền tảng** (TQ-04): `sentinels.json` của record phát hành và record tuyến ghi `platform` (`process.platform-process.arch`, ví dụ `darwin-arm64`); recorder tuyến từ chối trước khi chạy suite nào khi nền tảng khác baseline hoặc baseline không ghi (`SENTINEL_PLATFORM_MISMATCH`), reader kiểm lại (record phát hành thiếu `platform`: `SENTINEL_PLATFORM_MISSING`; reader không so với máy đang đọc). Record tuyến không bao giờ được ký.

## Phần cloud (G-CLOUD5)

Bằng chứng bổ sung nằm **cạnh** record của candidate được nêu bằng `--candidate-id`, không bao giờ nằm trong nó. Nó gắn với SHA-256 của `qualification.json`; record giữ nguyên CLD10/CLD11 `not_run`. Producer và reader đều đối chiếu SHA-256 này với digest đầy đủ mà `index.json` ghi tại `indexCommit` của hàng candidate trong `A0_CANDIDATES` (`QUALIFICATION_NOT_INDEXED`). Ví dụ lịch sử (06/12/2026): `a0-candidate-01`, SHA-256 `df1121389f18…`, `indexCommit` `beeb4e43`. Hàng của `a0-candidate-02` (`9fba2c53`, `indexCommit` `3d552dc4`) có sẵn; G-CLOUD5 của nó vẫn `not_run`. Producer: [`scripts/record-a0-cloud.mjs`](../../scripts/record-a0-cloud.mjs). Reader và quy tắc: [`scripts/a0-cloud.mjs`](../../scripts/a0-cloud.mjs). Guard: `cloud-run`.

### Quy tắc (người dùng chốt 06/12/2026, trước mọi phép đo x86-64)

Một run `MJ-ARM-PP01` seed 7 trên Cloud Run, bộ `engineering-mujoco-arm-only-v1`, được chấm thành hai case riêng.

- **CLD10**:
  - đủ 4 việc `completed`;
  - mọi điều khoản `HANDOFF_CLAUSES` của cả hai lần bàn giao đều `pass`;
  - 0 va chạm (`disallowedContacts`, `sweepHits`);
  - từng lần đặt nằm trên `tray`, `insideMargin` và `offsetFromStationM ≤ giver.placeToleranceM` của giao diện bàn giao ở source commit của record (0,04228 m);
  - |endTick − 1319| ≤ 2 % × 1319. Kết quả: 1293..1345 đạt, 1292 và 1346 trượt.
  - Mốc 1319 là `arm.mujoco.endTick` trong `sentinels.json` của record (`darwin-arm64`), viết cứng trong hàng của candidate ở `A0_CANDIDATES` (`scripts/a0-cloud.mjs`; có hàng cho `a0-candidate-01` và `a0-candidate-02`). Người gọi nêu candidate bằng `--candidate-id`; không có giá trị mặc định. Candidate mới cần một hàng mới, chốt trước khi đo. Bản của producer kiểm thêm `toolCommit` (commit đường dẫn của cây sạch đang chạy): nó phải là hậu duệ của `sourceCommit` của hàng và không đổi đường dẫn runtime nào so với commit đó. Vì vậy hàng của candidate phát hành kế tiếp có `sourceCommit` của chính tuple phát hành, và một cây có thay đổi runtime sau record (như nhánh A2 so với `a0-candidate-02`) bị từ chối `TOOL_COMMIT_CHANGES_RUNTIME`.
- **CLD11**:
  - revision đang nhận 100 % traffic chạy đúng image CI x86-64 của `sourceCommit` của hàng (06/12: `1386e5c5`; digest registry, `Id` của image, nhãn revision);
  - health trả đúng pin và schema của record (06/12: `1386e5c5`, `30e144b0…`), bind `public`, có `MJ-ARM-PP01` và `mujoco_arm`;
  - readiness `canStart`;
  - run `completed` ở đúng tick của lệnh bước cuối, rồi được archive.
- **Một run:** `armTask.runId`, `manifest.runId`, mọi biên nhận lệnh và biên nhận archive (`cloud/archive.json`) phải cùng một run. `armTask` của run khác làm CLD10 hỏng (`CLD10_RUN_MISMATCH`) và CLD11 hỏng (`RUN_IDENTITY`). Biên nhận lệnh hoặc archive sai chỉ làm CLD11 hỏng.
- **Deployment trước/sau:** producer ghi bản đọc deployment trước run (`cloud/`) và sau run (`cloud/after/`, lưu đúng như đọc được). Reader kiểm cả hai, và đòi cùng revision, image, traffic, promotion; nếu khác thì báo `DEPLOYMENT_CHANGED` cho cả hai case.
- **Smoke hỏng giữa chừng:** artifact đã thu được giữ lại; `summary.json` ghi `failedStep` (`health`, `pairing`, `readiness`, `create`, `start`, `step`, `report`, `archive`, `deployment-after`) và mã lỗi. Reader báo `PRODUCER_FAILURE:<bước>:<mã>` cho cả hai case. Run vẫn được archive trong `finally`.
- **Hỏng chung:** deployment sai, binding hỏng, tuple sai, image khác nguồn, `toolCommit` chạm runtime, hoặc artifact thiếu/sai digest. Khi đó cả hai case hỏng. CLD11 đạt mà CLD10 trượt vẫn là kết quả được ghi; G-CLOUD5 khi đó chưa `tested`.
- **`toolCommit`** (commit theo đường dẫn của cây sạch chạy producer; producer truyền `sourceCommit` của hàng candidate được chọn, không có giá trị mặc định, thiếu thì `TOOL_SOURCE_COMMIT_INVALID`):
  - là hậu duệ của `sourceCommit` của hàng (`TOOL_COMMIT_NOT_DESCENDANT`);
  - không đổi `packages/`, `robotics/`, `deploy/`, `package.json`, lockfile, `.node-version`, `scripts/export-lab-runtime.mjs` so với commit đó (`TOOL_COMMIT_CHANGES_RUNTIME:<đường dẫn>`);
  - pin Lab tại `toolCommit` bằng pin của record (`TOOL_COMMIT_PIN_MISMATCH`).

  Vì vậy image và pin vẫn là của record, dù source commit tính theo đường dẫn của nhánh đã đổi. Ví dụ 06/12: record `1386e5c5`, producer chạy ở `fcb16dbf`. Với `a0-candidate-02`, `4bd73121` (commit ghi bằng chứng) đạt. Một cây có thay đổi runtime sau `9fba2c53`, như `arm/a2-integration`, **không** chạy được producer `reference`/`execute` cho `a0-candidate-02`: phải có candidate mới với hàng riêng (PH-2). Chế độ `plan` cũng đi qua kiểm tra này.

### Trình tự (mỗi bước có lệnh riêng của người dùng)

1. **Push nhánh CI** (dựng image native): `git -C source push origin <sourceCommit của hàng>:refs/heads/r6/cld-native` (06/12: `1386e5c5…`, fast-forward từ `75be1edb`).
   - Workflow `r6-cld-native.yml` ở commit đó dựng image amd64, chạy test container R6, rồi lưu image theo ID.
   - Tải hai artifact: `r6-cld-native-…` (provenance) và `r6-image-…` (`image.tar` + `handoff.json`).
   - Push nhánh có thể tạo preview Vercel.
   - **Dừng nếu** job đỏ, hoặc `node scripts/record-a0-cloud.mjs plan --candidate-id <id> --candidate <A0 đã giải nén> --native <artifact> --endpoint <url> --origin <origin>` báo `CLD10_NATIVE_*`.
2. **Mốc Mac (tùy chọn, smoke producer):**
   - Chạy runtime đã ghim trên loopback, khóa truyền qua `MEKONIQ_LAB_ACCESS_KEY`. Launcher bỏ khóa, nên gọi thẳng `apps/lab/.runtime/<artifactSha256>/runtime.mjs` với các cờ MuJoCo của `pnpm lab:mujoco`.
   - Chạy `record-a0-cloud.mjs reference --candidate-id <id> --candidate <A0 đã giải nén> --endpoint http://127.0.0.1:4176 --origin http://127.0.0.1:4175 --out <mới>`.
   - Phải `recorded`: CLD10 không lỗi và endTick lệch ≤ 1 tick so với record (TQ-04).
   - Bước này không thuộc bằng chứng bổ sung. Đo 06/12: tick 1319, lệch đặt 0,007890 m, khoảng 8 phút (phần lớn là `verifyA0Directory`).
3. **Ghi đường lùi trước khi deploy:**
   - revision đang nhận traffic và digest của nó (hiện `mekoniq-lab-runtime-00010-z2w`, `50d8b63d`);
   - `vercel ls mekoniq --scope henry-projects` và `vercel ls mekoniq-lab --scope henry-projects`: deployment production hiện tại.
   - `main` trên GitHub hiện ghim `50d8b63d`, khớp `00010-z2w`. Đó là **cặp Lab–runtime** đang chạy.
4. **Deploy Cloud Run** theo [r5-qualification.md](r5-qualification.md#cld06-quy-trình-phát-hành-hiện-hành) bước 2–3:
   - kiểm ba digest trong `handoff.json`;
   - `docker load`, tag `${R}:a0-<sha8>` (06/12: `a0-1386e5c`), push, ghi digest registry;
   - `IMAGE=<registry>@sha256:… deploy/lab-runtime/cloud-run.sh` (dry-run), rồi `--execute`;
   - giữ image vừa đẩy trong Docker cục bộ: producer đọc nó bằng `docker image inspect`.
5. **Chuyển traffic** là một bước có tên riêng trong lệnh deploy:
   - Kiểm `gcloud run services describe mekoniq-lab-runtime --region=asia-southeast1 --project=mekoniq --format='value(status.traffic)'`.
   - Revision mới chưa nhận 100 % thì chạy `gcloud run services update-traffic mekoniq-lab-runtime --to-latest --region=asia-southeast1 --project=mekoniq`.
   - Producer từ chối mọi trạng thái chia traffic (`SERVICE_TRAFFIC_OR_IDENTITY`).
   - **Dừng và lùi ngay** (bước 8) nếu `GET /lab/v2/health` không trả `sourceCommit` và `schemaHash` của record (06/12: `1386e5c5…`, `30e144b0…`).
6. **Ghi bằng chứng bổ sung:**

   ```sh
   MEKONIQ_LAB_ACCESS_KEY=… node scripts/record-a0-cloud.mjs execute --candidate-id <id> --candidate <A0 đã giải nén> --native <artifact r6-cld-native> \
     --endpoint https://mekoniq-lab-runtime-ojykcqdkja-as.a.run.app --origin https://lab.mekoniq.app --release-approved --out <mới, ngoài cây>
   LAB_SIMEXT_EVIDENCE_DIR=<A0 đã giải nén> LAB_CLOUD_EVIDENCE_DIR=<bằng chứng bổ sung> pnpm test:acceptance -- cloud-run
   ```

   - Producer đọc deployment trước và sau run (`DEPLOYMENT_CHANGED`) và ghi cả khi CLD10 trượt.
   - Exit 0 chỉ khi reader trả CLD10 và CLD11 đều rỗng.
   - Commit bằng chứng vào `docs/implementation/evidence/cloud-run/mekoniq-a0-<sha8>-<ngày>/` (06/12: `mekoniq-a0-1386e5c5-2026-12-06`).
7. **Điều kiện trước khi push `main`.** Thiếu một điều kiện thì không push:
   - (a) health của revision đang nhận 100 % traffic trả đúng `sourceCommit` và `schemaHash` của record (06/12: `1386e5c5`, `30e144b0…`);
   - (b) reader cho CLD11 `[]`;
   - (c) `record-a0-cloud.mjs` đã đọc deployment sau run và revision không đổi;
   - (d) bằng chứng bổ sung đã commit;
   - (e) có lệnh push `main` riêng.

   CLD10 trượt không làm cặp Lab–runtime lệch. Tuy vậy G-CLOUD5 chưa `tested`; báo người dùng để người dùng quyết định có push hay không. Push `main` deploy cả `mekoniq` lẫn `mekoniq-lab`. Smoke sau push:
   - Lab tại `lab.mekoniq.app` ghép nối được với Cloud Run, không có `RUNTIME_PIN_MISMATCH`;
   - `www.mekoniq.app/health/ready` trả `{"ready":true}`.
8. **Rollback cặp Lab–runtime.** Lab và runtime luôn lùi cùng nhau, không bao giờ chỉ một bên:
   - **Trước khi push `main`:** chỉ Cloud Run đã đổi. Chạy `gcloud run services update-traffic mekoniq-lab-runtime --to-revisions=mekoniq-lab-runtime-00010-z2w=100 --region=asia-southeast1 --project=mekoniq`. Cặp trở lại `50d8b63d`/`50d8b63d`; không push.
   - **Sau khi push `main`:**
     - promote lại hai deployment Vercel đã ghi ở bước 3 (`vercel promote <dpl> --scope henry-projects` cho `mekoniq-lab` và `mekoniq`);
     - **và** chạy lệnh traffic ở trên. Lab cũ ghim `50d8b63d` chỉ chạy với `00010-z2w`;
     - kiểm lại health và `lab.mekoniq.app`;
     - lần push sau phải ghim lại theo runtime đang phục vụ.
   - Không xóa revision hay image mới; giữ chúng để điều tra.

Không bước nào ở trên được ghi `accepted:true` hay sửa record gốc. Chấp nhận chỉ là sidecar do người viết.
