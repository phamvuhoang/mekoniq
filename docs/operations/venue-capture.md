# Nhận bản quét mặt bằng (S-SCAN): runbook

Tài liệu cho một kỹ sư chưa đọc plan 04 (`docs/2026-12-04-fidelity-and-workcells/plans/04-s-scan-venue-capture-intake.md`). Kết quả của chuỗi này là một revision `as_observed` của mặt bằng, dựng từ một bản quét đã được hiệu chỉnh bằng số đo tay. Đi kèm là một báo cáo nhận bản quét (`venue-capture-report`). Mọi thứ chạy trên máy kỹ sư, offline, từ file. Runtime trên cloud không nhận bản quét.

Ba câu không được hiểu sai:

1. **Bản quét không phải số đo.** Tỉ lệ và sai số đến từ các khoảng cách đo tay trong phiếu đo. Bản quét chỉ cho hình dạng. Một lối mở vẽ từ bản quét không bao giờ có basis `measured`; cao nhất là `derived`.
2. **Vùng chưa biết không phải vùng trống.** Nơi bản quét không thấy được giữ là "chưa quan sát". Lộ trình đi qua đó cho kết quả `needs_survey` (lý do `route_through_unobserved`), không bao giờ cho "đi được".
3. **Một robot ảo đi được trong bản quét không có nghĩa robot thật đi được trong quán.** Báo cáo không thay khảo sát hiện trường (`LIMIT_NOT_SITE_SURVEY`). G-SITE1 vẫn là `blocked_external` cho tới khi có người khảo sát quán thật.

## 1. Dựng `.venv-spatial`

Chạy ở gốc `source/`, dùng Node 24 (`export PATH="$HOME/.nvm/versions/node/v24.22.2/bin:$PATH"`):

```sh
node scripts/bootstrap-portable-simulation.mjs spatial      # dựng .venv-spatial từ robotics/venue-import/requirements.lock, không bao giờ cài lúc chạy
PYTHONDONTWRITEBYTECODE=1 .venv-spatial/bin/python -B -E -s -m pytest robotics/venue-import/tests -p no:cacheprovider -q
```

Không để lại `__pycache__` hay `.pytest_cache` dưới `robotics/`, vì launcher của Lab sẽ từ chối closure (`PORTABLE_TOOLS_MISMATCH … :BYTECODE`). CLI tự chạy Python với `-B -E -s`.

## 2. Cần có gì trước khi bắt đầu

- Một revision `as_designed` của mặt bằng (`design.json`, `documentType: venue-spatial-model`). Đường bao và các trạm là đủ. Bản quét luôn được đặt vào khung của bản thiết kế này (luật hiện hành, D2). Thiếu nó thì `build` từ chối `CAPTURE_BASE_REQUIRED`.
- Các file của bản quét trong một thư mục, ví dụ `in/`. Dạng `point_cloud` là một PLY (ASCII hoặc nhị phân). Dạng `parametric` là JSON tham số (ví dụ xuất từ RoomPlan qua một bộ chuyển ngoài).
- Một phiếu đo do người đo bằng thước hoặc máy đo laser viết.

### 2.1 Manifest (bản nháp do người viết, `seal` điền `sha256`, `bytes` và `digest`)

```json
{
 "schemaVersion": 1,
 "documentType": "venue-capture-manifest",
 "id": "quan-a-2027-01-15",
 "form": "point_cloud",
 "files": [{"path": "scan.ply"}],
 "tool": {"name": "Polycam", "version": "3.4", "licence": "commercial EULA", "weightsLicence": "none"},
 "capture": {"device": "iPhone 15 Pro", "date": "2027-01-15", "operator": "Nguyễn A"},
 "declared": {"scale": "metric", "upAxis": "z", "unit": "m"},
 "generator": null
}
```

- `declared.scale` chỉ để báo cáo. Tỉ lệ thật luôn tính từ phiếu đo. Nếu tỉ lệ khai lệch thì có cảnh báo `CAPTURE_DECLARED_SCALE_OFF`.
- `upAxis` sai quá 3° so với mặt sàn tìm được thì bị từ chối `CAPTURE_UP_AXIS_MISMATCH`.
- Giấy phép phi thương mại (`NC`, `non-commercial`, `research only`) bị chặn `CAPTURE_LICENCE_NONCOMMERCIAL`. Giấy phép `unknown` thì chỉ cảnh báo.
- `generator` chỉ có giá trị với dữ liệu sinh. Dữ liệu thật để `null`.

### 2.2 Phiếu đo (bản nháp, `seal` điền `digest`)

