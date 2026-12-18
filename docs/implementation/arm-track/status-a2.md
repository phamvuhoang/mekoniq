# A2 · Bàn giao dạy, ghi và phát lại tay máy mô phỏng

**Ngày 08/12/2026, darwin-arm64.** Hồ sơ kiểm phần mềm để reviewer xét chính sách. Bản ghi có `accepted: false` và `calibration: not_calibrated`. Thư mục ngoài ba repo trong workspace là `evidence-archive/kcf01-a2-20261208/a2`. File `measured/review.json` ghi đủ case, gate và từng lệnh đã chạy. Máy Mac chạy Node 24.22.2, pnpm 10.32.1 và MuJoCo 3.17.0.

## Danh tính của lượt đo

| Thành phần | Giá trị |
|---|---|
| Base nhánh | `6b49f32a8ac60c04b41a66fbff9d4145d82a9742` |
| Source trong runtime | `e56857d86f4a4d4e163fc009051b94faa4f2c820` |
| Git Lab | `5172bac861d072e4b9268890987cd7803233db64` |
| Runtime artifact | `d6aa681fe3880b0c193dc40b001d32c8e44f43a101ca91cb79fe214a21bb3a3a` |
| Schema | `c6026c488968e28993505a8ed73f8d63244afe1748204af1342baf6b86b0b513` |
| Portable tools | `e22add1c21f6419006bf4516c660c00e86b03624d4ed42ef7d4f8dc90fcc5304` |

## Các gate đã đo

| Gate | Trạng thái | Bằng chứng |
|---|---|---|
| G-TCH1 | `tested` | TCH01, TCH02, TCH03, TCH04, TCH05, TCH06, TCH07, TCH08 |
| G-WEB7 | `tested` | WEB23, WEB24, WEB25 |
| G-CLOUD7 | `not_run` (ứng viên này; bằng chứng 10/12 trên tuple cũ, xem mục CLD14) | CLD14 |
| G-JOINT1 | `tested` | JNT01, JNT02, JNT03, JNT04 |

TCH08 lấy kết quả G-JOINT1 của chính thư mục này. JNT02 kiểm lại score của lần chạy ghép, gồm 2 ly, 2 lượt giao đạt, tick kết thúc 10844. G-CLOUD7 còn chờ phép chạy image x86-64 trên tuple của ứng viên (mục CLD14 dưới đây nêu cái đã có và giới hạn).

| Suite | Qua | Hỏng | Bỏ qua |
|---|---:|---:|---:|
| `tch-unit` | 46 | 0 | 0 |
| `tch-gateway` | 4 | 0 | 0 |
| `tch-mujoco` | 5 | 0 | 0 |
| `web-unit-a2` | 21 | 0 | 0 |
| `e2e-arm-teach-journey` | 1 | 0 | 0 |
| `e2e-arm-teach-i18n` | 1 | 0 | 0 |
| `e2e-arm-teach-sample` | 2 | 0 | 0 |
| `hif-unit` | 87 | 0 | 0 |
| `cell-contracts` | 49 | 0 | 0 |
| `cell-runtime` | 19 | 0 | 0 |
| `joint` | 3 | 0 | 0 |

## Phiên dạy và lần chạy thử

WEB23 dùng Playwright qua Lab thật, chạy worker MuJoCo trên loopback. Sáu chương trình hướng dẫn đưa tay máy tới gần sáu pose của fixture. Cả bảy pose kể cả home đều được chỉnh bằng ArrowRight, chờ đứng yên và lưu bằng Enter. Script chọn điểm và các hành động gắp/thả trong trình biên tập, thêm bước và kích hoạt chạy thử bằng Enter. Vì thế số đo đại diện cho hành trình bàn phím có hỗ trợ định vị thô. WEB24 kiểm riêng hành trình bàn phím trên mock, ba ngôn ngữ, ba bề rộng và mức vi phạm accessibility.

| Phiên | runId | Tick | Byte trên đĩa |
|---|---|---:|---:|
| teaching | `e182b44b-9408-43fb-93d9-62794e8650ec` | 1490 | 263875 |
| execution | `c05bcba7-56ba-406a-bd26-72b8b72d04d4` | 685 | 139533 |

