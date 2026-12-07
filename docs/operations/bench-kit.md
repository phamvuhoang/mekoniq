# Bàn thử servo: runbook cho người vận hành

Công cụ là `scripts/bench.mjs` (bench agent) và `scripts/record-bench.mjs` (ghép bản ghi). Spec: `robot/docs/2026-11-26-hardware-bench/02-bench-agent-spec.md` (§1, §6) và `04-contracts-and-evidence.md` (§2, §3, §7).

## 1. Công cụ là gì, không là gì

- Nó **cấp mô-men cho motor thật** khi bạn gõ mã cấp phép. Nó chỉ chạy các case đã đăng ký, trong giới hạn của hồ sơ bộ kit và dưới trần ghi cứng trong code. Không có lệnh chuyển động tự do, không có cổng mạng nhận lệnh.
- Nó **không phải chức năng an toàn**. Phần mềm dừng nhanh khi có lỗi hoặc khi bạn bấm phím, nhưng thứ bảo vệ người là nút dừng khẩn cắt nguồn động lực, độc lập với máy tính. Không case nào là thử nghiệm chức năng an toàn; `G-SAFE1` luôn `blocked_external`.
- Mọi điều bạn khai trong file phiên (nút dừng khẩn, kẹp motor, ai đấu nguồn) là **lời khai**. Phần mềm in lại để bạn đọc, kiểm hình dạng, nhưng không kiểm được nội dung.
- Bản ghi luôn `accepted:false`, `hardwareValidated:false`, `controlAuthority:false`. Chấp nhận là một sidecar `acceptance.json` do người ký viết, ràng với SHA-256 của `bench-record.json`. Công cụ không bao giờ viết sidecar đó.

## 2. Hôm nay chạy được gì

- **Chỉ slave giả** (`bus.backend: 'sim'`, kit `robotics/bench/fixtures/kit-sim-v1.json`). Kết quả mang nhãn `protocol_double`: nó kiểm giao thức, luồng phiên, từ chối và bằng chứng, **không nói gì về một drive thật**. Mọi gate phần cứng của bản ghi từ slave giả là `blocked_external`.
- Kit `soem` (bus EtherCAT thật) bị từ chối, exit 2: "the soem bus arrives with the first hardware session".
- Bộ conformance có đủ ba case chuyển động đầu tiên theo thứ tự cố định **KCF02 → KCF04 → KCF01** (K09, P8). Mọi case có mô-men khác đòi cả ba trong `requires`; thiếu một thì `not_run BENCH_ORDER_VIOLATION`, không gửi gì. KCF07b luôn là case cuối. KCF04, KCF01 và KCF09 hỏi người vận hành; trên slave giả câu trả lời và bàn tay trên nút dừng khẩn hay giắc STO được mô phỏng (§10). Trên phần cứng, mỗi tiến trình mới phải tự chạy đạt ba case đầu trước khi chuyển sang case có mô-men tiếp theo, kể cả khi dùng `--from` hoặc `--case`. Mỗi case trong ba case đầu cần mã riêng (P10, §6).

## 3. Chuẩn bị máy (làm ở buổi phần cứng đầu tiên, chưa làm)

Máy bàn thử: Ubuntu 24.04, checkout đúng commit của nhánh. Các bước dưới đây **chưa chạy và chưa kiểm**; lock `robotics/bench/requirements.lock` (P7, 2026-12-07) sinh từ `robotics/bench/requirements.in` (`pysoem==1.1.14`, `pyserial==3.5`) bằng `uv pip compile requirements.in --python-version 3.12 --python-platform x86_64-unknown-linux-gnu --generate-hashes -o requirements.lock`; phân giải giống hệt cho x86_64 và aarch64 Linux và aarch64 macOS; mới cài và import thử trên macOS arm64 / Python 3.12.12, **chưa cài trên Ubuntu 24.04**. Worker báo SHA-256 của file này (`lockDigest`) ở cả hai vai trò; CLI so với file và từ chối `BENCH_LOCK_CHANGED`.

- [ ] `python3.12 -m venv --copies .venv-bench && .venv-bench/bin/pip install --require-hashes --no-deps -r robotics/bench/requirements.lock`
- [ ] `sudo setcap cap_net_raw,cap_net_admin,cap_sys_nice+ep "$(readlink -f .venv-bench/bin/python3)"` (quyền trên bản python của venv, không trên python hệ thống)
- [ ] Card mạng EtherCAT **không nhận IP** (tắt DHCP và IPv6 cho card đó).
- [ ] Người vận hành thuộc nhóm `dialout` (cổng nối tiếp của LiDAR và IMU).
- [ ] Luật udev đặt `latency_timer` của bộ chuyển FTDI về 1 (mặc định 16 ms).
- [ ] `node scripts/bench.mjs doctor --kit <kit>.json`: exit 0. Mục nào chưa đạt thì sửa máy, không sửa code. Lưu output.
- [x] `KCF04` và `KCF01` có trong bộ case và thứ tự đầy đủ KCF02 → KCF04 → KCF01 được phần mềm giữ cho mọi case có mô-men khác (K09, trên slave giả). Trước buổi có mô-men đầu tiên trên phần cứng vẫn cần diễn tập P11 tại bàn.
- [ ] Tắt nguồn động lực trong buổi cảm biến. Lệnh `sensors` chỉ khởi động worker cảm biến; đã diễn tập offline với luồng byte mẫu. Thu dữ liệu từ cổng thật cần backend serial và người vận hành.