```json
{
 "schemaVersion": 1,
 "documentType": "survey-measurement-set",
 "id": "quan-a-thuoc-2027-01-15",
 "revision": 1,
 "supersedes": null,
 "instrument": {"kind": "laser", "model": "Bosch GLM 50-27", "statedAccuracyMm": 1.5},
 "operator": "Trần B",
 "measuredAt": "2027-01-15",
 "distances": [
  {"id": "d01", "label": "tường nam, góc tây nam tới góc đông nam", "valueM": 10.02, "role": "calibration"},
  {"id": "d02", "label": "tường tây, góc tây nam tới góc tây bắc",  "valueM": 7.01,  "role": "calibration"},
  {"id": "c01", "label": "tường đông",                              "valueM": 6.98,  "role": "check"},
  {"id": "c02", "label": "bề rộng thông thủy cửa D1",               "valueM": 0.92,  "role": "check", "answers": "opening:D1"},
  {"id": "c03", "label": "mép bàn T1 tới mép bàn T2",              "valueM": 1.70,  "role": "check"},
  {"id": "c04", "label": "tường bắc",                               "valueM": 10.00, "role": "check"}
 ]
}
```

Cách chọn khoảng cách:

- **SC-21:**
  - Cần ít nhất 2 khoảng cách `calibration` và 3 khoảng cách `check`. Thiếu thì bị từ chối `SURVEY_TOO_FEW:calibration|check`, vẫn có báo cáo nhưng không có revision.
  - Hai khoảng cách `calibration` phải lệch hướng nhau ít nhất 20°, không thì `SURVEY_CALIBRATION_PARALLEL`. Hai cạnh cùng hướng không lộ ra được một trục bị kéo giãn.
- **SC-22, chỉ là cảnh báo:**
  - Các khoảng cách `check` phải trải khắp phòng. Dồn vào một góc thì `SURVEY_CHECK_CLUSTERED`.
  - Khoảng cách `calibration` dài nhất nên dài ít nhất nửa cạnh ngắn của đường bao, không thì `SURVEY_CALIBRATION_SHORT`.
- **Vai nằm trong digest.** Đã thấy kết quả rồi thì không được đổi vai. Đổi vai là viết phiếu `revision: 2`, `supersedes` trỏ về phiếu cũ, và báo cáo sẽ ghi lại điều đó (`SURVEY_SUPERSEDES`).
- **`answers`.** Dòng có khóa `opening:<id>` hoặc `at:<x>,<y>` trả lời một mục của danh sách khảo sát. Với bề rộng cửa, revision dùng số đo này với basis `measured`.

## 3. Bảy lệnh, theo thứ tự, với hai lần vào Lab

Chạy ở gốc `source/`. Lệnh nào ghi file cũng từ chối khi đích đã tồn tại (`OUT_EXISTS`). Mã thoát: 0 là xong, 1 là có issue chặn (đã in ra), 2 là bị từ chối hoặc sai cú pháp.

```sh
C="node scripts/lab-venue-capture.mjs"
# 1. seal: niêm manifest (băm từng file trong in/) và phiếu đo
$C seal --draft manifest.draft.json --dir in --out capture-manifest.json
$C seal --draft survey.draft.json --out survey.json
# 2. check: băm lại file, kiểm giấy phép và số khoảng cách; không đọc nội dung bản quét
$C check --manifest capture-manifest.json --survey survey.json --dir in
# 3. slice: lượt cắt xem trước (đơn vị bản quét) để đánh dấu
$C slice --manifest capture-manifest.json --dir in --out pre          # -> pre/slice-preview.json, pre/slice-preview.png
```