Thời lượng job `demo` là 645 tick. MuJoCo đo kẹp đang giữ cup-1, sau đó vật nằm trên `tray` trong biên nhận. Phiên replay `362ebd45-7c8f-4ef1-b8f8-ef3364e62814` áp lại đích từ record execution qua 685 tick, chế độ `exact`, firstDivergence `null`. Digest trạng thái hai lần là `6d569ea220a20e6a17527139cfb3a59a5f35500299a92cda398ef614bd01bfc0`. Cả hai manifest mang terminalReason RUN_CANCELLED do giao diện đóng phiên dạy trước khi mở phiên mới. Cả hai đều có coverage.complete true, và trạng thái job đã là completed. SHA-256 của manifest record mà replay đã mở là `363ad0da299ac34c8257b635367e421ed2e646f5d740c5c738e19513396f8784`.

Độ trễ jog đo bằng thời gian Chromium gửi POST /actions đến lúc nhận hết phản hồi HTTP 200 trên máy cục bộ. 7 mẫu, trung vị 3.160 ms, lớn nhất 6.773 ms. Thời gian chuyển động đến khi tay đứng yên được chờ riêng. Kích cỡ record tính manifest cộng toàn bộ khối gzip, lưu theo byte thực tế. Bảng ghi từng mẫu theo thứ tự pose.

| Waypoint | ms |
|---|---:|
| home | 6.773 |
| high | 2.573 |
| placeApproach | 3.160 |
| place | 3.423 |
| lift | 4.842 |
| pickApproach | 2.237 |
| pick | 2.728 |

Các file gốc ở `measured/suites/e2e-arm-teach-journey/screens/`, gồm hai thư mục WEB23-teaching-record và WEB23-execution-record, program, job, replay, measurement cùng hai ảnh. Kiểm dương tính và âm tính độc lập chạy trên bản sao bằng `copy-check.mjs`. Danh mục SHA-256 nằm ở `SHA256SUMS`. Gói này dừng ở bàn giao cho reviewer. Track record liên kết với release A0 còn chờ quyết định.
## Chính sách đề nghị người dùng duyệt

Mọi giới hạn dưới đây có `basis: assumed`. Fixture `robotics/simulation-mujoco/fixtures/arm-teach-v1/arm-teach-policy-v1.json` mang digest `aa1d9a273365def15f626cddea154653fad192c68baae47bb692cbaa9fe46077`, `accepted: false`, `calibration: not_calibrated`. Mỗi tick mô phỏng dài 20 ms.

| Khóa | Giá trị | Cơ sở của đề xuất |
|---|---:|---|
| `jog.maxJointStepRad` | 0,05 rad | Giới hạn một lần bấm ở khoảng 2,9°. |
| `jog.maxLinearStepM` | 0,01 m | Mỗi lệnh TCP dịch tối đa một centimet. |
| `jog.maxAngularStepRad` | 0,05 rad | Mỗi lệnh TCP quay tối đa khoảng 2,9°. |
| `jog.speedFraction` | 0,1 | Một phần năm hệ số chạy chương trình 0,5 của fixture. |
| `jog.maxSegmentTicks` | 35 tick | Phép tính quintic từ nghỉ đến nghỉ cho bước 0,05 rad cần tới 35 tick. Task 2 tăng đề xuất từ 25 lên 35, tương đương 700 ms. |
| `jog.holdTicks` | 15 tick | Lệnh đang chờ hết hạn sau 300 ms. |
| `jog.stopWithinTicks` | 70 tick | Bao trọn một đoạn đang chạy và một đoạn chờ. Task 2 tăng từ 50 lên 70, tương đương 1,4 giây mô phỏng. |
| `jog.maxCondition` | 1000 | Cùng trần số điều kiện với bộ giải IK. |
| `jog.maxBranchJumpRad` | 0,2 rad | Giới hạn độ lệch từng khớp so với nghiệm ban đầu khi TCP dịch một bước. |
| `waypoints.max` | 32 | Giới hạn số điểm trong bộ nhớ của phiên dạy. |
| `programs.max` | 4 | Giới hạn số chương trình phải kiểm trong một tài liệu. |
| `programs.maxSteps` | 32 | Giới hạn số bước mỗi chương trình cần kiểm và chạy. |
| `taught.maxSpeedFraction` | 0,5 | Lấy hệ số chạy danh định cao nhất của fixture. |
| `taught.mockGripRadiusM` | 0,01 m | Mock chỉ nhận vật khi TCP nằm trong một centimet quanh điểm gắp. |
| `record.maxBytes` | 16.777.216 B | Dùng cùng ngân sách trace 16 MiB của bench cho một phiên. |
| `record.chunkTicks` | 50 tick | Mỗi khối chứa tối đa một giây mô phỏng. |
| `idleLeaseMs` | 60.000 ms | Cùng thời hạn nhàn rỗi với bench, dùng đồng hồ lease của gateway. |