`doctor` in một dòng JSON `{id, ok, detail}` cho mỗi mục: `node` (24), `python` (`BENCH_PYTHON` hoặc `python3`, ≥ 3.9), `worker` (worker trả lời `describe` trên kit giả), `venv` (`.venv-bench`; thiếu là bình thường trước buổi phần cứng đầu), và với kit `soem`: `nic`, `cap_net_raw`, `serial_ports`, `ftdi_latency`, `kernel` (chỉ ghi lại phiên bản và PREEMPT_RT; kernel thời gian thực chỉ bật khi số đo jitter đòi). Trên Mac các mục chỉ có ở Linux báo `ok:false`, `linux only`.

Giá trị khởi điểm, **chốt lại ở buổi phần cứng đầu** khi biết motor và drive: trần 30 rad/s và 30 % mô-men định mức (đổi trần là đổi code có review, không có cờ), chu kỳ bus 4 ms, chế độ `csv`.

## 4. Kiểm tra an toàn trước mỗi buổi có mô-men

Theo thứ tự một người đi quanh bàn:

- [ ] Aptomat trên nguồn chính; drive và motor nối đất.
- [ ] Nguồn DC: nguồn động lực và nguồn logic tách nhau; nút dừng khẩn cắt nhánh động lực. Nguồn chọn theo mục cấp nguồn và mục hãm tái sinh của manual đã ghim.
- [ ] Bộ kit 220 VAC: đấu nối do người có chuyên môn điện làm; file phiên khai `mainsQualified: true`. Thiếu thì `run` từ chối.
- [ ] Nút dừng khẩn cắt nguồn động lực của **cả hai** drive, độc lập với máy tính. Nên để nguồn logic vẫn sống khi bấm (drive ở lại trên bus, báo trạng thái). Nếu nút cắt cả nguồn logic thì KCF01 không quan sát được thời gian về nghỉ: case chỉ `tested` (lý do `REST_NOT_OBSERVABLE_LOGIC_POWER_CUT`, không có `estopToRestMs`) khi bạn trả lời "đã dừng" cho câu hỏi xác nhận bằng mắt, và bus ghi đủ phản hồi của cả hai trục trong ít nhất 100 nhịp sau khi nhả nút. Nếu một trục quay lại, case là `failed AUTO_RESTART_OBSERVED`, kể cả khi bạn đã thấy hai bánh dừng trước đó. Slave không trở lại thì chuỗi dừng không xác nhận được tầng công suất tắt và case là `failed BENCH_STOP_INCOMPLETE`. Đã thử nút hôm nay.
- [ ] Motor kẹp chặt xuống bàn. Trục trần, hoặc một đĩa nhẹ có vạch dấu. Không có gì vướng vào trục: dây, dụng cụ, tay áo.
- [ ] Một người ngồi ở bàn phím, tay với tới nút dừng khẩn. Buổi enable đầu tiên có thêm một người quan sát.
- [ ] Đọc các mục manual liệt kê trong `readManualSections` của file phiên.

Phần mềm tự giữ: `identify` chạy worker chỉ đọc; `run` đòi phần nhận dạng sạch của đúng các số serial đang nối; giới hạn mô-men và tốc độ được ghi vào drive rồi đọc lại trước OP; mã bốn chữ số riêng cho từng case chuyển động đầu trên phần cứng (§6); ngoài lúc đang có câu hỏi, phím bất kỳ gửi dừng nhanh rồi tắt enable (khi đang có câu hỏi, phím đi vào câu trả lời và chỉ Ctrl-C dừng); sau một case trượt, lỗi, dừng nhanh, dừng khẩn hay mất worker thì bộ case dừng và không tự chạy lại.

## 5. File phiên

`--session FILE` là bắt buộc cho `identify`, `run`, `sensors`. Mỗi buổi một file mới, sửa từ mẫu này (`BenchSessionV1`, schema `robotics/bench/schemas/bench-session-v1.schema.json`):

```json
{
  "schemaVersion": 1,
  "documentType": "bench-session",
  "operator": "Tên người ngồi ở bàn phím",
  "observer": "Tên người quan sát, hoặc null",
  "location": "Nơi đặt bàn thử",
  "startedAt": "2026-12-01T09:00:00+07:00",
  "declarations": {
    "estopCutsMotorPower": true,
    "estopTestedToday": true,
    "motorsClamped": true,
    "shaftLoad": "bare",
    "powerWiredBy": "Tên người đấu nguồn động lực",
    "mainsQualified": null,
    "readManualSections": ["mục cấp nguồn", "mục an toàn"]
  },
  "instruments": [{"id": "marker-1", "kind": "marker", "note": "vạch sơn trên trục"}]
}
```