**Lần vào Lab thứ nhất, đánh dấu** (https://lab.mekoniq.app hoặc `pnpm dev` trong `apps/lab`, trang `#venue`):

1. Mở `design.json` bằng "Mở JSON mô hình…". Lab tính lại digest; nội dung lệch digest thì bị từ chối `VENUE_DIGEST_MISMATCH`.
2. "Mở kết quả quét…", chọn cùng lúc `slice-preview.json`, `slice-preview.png` và `survey.json`.
3. Đánh dấu hai đầu mỗi khoảng cách bằng cách bấm trên ảnh hoặc gõ tọa độ. Thêm ít nhất 3 điểm neo không thẳng hàng (tam giác ≥ 0,5 m²), mỗi neo nối một điểm trên ảnh với tọa độ mét trên bản thiết kế.
4. "Xuất phiếu đánh dấu" tải về `marks-<id>.json`, đã niêm.

Lab không hiện tỉ lệ hay sai số trong lúc đánh dấu (P20). Nếu đổi phiếu đo hoặc bản thiết kế sau khi đã đánh dấu, các điểm cũ bị khóa (`MARKS_STALE:survey|basedOn`). Mở lại đúng phiếu và thiết kế cũ, hoặc bấm "Bỏ các điểm cũ" để đánh dấu lại từ đầu.

```sh
# 4. fit: tỉ lệ, sai số kiểm, đặt khung; in một dòng JSON {fit, frame, frameRefused, layout}
$C fit --manifest capture-manifest.json --survey survey.json --marks marks.json --slice pre/slice-preview.json --based-on design.json
# 5a. build chặng nháp: cắt lượt chính trong khung mét theo dải cao của robot, viết bản nháp chưa có tường
$C build --stage draft --manifest capture-manifest.json --survey survey.json --marks marks.json --slice pre/slice-preview.json --dir in \
  --based-on design.json --robot-band-m 0,1.105323455 --out draft       # -> draft/observed-draft.json, slice-final.json, slice-final.png
```

In dải cao của robot (`--robot-band-m`) từ mô hình vật lý bằng `robotHeightBandM`. Ví dụ cho robot Serve của fixture (`amr-1`), kết quả `0,1.105323455`:

```sh
pnpm exec tsx -e "import {navigationFixture} from './tests/support/navigation2d';import {projectPhysicalModel} from './packages/lab-runtime/src/engineering/physical-model';import {robotHeightBandM} from './packages/lab-runtime/src/engineering/navigation-model';import {NAVIGATION_SCHEMA_HASH} from './packages/lab-runtime/src/v2/navigation2d/contracts';const {input}=navigationFixture('serve');console.log(robotHeightBandM(projectPhysicalModel(input,'amr-1',NAVIGATION_SCHEMA_HASH)).join(','))"
```

Với robot khác, thay `navigationFixture('serve')` và `'amr-1'` bằng đầu vào và id robot của bạn. Robot cao hơn dải đã cắt thì mọi nơi bị coi là chưa quan sát (P25), nên phải cắt lại với dải mới.

**Lần vào Lab thứ hai, vẽ lại:**

1. Mở `draft/observed-draft.json` cùng `draft/slice-final.json` và `draft/slice-final.png` bằng "Mở kết quả quét…". Lát cắt chính hiện dưới bản nháp; vùng chưa quan sát có hoa văn gạch chéo.
2. Vẽ tường, vật cản và cửa theo những gì lát cắt cho thấy. Bề rộng và basis của cửa lấy từ bản quét. Ô chọn basis bị khóa.
3. "Xuất JSON mô hình" bản đã vẽ, lưu thành ví dụ `traced.json`.

```sh
# 5b. build chặng cuối: kiểm bản đã vẽ, áp các câu trả lời của phiếu đo, viết revision
$C build --stage final --draft-dir draft --traced traced.json --survey survey.json --based-on design.json --out observed.json
# 6. report: báo cáo nhận bản quét (tỉ lệ, kiểm, vùng phủ, khác biệt, danh sách khảo sát, giới hạn)
$C report --manifest capture-manifest.json --survey survey.json --dir in --based-on design.json --marks marks.json --slice pre/slice-preview.json \
  --draft-dir draft --revision observed.json --out report.json
# 7. verify: tính lại tỉ lệ, sai số và digest từ các file; không chạy Python (notRechecked: slice, coverage)
$C verify --report report.json --manifest capture-manifest.json --survey survey.json --marks marks.json --dir in --revision observed.json
```

Mở `observed.json`, `report.json` và báo cáo sẵn sàng trong Lab để xem: lớp chưa quan sát, chú giải, nhãn dữ liệu sinh nếu có, và so với bản thiết kế bằng nét đứt. Revision chỉ dùng được khi runtime nhận nó (`admitVenue`). Mọi tài liệu vẫn là `accepted:false`. Chỉ người duyệt mới ký.

## 4. Mã từ chối và việc cần làm

| Mã | Ở đâu | Nghĩa | Việc cần làm |
|---|---|---|---|
| `OUT_EXISTS` | mọi lệnh ghi | đích đã có | chọn đường dẫn mới; không ghi đè bằng chứng |
| `CAPTURE_MANIFEST_INVALID`, `SURVEY_INVALID`, `MARKS_INVALID` | seal, check | sai schema | sửa bản nháp theo ví dụ mục 2 |
| `CAPTURE_FILE_MISSING`, `CAPTURE_FILE_HASH_MISMATCH` | check, slice, build | file trong `in/` thiếu hoặc đã đổi sau khi niêm | khôi phục đúng file, hoặc niêm lại manifest (một bản quét mới là một manifest mới) |
| `CAPTURE_FILE_TOO_LARGE`, `CAPTURE_POINTS_ABOVE_LIMIT` | check, slice | quá 1 GiB, quá 20 triệu điểm (nhị phân) hoặc 2 triệu điểm (ASCII) | lấy mẫu thưa bớt rồi xuất lại |
| `CAPTURE_PLY_INVALID`, `CAPTURE_PLY_UNSUPPORTED`, `CAPTURE_PLY_EMPTY` | slice | PLY hỏng, dạng không hỗ trợ hoặc rỗng | xuất lại PLY có `x y z` dạng float |
| `CAPTURE_UP_AXIS_MISMATCH`, `CAPTURE_FLOOR_NOT_FOUND` | slice | trục lên khai sai, hoặc không thấy sàn | sửa `declared.upAxis`; quét lại để có đủ sàn |
| `CAPTURE_LICENCE_NONCOMMERCIAL` | check | giấy phép không cho dùng thương mại | dùng công cụ khác; `unknown` chỉ cảnh báo, hãy hỏi rõ |
| `SURVEY_TOO_FEW:calibration\|check`, `SURVEY_CALIBRATION_PARALLEL` | fit, build, report | thiếu khoảng cách, hoặc hai khoảng hiệu chỉnh cùng hướng | đo thêm theo mục 2.2, viết phiếu `revision` mới |
| `SURVEY_CHECK_CLUSTERED`, `SURVEY_CALIBRATION_SHORT` (cảnh báo) | fit, report | bố trí khoảng cách yếu | nên đo thêm; không chặn |
| `MARKS_PAIR_MISSING`, `MARKS_ANCHORS_TOO_FEW`, `MARKS_ANCHORS_COLLINEAR` | Lab, fit | chưa đánh dấu đủ, hoặc các neo gần thẳng hàng | đánh dấu đủ mọi khoảng cách; ≥ 3 neo trải rộng |
| `MARKS_STALE:manifest\|survey\|slice\|basedOn`, `MARKS_DIGEST_MISMATCH` | Lab, fit, verify | phiếu đánh dấu thuộc đầu vào khác, hoặc đã bị sửa | mở lại đúng bộ đầu vào; hoặc "Bỏ các điểm cũ" rồi đánh dấu lại |
| `VENUE_DIGEST_MISMATCH` | Lab | nội dung bản thiết kế không khớp digest | dùng file thiết kế gốc; sửa thiết kế trong Lab rồi xuất, không sửa tay JSON |
| `CAPTURE_FRAME_MISFIT:<neo>` (exit 2) | fit, build | một neo lệch quá `max(0,10, 2 × dải sai số)` m | kiểm lại neo đó trên ảnh và tọa độ mét của nó |
| `CAPTURE_BASE_REQUIRED`, `CAPTURE_BASE_MISMATCH`, `CAPTURE_BASE_INVALID` (exit 2) | build | thiếu bản thiết kế, sai revision, hoặc digest hỏng | đưa đúng `design.json` mà phiếu đánh dấu đã dùng |
| `CAPTURE_DRAFT_UNTRACED` (chặn) | build nháp | bản nháp chưa được vẽ | vẽ ở Lab (lần thứ hai), rồi chạy chặng cuối |
| `SCAN_OCCUPIED_UNTRACED` (chặn) | build cuối | còn ô chiếm trên lát cắt mà không phần tử nào phủ | vẽ nốt vật cản hoặc tường còn sót, chạy lại chặng cuối |
| `SCAN_ERROR_ABOVE_BAND` (cảnh báo) | build, report | sai số kiểm > 0,05 m; lối mở từ bản quét thành `assumed` | đo lại hoặc đánh dấu lại cẩn thận hơn; hoặc chấp nhận `assumed` |
| `SURVEY_ANSWER_UNMATCHED`, `SURVEY_ANSWER_WIDER_THAN_TRACE` | build cuối | câu trả lời không khớp đúng một lối mở, hoặc rộng hơn nét vẽ | sửa khóa `answers` hoặc nét vẽ cửa |
| `CAPTURE_SYNTHETIC` (cảnh báo) | mọi nơi | dữ liệu sinh | không bao giờ dùng để đóng `SCN11` hay G-SITE1 |
| `CAPTURE_IMAGE_MISMATCH`, `CAPTURE_IMAGE_MISSING`, `SLICE_DIGEST_MISMATCH`, `SURVEY_DIGEST_MISMATCH`, `CAPTURE_REPORT_SCHEMA_UNKNOWN` | Lab | ảnh không thuộc lát cắt, thiếu ảnh, hoặc file bị sửa hay sai phiên bản | chọn đúng cặp JSON và PNG từ cùng một lần chạy. Cả lô bị từ chối nhưng phiên đang làm được giữ nguyên |

## 5. Mẫu để tập

`apps/lab/public/samples/venue-capture/` có 11 file sinh từ `mekoniq-venue-synth@1 seed=7`. Bấm "Mẫu bản quét (dữ liệu sinh)" trên trang `#venue` để mở offline. Mẫu được dựng bằng `pnpm exec tsx scripts/build-venue-capture-sample.mts --out <dir>` qua đúng bảy lệnh trên. Đây là dữ liệu sinh, không phải hiện trường.