Commit `456cc22b` ghi lại lý do đổi hai trần. Case `every largest joint jog fits the declared segment duration` trong `arm-teach-policy.test.ts` tính lại sáu trục theo giới hạn vận tốc và gia tốc của fixture. Cùng file này kiểm hai kịch bản dạy và hash của các kịch bản trước A2. Tên `arm-teach-scenario.test.ts` trong bảng thiết kế đã được hợp nhất vào file này.

## Quyết định thực hiện P1–P15

| ID | Hành vi trong bản bàn giao |
|---|---|
| P1 | `MockArmPlant` giữ đích jog và dùng chung `advance` cùng đường quan sát, kiểm quét và dừng của tay máy. |
| P2 | Mỗi jog đi từ nghỉ tới nghỉ. Một đoạn chạy và tối đa một đoạn chờ có hạn 15 tick tạo giới hạn dừng 70 tick. |
| P3 | Client gửi từng lô 5 tick với pace 1. Gateway đóng phiên dạy nhàn rỗi với `TEACH_IDLE_EXPIRED` sau 60 s. |
| P4 | Sau dừng chốt, người điều khiển mô phỏng thực hiện `arm-reset`, rồi `reconcile`. Chương trình `unknown` chặn chạy tiếp. |
| P5 | Hai scenario riêng thêm `armTask.teach` và mảng `jobs` rỗng. Hash kịch bản cũ nằm trong bộ test. |
| P6 | Ba schema lưu chính sách, bộ chương trình và manifest ghi tick trong `packages/contracts/schemas`. Gateway và runtime kiểm tài liệu tại biên nhận. |
| P7 | Chính sách dạy nằm riêng ở fixture `arm-teach-v1`. Test hash bao phủ fixture ghép. |
| P8 | Mỗi `runTaught` nhận đầy đủ bộ chương trình đã seal, kiểm hash, model, chuyển động, trạng thái kẹp, vùng thả và đường quét trước khi chạy. |
| P9 | Mock yêu cầu khoảng cách tới điểm gắp theo bán kính chính sách. MuJoCo xác định cầm vật bằng tiếp xúc pad. |
| P10 | `teach-record.ts` ghi từng khối gzip bất biến, manifest và SHA-256. Reader áp trần kích thước, giải nén, số tick và kiểm thứ tự. |
| P11 | Một dòng mang đích áp tại tick đó cùng trạng thái sau bước. Replay trả tick và đại lượng phân kỳ đầu tiên. Trong cùng môi trường, bài kiểm dùng chế độ exact. |
| P12 | Gateway tạo run từ `armTask.replayOf.runId`. CLI `lab-armtask.mjs replay` mở thư mục record độc lập và nhận file dung sai khi khác nền tảng. |
| P13 | MuJoCo ghi `velocitiesRadS` của engine, nhãn `engine`. Mock ghi sai phân q theo 20 ms, nhãn `derived`. |
| P14 | Phiên bản này hỗ trợ bàn phím và nút trên màn hình. Gamepad được hoãn. |
| P15 | Mẫu offline kiểm hash file và hiện replay receipt do runtime tính. Thanh tua cấp tư thế đã ghi cho `Twin3d.update`. WEB25 kiểm trạng thái cuối và tên khối sai hash. |

## CLD14 và G-CLOUD7: bằng chứng ngày 10/12/2026 và giới hạn