| Trường | Ý nghĩa |
|---|---|
| `operator`, `observer`, `location`, `startedAt` | Ai, ở đâu, lúc nào. `observer` là `null` khi không có người quan sát |
| `estopCutsMotorPower` | Nút dừng khẩn cắt nguồn động lực. `false` thì `run` từ chối (`SESSION_ESTOP_REQUIRED`) |
| `estopTestedToday` | Đã bấm thử nút hôm nay |
| `motorsClamped` | Motor kẹp chặt. `false` thì `run` từ chối (`SESSION_CLAMP_REQUIRED`) |
| `shaftLoad` | `bare` (trục trần) hoặc `marker_disc` (đĩa nhẹ có vạch). Trong B1 không gắn tải |
| `powerWiredBy` | Người đấu nguồn động lực. Rỗng thì `run` từ chối (`SESSION_POWER_OWNER_REQUIRED`) |
| `mainsQualified` | `null` với DC. Bộ kit `ac_mains` cần `true` (`SESSION_MAINS_QUALIFICATION_REQUIRED`) |
| `readManualSections` | Các mục manual đã đọc trước buổi |
| `instruments` | Dụng cụ đo (`tape`, `marker`, `multimeter`, `other`); id của chúng vào lời chứng của dữ liệu đo |

File phiên được chép vào phần kết quả. Policy (`--policy FILE`, file có hash, khóa trước buổi đo) cũng do bạn chỉ định, không có đường dẫn mặc định; không nới ngưỡng sau khi thấy case trượt.

## 6. Thứ tự các buổi

Mỗi lệnh ghi một **phần** vào `--out`, ngoài mọi repository (ví dụ `~/bench-runs/2026-12-01/identity`). Thư mục đã có thì bị từ chối, trừ `run --from`.

```sh
K="--kit <kit>.json --policy <policy>.json --session <session>.json"
node scripts/bench.mjs identify $K --out ~/bench-runs/D/identity                       # chỉ đọc, không bao giờ enable
node scripts/bench.mjs run $K --identity ~/bench-runs/D/identity --suite conformance --out ~/bench-runs/D/conformance
node scripts/bench.mjs run $K --identity ~/bench-runs/D/identity --suite measure --out ~/bench-runs/D/measure
node scripts/bench.mjs sensors $K --out ~/bench-runs/D/sensors
node scripts/record-bench.mjs --identity ~/bench-runs/D/identity --conformance ~/bench-runs/D/conformance \
  [--measure …] [--sensors …] --out ~/bench-runs/D/record --candidate-id bench-D-01
node scripts/bench.mjs verify --record ~/bench-runs/D/record                            # exit 0 khi đọc lại không có issue
```

