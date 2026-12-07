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
| G-CLOUD7 | `not_run` | CLD14 |
| G-JOINT1 | `tested` | JNT01, JNT02, JNT03, JNT04 |

TCH08 lấy kết quả G-JOINT1 của chính thư mục này. JNT02 kiểm lại score của lần chạy ghép, gồm 2 ly, 2 lượt giao đạt, tick kết thúc 10844. G-CLOUD7 còn chờ phép chạy image x86-64.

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