G-CLOUD7 chỉ gồm CLD14: phát lại một bản ghi dạy thu trên darwin-arm64 bên trong image linux/amd64, so với bản ghi theo dung sai đã khóa. **Trạng thái cho ứng viên hiện tại giữ `not_run` và `accepted:false`.** Các dòng dưới ghi cái đã đo, trên tuple nào, và vì sao chưa chuyển sang tuple này. Mọi số là mô phỏng, `not_calibrated`. Bằng chứng thô nằm ngoài Git, trong `evidence-archive/`; bản ghi A, B, C và `tolerance.json` nằm trong cây ở `tests/fixtures/a2-cld14/` (sha256 `tolerance.json` = `0f55f97a…c438a55`, manifest C = `fa3247ec…fda43`, khớp hồ sơ).

| Bản | Source đã chạy (run GitHub X64, MuJoCo 3.17.0) | Phép đo dq | Kết quả | Phạm vi |
|---|---|---|---|---|
| A (seed 7, 725 tick) | `e6473664` (run 48548787038) | tức thời | khác nền tảng nên `REPLAY_PLATFORM_DIFFERS` khi chưa có dung sai; công cụ đo: 725/725 tick, không khác biệt rời rạc; cực đại qRad 2,78e-6, dqRadS 4,37e-5, kẹp 4,1e-7, ly 9,53e-5 | Dữ liệu dùng để **chọn** dung sai, nên không phải kiểm độc lập. Với dung sai: khớp (run 48550680001) |
| B (J1 +0,001 rad, 705 tick) | `49d06747` (run 48550680001) | tức thời | **trượt**, phân kỳ ở tick 173: dq J3 ghi −0,0026902, phát lại −0,0046350, lệch 1,94e-3 > 5e-4. Chỉ một tick; mọi tick khác ≤ 7,9e-5 | Kiểm độc lập đầu tiên với dung sai đã khóa. **Kết quả trượt giữ nguyên trong lịch sử.** |
| C (seed 11, J2 −0,001 rad, 705 tick) | `2a91a96d` (run 48583601990) | trung bình tick | **khớp**, exit 0, 705 tick, không khác biệt rời rạc; q 2,16e-6, dq trung bình tick 1,22e-4, kẹp 1,1e-6, ly 3,0e-5 | Bản phán quyết theo P1. Seed và chuỗi dạy cố định trong `record-c-plan.json` (commit `0f641431`) trước khi ghi C |

- **Dung sai (khóa 10/12, không đổi):** qRad 3e-5, dqRadS 5e-4, gripperM 5e-6, propM 1e-3. Chọn khoảng 10 lần cực đại của bản A rồi khóa trước khi chạy B.
- **Chẩn đoán B (offline):** tick 172 hai má kẹp chạm cốc, cốc rời giá và nảy trên giá ở tick 173–174. Xung lực tiếp xúc kéo dq tức thời của J3 nhảy vài e-3 trong một bước vật lý 2 ms, nên giá trị cuối tick phụ thuộc bước nào chạm cuối. Cốc native lệch Mac cỡ 1 µm, lớn hơn độ lún 0,31 µm. Bản A cũng chạm biên ở tick 173 và chỉ qua vì xung lực rơi đúng bước, không phải vì có biên an toàn.
- **Phép đo P1 (đổi sau khi thấy dữ liệu B):** dq so theo trung bình tick, |(q_t − q_{t−1})/0,02 ghi − phát lại|, ngưỡng 5e-4 giữ nguyên; chủ dự án duyệt hướng P1 và C là lượt độc lập sau khi đổi (AGENTS.md §6). dq tức thời của C là 6,86e-4, cũng vượt 5e-4: **C sẽ trượt nếu dùng phép đo cũ.** Vì vậy "đạt" chỉ đúng theo P1, không đúng theo phép đo ban đầu.
- **Giới hạn:** chỉ một bản độc lập (C) cho phán quyết; một cặp nền tảng (darwin-arm64 → linux-x64 trên runner GitHub, không phải Cloud Run); chưa có biên an toàn đã chứng minh quanh va chạm kẹp–cốc; không suy ra kết luận phần cứng.
- **Danh tính, vì sao không chuyển sang tuple mới:** C đạt trên image dựng từ `2a91a96d`. Từ đó source theo đường dẫn đã đổi (`d156df6c` sửa guard danh tính, rồi gộp `main` và A1-B). Trong các đường runtime, ba schema thêm `$id` (`arm-program-set`, `arm-teach-policy`, `arm-teach-record`) và ba tệp của bố trí B đã đổi, nên schemaHash, artifact và image không còn là của `2a91a96d`. Quy tắc danh tính không cho mang kết quả sang. **Không kết luận G-CLOUD7 đạt cho ứng viên này.**
- **Cần kiểm lại trên tuple cuối:** đẩy commit source cuối (không phải commit pin) lên `arm/a2-cld14-native` để workflow phát lại A, B, C; phán quyết là `replay-c`, A và B chỉ để chẩn đoán. Việc đẩy cần lệnh riêng của chủ dự án; sau đó mới ghi G-CLOUD7 vào bảng gate của record A2. Chủ dự án cũng nên quyết có cần thêm một bản độc lập thứ hai, và có chấp nhận P1 làm phép đo chính thức hay không.
- Dòng "CLD14 và G-CLOUD7 có trạng thái `not_run`" ở mục "Điểm dừng bàn giao" là trạng thái ngày 08/12; mục này bổ sung bằng chứng 10/12 mà không đổi trạng thái của ứng viên.