- `identify` (buổi 1) chạy worker chỉ đọc: quét bus, đọc định danh, serial, firmware, các object mà hồ sơ dựa vào, ánh xạ PDO lúc khởi động, 6502h; chấm KID02–KID05. Một lần đọc bị drive từ chối (SDO abort), kể cả số lượng hay một phần tử của bảng PDO, được ghi vào `readErrors` của đúng slave và object; các dữ kiện khác vẫn giữ, case liên quan trượt kèm lý do (`PDO_SNAPSHOT_MISSING <trục> <object> (…)`), `run` từ chối vì phần nhận dạng không sạch. Kit có thiết kế điện thì `identify` biên dịch đúng file thiết kế đã kiểm digest và ghi các hàng checklist R5 còn `unverified` vào phần nhận dạng; bản ghi đóng từng hàng theo quan sát của đúng thiết bị đó (KID02 cho firmware), hàng chưa có quan sát là `not_measured`. Mâu thuẫn giữa thiết bị và tài liệu dừng buổi enable cho tới khi hồ sơ có revision mới.
- Khi nhà sản xuất ghi cấu hình watchdog ở một SDO, thêm `axes[].watchdogRead` với địa chỉ `object` và `source` trỏ tới trang manual của đúng revision. KID03 ghi giá trị thô đọc được theo từng trục. Đối chiếu đơn vị với manual. Trace nhận dạng còn giữ statusword 6041h và mã lỗi 603Fh lúc quét, trước khi cấu hình drive.
- `run` đọc lại file phiên, kiểm lời khai, đòi phần nhận dạng **sạch** (KID02–KID05 đều `tested`, không thì `BENCH_IDENTITY_NOT_CLEAN` kèm danh sách, không worker nào chạy), quét bus và so serial từng vị trí với phần nhận dạng, rồi mới cấu hình và sang OP. Trên phần cứng, nhập mã bốn chữ số mới ở đầu từng case KCF02, KCF04 và KCF01. Mỗi mã hết hiệu lực khi case đó kết thúc. Nếu còn case có mô-men, nhập một mã nữa cho cả nhóm còn lại. Các case trong nhóm nối tiếp ngay sau nhau. Trên slave giả, một mã cấp phép cho cả lần chạy. Giữ tay ở nút dừng khẩn suốt cả lần chạy. Với `policy-v1.json`, kịch bản các case tuân thủ dài tối đa 42 457 nhịp 20 ms (khoảng 14 phút, trong đó KCF10 chạy bền 30 100 nhịp và KCF04 tối đa 9 600 nhịp cho 10 vòng ở tốc độ bò, thường ngắn hơn vì case kết thúc khi đủ vòng); `--suite measure` tối đa 23 237 nhịp (khoảng 7 phút 45 giây, gồm ba case chuyển động đầu chạy lại). Đó là cận trên của nhịp có kịch bản, chưa tính chuỗi dừng và lúc chờ câu trả lời; thời gian thật thay đổi. Câu hỏi giữa case (ví dụ độ lệch vạch dấu) trả lời ở cùng bàn phím; trong lúc chờ, trục được giữ ở lệnh cuối hoặc đã tắt, tùy câu hỏi.
- Thứ tự cố định **KCF02 → KCF04 → KCF01**, cả ba đạt trước mọi case khác trong cùng buổi (`requires` của từng case; không có cờ bỏ qua thứ tự). KCF02 enable khi đứng yên (không có chuyển động nào trước khi biết drive vào và ra enable đúng). KCF04 là chuyển động đầu tiên: bò ở `creepSpeedRadS` tới khi bộ mã hóa báo đủ `revolutionCheck.revolutions` vòng, dừng, tắt, rồi hỏi độ lệch vạch dấu của từng trục; trong 50 nhịp đầu, vận tốc tính từ sai phân vị trí lớn hơn 3 × tốc độ bò (hệ số đơn vị sai) thì dừng nhanh ngay, `failed UNIT_GUARD_TRIPPED`, không hỏi gì; trục chưa tiến chút nào sau 50 nhịp là `DIRECTION_MISMATCH`; trung bình sai phân vị trí lệch vận tốc drive báo quá `velocityUnitTolerance` là `VELOCITY_UNIT_MISMATCH`. KCF01 quay 2 rad/s, hỏi "bấm nút dừng khẩn"; trong lúc chờ trục giữ lệnh cuối; khi drive rời Operation enabled thì không gửi enable nữa; sau tối đa 5 s hỏi "nhả nút", quan sát 2 s (không gì quay, không enable nào), xóa lỗi bằng hai cạnh lên của faultReset, rồi hỏi xác nhận bằng mắt. Không thấy nút được bấm trong 5 s là `failed ESTOP_NOT_OBSERVED` (dừng nhanh); bánh quay lại sau khi nhả là `AUTO_RESTART_OBSERVED`. KCF09 (chỉ quan sát, bỏ được): enable đứng yên, hỏi rút giắc STO; trả lời "bỏ qua" là `not_run operator_skipped`; rút thì ghi mã lỗi drive báo (`stoErrorCode:<trục>`), cắm lại thì xóa lỗi. KCF01 và KCF09 ghi lại điều quan sát được; chúng không phải thử nghiệm của một chức năng an toàn. Buổi đo là một buổi mới (drive đã tắt nguồn, thiết lập tạm đã ghi lại), nên `--suite measure` chạy lại KCF02, KCF04, KCF01 trước các case đo; chúng nằm trong phần `measure`. Khi một case có mặt ở nhiều phần, bản ghi lấy trạng thái tệ nhất (`failed` > `not_run` > `unsupported_by_device` > `tested`).
- Trước khi gửi gì: một object case cần đọc mà lúc quét không đọc được trên mọi trục là `not_run OBJECT_NOT_READ <object>` (KCF05 cần 605Ah); KCF03 có hình thang gia tốc vượt `limits.maxAccelRadS2` của kit là `not_run TRAPEZOID_ACCEL_ABOVE_LIMIT`. Trong lúc một câu hỏi đang mở, mọi phép kiểm từng nhịp vẫn chạy: nhịp trễ (`HOST_TICK_LATE`), lỗi drive không chủ ý (`UNEXPECTED_FAULT`), phím dừng (`OPERATOR_ABORT`), không trả lời trong 60 s (`PROMPT_TIMEOUT`), câu trả lời lỗi (`CASE_SCRIPT_ERROR`); câu hỏi sau chuyển động cũng vậy, trục đã tắt và không được enable lại.
- `sensors`: chỉ mở worker cảm biến ở chế độ chỉ đọc. Worker tự kiểm digest của bộ kit trước khi mở nguồn dữ liệu. Phần cảm biến ghi worker cảm biến và danh sách drive rỗng. Khi ráp, phần này vẫn phải cùng kit, byte kit, policy, máy, bản mã nguồn và lock với phần nhận dạng. Các phần cũ từng đọc bus vẫn được đối chiếu serial. Các tham số phân tích nằm trong `sensorAnalysis` của policy.
- Trong `run`, **một case trượt là bộ dừng**, dù lý do do bộ chạy hay do phép chấm của case: như §7. `not_run` và `unsupported_by_device` không dừng bộ; `requires` của case sau tự quyết.
- `measure` ghi bộ dữ liệu hiệu chuẩn vào `<out>/calibration/` khi có ít nhất một trial của KMS01 `tested`. Nhãn do phần mềm suy ra từ worker đã chạy: `synthetic` trên slave giả, `measured` trên bus thật (lời chứng lấy từ file phiên). Xuất bộ dữ liệu mà lỗi thì exit 1 với mã lỗi, không có gì dưới `calibration/`.
- Mỗi case được ghi xuống đĩa ngay khi nó kết thúc (ghi vào `cases/.<id>.partial`, đọc lại, rồi đổi tên thành `cases/<id>`), sau đó trace được giải phóng khỏi bộ nhớ. **`manifest.json` của phần chỉ được ghi khi bộ kết thúc**, kể cả sau từ chối, dừng, mất worker hay lỗi đã bắt. Tiến trình CLI bị giết hẳn (`kill -9`, máy mất điện) để lại phần **không có manifest**: các case đã xong vẫn đọc được, case đang chạy không để lại gì (cùng lắm là một thư mục `.partial`, không bao giờ được tính). Phần này không ráp thành record (`PART_MANIFEST_MISMATCH`); chạy tiếp nó bằng `--from` (bước 2 dưới đây). Muốn dừng thì bấm một phím hoặc Ctrl-C **một lần** rồi chờ dòng `… part written`.
- `record-bench` không chạy lại bộ test nào: nó tính lại verdict của từng case từ trace đã lưu, rồi đọc lại bản ghi vừa viết; có issue thì xóa output.
- Bản ghi được ghép **ngoài repository** (`record-bench` từ chối `--out` trong repo). Sau đó JSON cấp trên của nó được chép tay vào `docs/implementation/evidence/bench/<candidate>/`; trace thô ở `evidence-archive/`, ngoài Git.