### Cập nhật 18/12/2026: CLD14 trên source `567d0b6a` và đường tiếp nhận bằng chứng

- **Lượt chạy:** workflow `a2-cld14-native.yml`, run `50185726951`, attempt 1, push `567d0b6a` lên `arm/a2-cld14-native`, runner GitHub X64, image `linux/amd64` (image ID `68e0ca2e…`, nhãn revision `567d0b6a`). Run này **không** phải của source hiện tại của ứng viên (xem dưới).
- **Kết quả theo P1:** A, B và C đều khớp. C (seed 11, 705 tick, bản phán quyết): q 2,16e-6, dq trung bình tick 1,22e-4 (0,24 ngưỡng), kẹp 1,13e-6, ly 3,04e-5; không khác biệt rời rạc. A và B chỉ để chẩn đoán. Số đo trùng từng bit với run `48583601990` (10/12); chỉ `gripperM` khác ở mức nhiễu 1,4e-17 m.
- **P1 là phép so chính thức của CLD14 cho bản này** (người dùng chốt 18/12/2026): dq trung bình tick 20 ms, ngưỡng 5e-4 rad/s, bốn dung sai không đổi. Dq tức thời vẫn được lưu và báo riêng.
- **Lịch sử không đổi:** B trượt theo phép đo cũ (tick 173, dq tức thời J3 1,945e-3). **C cũng vượt ngưỡng dq tức thời cũ** (6,86e-4 ở tick 173); theo phép đo cũ C trượt. "Đạt" chỉ đúng theo P1, và P1 được chọn sau khi thấy dữ liệu B.
- **Giới hạn:** lần phát lại này là cùng bản ghi Mac, cùng engine, nên chỉ chứng minh tái lập trên tuple đó, không phải bản dữ liệu độc lập thứ hai. Chỉ một bản độc lập (C) cho phán quyết. Chưa tạo bản D; nhu cầu thêm bản độc lập nằm trong ghi chú backlog fidelity. Một cặp nền tảng, mô phỏng, `not_calibrated`.
- **Đường tiếp nhận (commit `feat: read CLD14 native evidence…`):** `track-record.mjs record --stage a2 --cld14 DIR [--cld14-image DIR]` kiểm artifact, sao vào `inputs/cld14/` và ghi khối `cld14`; reader tính lại số đo từ trace và dựng lại trạng thái. Chi tiết và danh sách mã lỗi: `docs/operations/a0-qualification.md`. Không có `--cld14` thì CLD14 vẫn `not_run`.
- **Trạng thái ứng viên hiện tại:** **chưa có kết quả CLD14 trên source mới.** Các commit của đợt này đổi source theo đường dẫn, nên run `50185726951` bị reader từ chối cho source mới (`CLD14_SOURCE_MISMATCH`). G-CLOUD7 của ứng viên mới chờ một phép chạy hợp lệ: đẩy source commit cuối lên `arm/a2-cld14-native` (cần lệnh riêng của chủ dự án). Chưa ghi A2-03, chưa acceptance, `accepted:false`.

### Cập nhật 18/12/2026 (sau review phiên điều phối): làm cứng bộ đọc CLD14

- Review chạy bộ đọc trực tiếp trên bản sao của artifact thật và thấy dữ liệu không thể có (summary `null`, handoff `null`, `gripperM`/`propM` = -10 trên mọi tick, kho `other/repo`, runId/scenario của summary khác manifest, thiếu `firstDivergence`, `accepted:true`) vẫn kết luận `tested`, và `image.json` `null` làm bộ đọc ném TypeError. Cả mười phát hiện đã tái hiện (41 biến thể trên bản sao, bảng trước/sau trong hồ sơ bằng chứng) và đã sửa trong `scripts/a2-cld14-evidence.mjs`.
- Sau sửa: bộ đọc kiểm kiểu mọi JSON nó đọc, khóa miền số đo theo công cụ đo, khóa kho và run id, cấm khóa/dòng lặp trong danh sách checksum, đối chiếu summary với manifest, kiểm hợp đồng `replay-result.json` với exit code, và từ chối `accepted` khác `false`. Số đo, ngưỡng P1, workflow và engine không đổi. Chi tiết mã lỗi ở `docs/operations/a0-qualification.md`.
- Thoát 0 của `track-record.mjs record|verify` chỉ nói record đã tạo/đọc lại nhất quán; trạng thái cổng đọc ở `qualification.json`.
- Giới hạn còn lại: bộ đọc không xác thực run với GitHub (offline). Kiểm tay bằng `gh run view` sau khi tải artifact. Run `50185726951` vẫn chỉ ứng với source `567d0b6a`; bộ đọc mới vẫn đọc nó là `tested` trên source đó và từ chối nó cho source khác.

### Cập nhật 18/12/2026 (lần review thứ hai): JSON chặt và kiểm khối

- Phiên điều phối chạy lại bộ đọc đã làm cứng và thấy năm biến thể vẫn `tested`: khóa trùng (`accepted:true` đứng trước `accepted:false` trong summary và trong handoff, `match:false` đứng trước `match:true` trong replay-result, `gripperM:10` đứng trước `gripperM` thật ở dòng đầu của trace) và `stateDigest` là mảng một phần tử chứa digest. Sáu biến thể R01–R06 đều tái hiện (R05, artifact gốc trên source `321fff31`, vốn đã bị từ chối đúng). Nguyên nhân gốc: `JSON.parse` giữ khóa cuối, và `HEX64.test` ép mảng thành chuỗi.
- Sửa: `scripts/strict-json.mjs` (khóa trùng ở mọi độ sâu, so sau khi giải mã escape; không dùng regex để dò cấu trúc), kiểm `typeof` chuỗi trước mọi regex digest, khóa lặp trong `host.txt`/`run.txt` bị từ chối, và `cld14Decision` kiểm toàn bộ khối trước khi suy ra trạng thái (run id/attempt, image id, `lock`, `recordC`, `accepted` lồng, mâu thuẫn replay/deviation). Chi tiết: `docs/operations/a0-qualification.md`.
- Phạm vi tác động (không phóng đại): khóa trùng và mảng digest lọt qua **đọc artifact** (`readCld14Evidence`) nên cũng lọt qua writer và `verify` khi artifact được đọc; chỉ kiểm khối trực tiếp lọt qua `cld14Decision` và `qualifyA2Structure` khi ai đó đưa khối tự dựng (một khối thiếu `lock` gây TypeError ở nhánh `tested`). `track-record verify` dựng lại khối từ bằng chứng nên không tin khối đã lưu. Không record A2 thật nào bị ảnh hưởng (chưa có record nào mang `cld14`).
- Giới hạn còn lại: bộ đọc chạy offline, không xác thực run với GitHub; `archiveSha256` trong handoff chỉ được kiểm là hex hợp lệ vì reader không có `image.tar`; image `linux/amd64` và `/app/runtime.mjs` bằng `artifactSha256` của pin phải kiểm tay trên tệp tar. Trace rỗng do lỗi ở tick 0 vẫn bị từ chối `CLD14_TRACE_TICKS`. **G-CLOUD7 trên source cuối của đợt này vẫn `not_run`** cho tới khi có một lượt native hợp lệ đúng source đó.