## 7. Khi bộ case dừng

Sau một case trượt, một lỗi, dừng nhanh, phím bấm, dừng khẩn hay mất worker, `run` dừng ngay: không case nào sau đó bắt đầu, chúng ghi `not_run SUITE_STOPPED_AFTER_<id case đã dừng>` (lý do của case đó ghi bên cạnh trong trace), phần vẫn được ghi, exit 1. Tín hiệu SIGINT/SIGTERM thứ hai trong lúc đang dừng bị bỏ qua (in "stopping; wait"): chờ worker dừng xong. Công cụ không tự cấp phép lại. Nó in case dừng và lệnh chạy tiếp:

1. Tìm nguyên nhân trên bàn trước (đọc lý do, xem drive, xem dây).
2. Chạy tiếp trong cùng phần: `run … --out <cùng thư mục> --from <case đã dừng>`. Các case trước đó phải `tested` trong phần đã lưu, không thì `FROM_EARLIER_NOT_TESTED`. Phần đã lưu, phần nhận dạng và bus lúc này phải cùng các số serial ở từng vị trí, không thì `BENCH_IDENTITY_CHANGED` và phần đã lưu giữ nguyên. `--session` phải là **đúng file phiên** đã chạy các case trong phần (so nội dung với `session.json` của phần), không thì `BENCH_SESSION_CHANGED`, không worker nào chạy, phần giữ nguyên: buổi mới (ngày khác, người vận hành khác, tải trục khác) là phần mới. Trên phần cứng, công cụ chạy lại các case đầu cần cho case đã chọn. Ví dụ, `--from KCF05` chạy KCF02, KCF04, KCF01 rồi đến KCF05 và phần còn lại của bộ. Trace mới thay cho trace cũ của ba case đầu. `--case KCF03` ở thư mục mới chạy ba case đầu rồi riêng KCF03. Trên slave giả, `--from` tiếp tục ngay ở case đã chọn. Case cũ chỉ được giữ trên đúng định danh nó đã chạy: commit source, trạng thái cây, máy, byte file kit, lock, và từng worker theo vai trò (protocol, version, backend, Python, pysoem). Lệch thì `BENCH_PROVENANCE_CHANGED`, trước configure/start, phần đã lưu giữ nguyên từng byte. Phần không có manifest (CLI bị giết giữa chừng) cũng chạy tiếp được: công cụ in `… has no manifest: an interrupted session`, giữ đúng các case đã xong (mỗi trace kiểm theo hash các chunk của nó), cùng các phép so ở trên. Lượt `--from` ghi thẳng vào phần đó, không dựng thư mục bên cạnh: trước case đầu tiên nó gỡ `manifest.json`, bỏ trace của tất cả case sắp chạy (kể cả các case đầu lặp lại trên phần cứng) và giữ nguyên từng byte các case còn lại. Bị từ chối trước case đầu thì phần giữ nguyên từng byte. Bị giết ở bất kỳ lúc nào, kể cả sau case cuối khi manifest chưa ghi, thì phần lại là phần không có manifest và `--from` chạy tiếp được, với cùng `--out`, từ case đầu tiên chưa có.

## 8. Chuyển động bất ngờ, mùi khét, tiếng lạ, nút dừng khẩn không cắt mô-men

Dừng tất cả: bấm nút dừng khẩn, ngắt aptomat nếu nút không cắt được. Đây không còn là việc của phần mềm. Không chạy lại, không `--from`, không sửa code để đi tiếp. Ghi lại điều đã thấy, giữ nguyên phần kết quả, kiểm phần cứng (đấu dây, nguồn, nút dừng khẩn) với người đấu nguồn. Nút dừng khẩn không cắt mô-men nghĩa là bàn thử không đạt điều kiện vào của §4 cho tới khi sửa xong và thử lại.

## 9. Mã từ chối

Exit 0: mọi case `tested`. Exit 1: bị từ chối hoặc thất bại lúc chạy, kể cả các từ chối của `run` trước khi worker chạy (lời khai, nhận dạng, `--from`) và worker không đóng được. Exit 2: dùng sai lệnh (tùy chọn; `BENCH_PYTHON` không phải đường dẫn tuyệt đối; file kit, policy, phiên hoặc file câu trả lời test không đọc được hay sai; `--bus`; `--out`).

| Mã | Ý nghĩa | Việc phải làm |
|---|---|---|
| `MISSING_OPTION`, `INVALID_OPTION` | Thiếu tùy chọn bắt buộc, hoặc tùy chọn không có (không có `--yes`, `--force`, `--no-arm`, `--skip-identity`) | Sửa dòng lệnh |
| `BENCH_KIT_INVALID`, `BENCH_POLICY_INVALID`, `BENCH_SESSION_INVALID` | File không đúng schema hoặc digest không khớp. Với kit, gồm cả một tham số `channel` ngoài cận: `watchdogTicks` 2–10 nhịp, `quickStopRestRadS` lớn hơn 0 và tối đa 0,5 rad/s, `quickStopHoldMs` 20–4000 ms, `wkcErrorCyclesToLoss` 1–200 chu kỳ và không quá `watchdogTicks × 20 ms` (`KIT_CHANNEL_WKC_AFTER_WATCHDOG`), `enableTimeoutTicks` 10–500 nhịp. Worker kiểm lại các cận này trước khi mở bus và thoát 2 | Sửa file; kit và policy phải niêm phong lại bằng revision mới |
| `BENCH_BUS_MISMATCH` | `--bus` khác `bus.backend` của kit | Bỏ `--bus` hoặc dùng đúng kit |
| `BENCH_BUS_UNAVAILABLE` | Kit `soem`: bus thật chưa có | Chờ buổi phần cứng đầu |
| `OUT_EXISTS` | Thư mục kết quả đã có | Chọn thư mục mới, hoặc `--from` để chạy tiếp |
| `OUT_MISSING` (exit 2) | `--from` mà `--out` chưa có: không có gì để chạy tiếp | Chạy không có `--from`, hoặc chỉ đúng thư mục của phần đã dừng |
| `OUTPUT_MUST_BE_OUTSIDE_REPOSITORIES` | `--out` nằm trong một repository | Ghi ra ngoài, ví dụ `~/bench-runs` |
| `SESSION_ESTOP_REQUIRED`, `SESSION_CLAMP_REQUIRED`, `SESSION_POWER_OWNER_REQUIRED`, `SESSION_MAINS_QUALIFICATION_REQUIRED`, `SESSION_SHAFT_LOAD_INVALID` | Lời khai không cho phép mô-men | Làm cho điều đó đúng trên bàn, rồi mới sửa file phiên |
| `SESSION_ESTOP_NOT_TESTED` | Lời khai: hôm nay chưa bấm thử nút dừng khẩn (`estopTestedToday` không phải `true`); không có mô-men | Bấm thử nút một lần, thấy nguồn motor tắt, rồi mới khai `true` |
| `BENCH_SESSION_CHANGED` | `--from` với file phiên khác `session.json` của phần đã lưu; không worker nào chạy, phần giữ nguyên | Chạy tiếp với đúng file phiên cũ; buổi mới thì chạy vào thư mục mới |
| `BENCH_PYTHON_NOT_ABSOLUTE` (exit 2) | `BENCH_PYTHON` là đường dẫn tương đối: worker chạy với thư mục làm việc `robotics/bench`, ở đó đường dẫn ấy không có | Đặt đường dẫn tuyệt đối (§10) |
| `BENCH_IDENTITY_CHANGED` | Một trong các phép so sau lệch: manifest của phần nhận dạng không khớp file của nó; digest kit của phần nhận dạng khác kit này; serial từng vị trí trên bus lúc quét khác phần nhận dạng; với `--from`, serial của phần đã lưu khác phần nhận dạng; worker: lúc `configure`, mã hãng, mã sản phẩm hoặc revision ở một vị trí khác `expect` của kit | Kiểm dây và thứ tự slave; thiết bị đã đổi thì chạy `identify` lại và dùng thư mục mới |
| `BENCH_KIT_CHANGED` | Worker đọc ra một kit khác kit mà CLI đã kiểm (file bị sửa giữa chừng). CLI truyền SHA-256 của đúng byte nó đã kiểm; công cụ và worker (cả role bus lẫn sensors) băm lại byte mình đọc trước khi mở bus hay cổng, nên chỉ đổi định dạng file mà digest giữ nguyên cũng bị từ chối | Không sửa file kit khi đang chạy; chạy lại |
| `BENCH_TEST_ANSWERS_INVALID` (exit 2) | File của `BENCH_TEST_ANSWERS` không đọc được hoặc không phải object JSON | Chỉ dùng trong test; bỏ biến này |
| `CASE_UNKNOWN` | Phần đã lưu (`--from`) có một case mà công cụ không biết | Không sửa tay phần kết quả; chạy vào thư mục mới |
| `WORKER_CLOSE_FAILED` | Worker không đóng được; phần vẫn được ghi trước | Kiểm còn tiến trình `bench_worker` không; xem drive |
| `calibration dataset export FAILED: <mã>` (`measure`) | Xuất bộ dữ liệu hiệu chuẩn lỗi (`SYNTHETIC_CANNOT_BE_MEASURED`, `CYCLE_CLOCK_MISMATCH`, `TRIAL_SHORT`, `VELOCITY_NOT_MAPPED`, `BACKEND_MISMATCH`, `CONFIG_DIGEST_MISMATCH`…) | Báo lỗi; phần đo vẫn dùng được, không có bộ dữ liệu |
| `BENCH_IDENTITY_NOT_CLEAN` | Một trong KID02–KID05 của phần nhận dạng không `tested` (danh sách kèm lý do) | Sửa hồ sơ bằng revision mới (hoặc tìm vì sao không đọc được), chạy `identify` lại |
| `FROM_EARLIER_NOT_TESTED` | `--from` mà các case trước chưa `tested` trong phần đã lưu | Chạy tiếp từ case đầu tiên chưa đạt |
| `PART_MANIFEST_MISMATCH`, `KIT_DIGEST_MISMATCH`, `POLICY_DIGEST_MISMATCH` | Phần đã lưu bị sửa, hoặc của kit hay policy khác | Không sửa tay phần kết quả; chạy vào thư mục mới |
| `BENCH_NOT_ARMED` | Không gõ đúng mã (ba lần), hoặc stdin không phải terminal | Chạy ở terminal của máy bàn thử, gõ mã hiện trên màn hình |
| `BENCH_PROMPT_UNAVAILABLE`, `PROMPT_TIMEOUT` | Case cần câu trả lời mà không có terminal, hoặc 60 s không trả lời | Chạy ở terminal; trả lời trong lúc trục được giữ |
| `OPERATOR_ABORT` | Bạn bấm phím (ngoài lúc đang có câu hỏi) hoặc Ctrl-C, hoặc tiến trình nhận SIGINT, SIGTERM, SIGHUP (phần vẫn được ghi) | Xem §7 |
| `UNEXPECTED_FAULT` | Drive báo lỗi ngoài kịch bản | Đọc mã lỗi của drive và manual; xem §7 |
| `HOST_TICK_LATE` | Case có mô-men: nhịp 20 ms trễ quá `tickLatenessMaxMs`. Case cảm biến vẫn ghi độ trễ của từng nhịp | Sửa máy (quyền ưu tiên, kernel, C-state); không nới policy |
| `BENCH_STOP_INCOMPLETE` | Chuỗi dừng không đưa mọi tầng công suất về tắt | Bấm nút dừng khẩn; kiểm drive trước khi làm gì khác |
| `CASE_SCRIPT_ERROR`, `CASE_EVALUATE_ERROR` | Lỗi trong code của case | Báo lỗi phần mềm; không chạy tiếp case đó |
| `WORKER_TIMEOUT`, `WORKER_LOST`, `SENSOR_WORKER_LOST` | Worker không trả lời hoặc đã thoát; không bao giờ được thay trong một lần chạy. Công cụ đóng stdin để worker tự chạy chuỗi dừng, chờ hết hạn `stop` (5 s) rồi mới diệt tiến trình | Kiểm máy và cáp; chạy lại bằng `--from` |
| `WORKER_BUS_FAILED` | Bus lỗi sau khi worker đã nhận một lệnh hợp lệ (mất frame, mất đồng bộ). Worker trả lời một lần, chạy chuỗi dừng rồi thoát; nếu chuỗi dừng cũng lỗi, dòng `stopped` cuối trên stderr ghi `error` và `finalWrite`, cho biết lần ghi 0x0000 cuối của từng trục có được xác nhận không | Bấm nút dừng khẩn nếu trục còn quay; kiểm cáp và drive trước khi chạy lại bằng `--from` |
| `BENCH_ORDER_VIOLATION` | Case chạy khi case nó đòi chưa đạt, hoặc lệnh worker sai thứ tự | Chạy theo thứ tự của bộ |
| `UNIT_GUARD_TRIPPED`, `DIRECTION_MISMATCH`, `VELOCITY_UNIT_MISMATCH` (KCF04) | Hệ số đơn vị hoặc chiều quay trong hồ sơ bộ kit không khớp drive | Dừng buổi; sửa `units` bằng một revision hồ sơ bộ kit rồi chạy lại từ KCF02 |
| `RELEASE_WATCH_SHORT`, `RELEASE_WATCH_UNOBSERVABLE` (KCF01) | Trace thiếu 100 nhịp sau khi nhả nút, hoặc sau khi mất nguồn logic, dữ liệu bus bị thiếu trong lúc quan sát | Kiểm nguồn logic và phản hồi của cả hai drive trước khi chạy lại |
| `ESTOP_NOT_OBSERVED`, `AUTO_RESTART_OBSERVED`, `ESTOP_STOP_NOT_CONFIRMED` (KCF01) | Không thấy nút được bấm trong 5 s; bánh quay lại sau khi nhả; nút cắt cả nguồn logic và bạn không xác nhận bánh đã dừng | Kiểm dây nút dừng khẩn trước khi chạy lại; không chạy case nào khác |
| `OBJECT_NOT_READ <object>`, `TRAPEZOID_ACCEL_ABOVE_LIMIT` | Lúc quét không đọc được object case cần; tín hiệu KCF03 vượt `limits.maxAccelRadS2` | Không gửi gì; kiểm hồ sơ drive và giới hạn của kit |
| `BENCH_SIM_ONLY`, `BENCH_SIM_EVENT_INVALID` | Op `simEvent` (bàn tay mô phỏng) tới một bus thật, hoặc sự kiện không hợp lệ | Chỉ xảy ra trong test |
| `BENCH_READ_ONLY` | Lệnh ghi hoặc enable trong phiên chỉ đọc | Đúng như thiết kế với `identify` |
| `BENCH_LIMIT_EXCEEDED` | Giới hạn của kit vượt trần, hoặc `sdoWrites` mâu thuẫn với giới hạn | Sửa hồ sơ bộ kit bằng revision mới |
| `BENCH_SDO_NOT_LISTED`, `BENCH_SDO_READBACK_MISMATCH`, `BENCH_PDO_MAP_REFUSED` | Ghi SDO ngoài danh sách, đọc lại khác giá trị ghi, drive từ chối ánh xạ PDO | Dừng; đối chiếu hồ sơ bộ kit với manual và ESI |
| `BENCH_SLAVE_COUNT` | Số slave trên bus khác số trục của kit | Kiểm dây, nguồn logic của từng drive |
| `BENCH_NOT_OPERATIONAL` | Drive không vào OP | Kiểm chu kỳ và kiểu đồng bộ theo ESI; không nới ngưỡng của drive |
| `BENCH_SYNC_LOST` (có từ buổi phần cứng đầu: bus thật; hôm nay công cụ chưa phát mã này) | Mất đồng bộ | Kiểm chu kỳ và kiểu đồng bộ theo ESI; không nới ngưỡng của drive |
| `BENCH_PORT_UNAVAILABLE` (có từ buổi phần cứng đầu: cổng nối tiếp thật; hôm nay công cụ chưa phát mã này) | Không mở được cổng nối tiếp của cảm biến | Kiểm cáp, nhóm `dialout`, `doctor` |
| `SENSORS_UNAVAILABLE` | Case cảm biến chạy không có worker cảm biến | Dùng `sensors` |
| `SUITE_STOPPED_AFTER_<id case>` | Case không chạy vì bộ đã dừng ở case đó (lý do ghi trong trace, `stoppedBy`) | Xem §7 |
| `SOURCE_DIRTY` (`record-bench`) | Cây source có thay đổi chưa commit | Commit hoặc bỏ thay đổi; bản ghi gắn với một commit |
| `BENCH_PROVENANCE_CHANGED` | `--from` trên commit, cây, máy, byte kit, lock hoặc worker khác với lúc chạy các case đã lưu; phần giữ nguyên | Chạy một phần mới vào thư mục mới |
| `ELECTRICAL_DESIGN_NOT_FOUND`, `ELECTRICAL_DESIGN_MISMATCH` | Kit nêu thiết kế điện không có trong catalog, khác revision/digest, không biên dịch ra đúng bundle; hoặc (`record-bench`, `verify`) hàng checklist, digest bundle hay id thiết bị trong phần nhận dạng không đúng như thiết kế đã ghim biên dịch ra (thiếu, thừa, sửa một hàng; bundle khác; thiết kế khác), kể cả phần ghi bằng bus worker 1.7.0 trở lên mà không có `electrical` và hàng nào. Chỉ phần không có provenance (trước P6) hoặc ghi bằng bus worker cũ hơn 1.7.0 mới được coi là dữ liệu trước khi có hàng checklist (chỉ ghi chú) | Sửa kit bằng revision mới; chạy lại `identify` |
| `INVALID_OPTION --candidate-id` (exit 2), `CANDIDATE_ID_INVALID` | Candidate id không phải tên đơn giản (chữ, số, `. _ -`, không bắt đầu bằng `. _ -`, tối đa 200 ký tự) | Đặt tên như `bench-D-01` |
| `SESSION_DECLARATION_MISSING`, `SERIAL_SET_MISMATCH`, `VERDICT_NOT_REPRODUCED`, `RECORD_READBACK_FAILED` (`record-bench`) | Phần thiếu lời khai, các phần không cùng bộ serial, kit hay policy, verdict không tính lại được, bản ghi đọc lại có issue | Không ghép các phần đó; chạy lại buổi thiếu |
| `CHECKSUM_MISMATCH`, `FILE_MISSING`, `FILE_UNEXPECTED` (`verify`) | File của bản ghi bị sửa, thiếu hoặc thừa | Bản ghi không dùng được; lấy lại từ archive |

## 10. Biến môi trường

- `BENCH_PYTHON`: interpreter của worker, **đường dẫn tuyệt đối** (worker chạy với thư mục làm việc `robotics/bench`; đường dẫn tương đối bị từ chối, `BENCH_PYTHON_NOT_ABSOLUTE`). Không đặt thì dùng `python3`. Trên máy bàn thử: `BENCH_PYTHON="$PWD/.venv-bench/bin/python"`, chạy từ gốc repo.
- `BENCH_TEST_ARMING=1` và `BENCH_TEST_ANSWERS=<file JSON promptId → câu trả lời, hoặc {answer, sim: [sự kiện simSlave]}>`: **chỉ cho test**. `sim` là bàn tay mô phỏng của người vận hành (ví dụ `estopPress`: `{"answer":"ok","sim":[{"do":"cut_power","logic":false}]}`, `estopRelease`: `restore_power`); các sự kiện tới slave giả bằng op `simEvent` ngay trước nhịp kế tiếp, op mà bus thật từ chối (`BENCH_SIM_ONLY`). Cả hai chỉ có tác dụng với kit slave giả; với kit `soem` công cụ bỏ qua và in ra là đã bỏ qua. Không đặt chúng trên máy bàn thử.