## Điểm dừng bàn giao

Người dùng cần xét các giới hạn phần mềm và quyết định việc ghi track record A2 đối với release A0. Các số trong hồ sơ bàn giao là kết quả mô phỏng. CLD14 và G-CLOUD7 có trạng thái `not_run`. Khi có lệnh dùng image x86-64 phù hợp, chép nguyên record thực thi của Mac vào container, dùng CLI dưới đây với thư mục đầu ra mới. Bắt đầu bằng bốn dung sai 0 để ghi sai khác. Nếu chọn ngưỡng sau khi xem số đo, ghi cả lần đầu, giá trị từng ngưỡng, lý do và thời điểm quyết định. Hardware, quyền push, triển khai và ký cần quyết định riêng.

```sh
node scripts/lab-armtask.mjs replay --record "$MAC_RECORD" --tolerance "$TOLERANCE_JSON" --out "$NEW_DIR"
```

File dung sai có bốn trường `qRad`, `dqRadS`, `gripperM`, `propM`. Các ID vật cầm, va chạm và mặt đỡ vẫn so chính xác. Runtime từ trước A2 cần pin schema có ba hợp đồng dạy trước khi triển khai theo lệnh. T11/T12 dùng schema đã có ở bản tích hợp 6b49f32a. Log kiểm pin và manifest ngoại vi ghi tuple của checkout sau commit tài liệu.

T0 xác định snapshot worker trả vận tốc và runner trả lỗi có mã. T5 giải quyết TQ-05 bằng cách nới tên chương trình và cho phép mảng job rỗng ở đúng hai scenario dạy. Các scenario cũ còn ràng buộc ban đầu. Đợt gộp ngày 08/12 sửa test double A0 thiếu `velocitiesRadS` tại `cfdf959d`. T11 dùng launcher mock ghép phiên cho WEB24. WEB25 chặn request tới runtime và thông báo hỏng hash khi thay byte của khối. TCH08 chỉ có giá trị khi `tch-unit` và G-JOINT1 của cùng lượt đo đều đạt.

Đường dẫn bằng chứng lịch sử trong workspace là `evidence-archive/dispatch-20261207/arm/t2-duration.log` và `evidence-archive/merge-local-20261208/arm-fix/README.md`. Manifest A1 giữ nguồn lịch sử `b8c842c13e3f9ecdd9402cdbe3fcd82962be409a`. Lệnh `pnpm exec tsx scripts/build-arm-cell-sample.mts --check` ở Lab đối chiếu byte layout, report và SHA ghi trong manifest. Chỉ manifest A2 và checksum của nó trong catalog cần cập nhật do sample Teach mang source pin.

## Kiểm tra sau lượt đo

Đối chứng bổ sung thay 0,0001 rad ở waypoint đầu của demo rồi seal lại tài liệu, giữ nguyên tên chương trình và runId. Bộ đọc ở source đo chấp nhận bộ điểm đã thay. Commit `c1005de1` chuyển bộ waypoint sang dạng chương trình của fixture và tính lại hash lệnh mà runner đã thực thi. Trên bản copy, bộ đọc chấp nhận tài liệu gốc, từ chối tài liệu seal lại với `A2_WEB23_JOB_PROGRAM_HASH`. Job hash thực thi là `14a68d4698a7554806dfdc24a6af83f001ea27a8899939d9b827c15eb644be06`. Các log `binding-red.log`, `binding-green.log`, `binding-unit-green.log` và `stage-reader-fixture.log` ghi kết quả này cùng việc kiểm lại gate ở bộ đọc track.

Bốn lệnh `pnpm contracts:check`, `pnpm typecheck`, `pnpm lint` và `pnpm build` đã qua ở bước đầu. Biên nhận trên tip giao nằm ở `final-static/`, `final-pin/` và `compare-pins.json`. Thêm tài liệu này làm đổi sourceCommit theo path. Hồ sơ giữ riêng tuple thực đo trong bảng đầu trang và pin giao trong các file biên nhận.
