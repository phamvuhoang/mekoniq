# S-CAD — Trạng thái ngày 04/12/2026

Nhánh `mfg/cad-intake`, tách từ `origin/main` `318a5cbf`. Chưa push, chưa merge, chưa pin lại, chưa deploy, chưa ai accepted.
Spec MKQ-ENG-SCAD-01, plan 04 (`robot/docs/2026-12-03-arm-amr-tracks/`). Task 0–8 đã chạy.

Lần chạy đầu dừng ở Task 3: `cadquery==2.8.0` đòi `cadquery-ocp<8.0,>=7.9.3.1`, nên cặp ghim cũ (`8.0.1.1.0`) không giải được. Người dùng đổi plan và spec sang `7.9.3.1.1`; lỗi nguyên văn của lần đó nằm ở commit `5785b0bb`.

## Công cụ đo

`robotics/cad-intake/requirements.lock` (sinh bằng `uv pip compile requirements.in --python-version 3.11 --universal --generate-hashes`, cài bằng `--require-hashes --no-deps`). `.venv-cad` trên Mac arm64, Python 3.11.15, in ra **cadquery 2.8.0, cadquery-ocp 7.9.3.1.1** (cadquery-ocp-proxy 7.9.3.1.1, `OCP.__version__` 7.9.3.1). Lock kéo theo cả tập mà CadQuery khai (vtk, trame, numba, scipy, …).

## Case và gate

| Case | Trạng thái | Chứng minh bằng |
|---|---|---|
| CIN01 | `tested` | `tests/unit/cad-manifest.test.ts`; trên gói PoC: `cad-poc.test.ts` ("CIN01 on the PoC") |
| CIN02 | `tested` | `cad-import.test.ts`, `cad-import-cli.test.ts` |
| CIN03 | `tested` trên Mac | pytest của công cụ 15/15 với CadQuery thật, gồm đo hai STEP đã commit và so từng trường với `measures/` đã commit (job CI chạy đúng test này trên Linux); `cad-measure.test.ts`, `cad-measure-cli.test.ts`; `cad-poc.test.ts` (ba test CIN03, gồm đo lại hai STEP đã commit và so byte); `cad-intake-tool.test.ts` (trình thông dịch không có nhân thì `blocked`). Các test cần `.venv-cad` bị bỏ qua ở nơi không có venv |
| CIN04 | `tested` | `cad-package-rules.test.ts` (bốn luật, thuận và nghịch); `cad-poc.test.ts` (gói PoC vẫn `manufacturable:false`) |
| CIN05, load profile | `tested`, chỉ kích thước bao | Test "the X and Y extents of the measured tray box are those of the load profile polygon": chiều X và Y của hộp bao đo từ STEP bằng kích thước bao của đa giác khay ±0,2 × ±0,23 m (`serve-tray-v1/cup-triple.json`) trong 0,01 mm. Góc bo R20 của khay và vị trí gốc (`bboxMinMm`) không được so |
| CIN05, giao diện bàn giao | **`not_run`** | `robotics/simulation-mujoco/fixtures/arm-cell-v1/handoff-interface.json` chưa có (X0, plan 01). Test đã viết, bị bỏ qua khi thiếu file, và tự chạy khi file có |
| CIN06 | `tested` | `cad-package-rules.test.ts` (gói tham chiếu chỉ khác dòng mới của `drift.md` và hai file hash theo nó); `cad-poc.test.ts` (giá đỡ đổi EBOM đúng một dòng, số lượng 1; kế hoạch MBOM tham chiếu bị từ chối với cây PoC) |
| P1 khay, P2 giá đỡ | đã làm | `robotics/manufacturing/fixtures/serve-cad-poc-v1/` |
| P3 hộp điện | `not_run` | Điều kiện spec §8.4 chưa có: chưa tài liệu ghim nào cho kích thước servo drive |
| Thử SOMA | `not_run` | [`soma-trial.md`](soma-trial.md) |

| Gate | Trạng thái |
|---|---|
| `G-CIN1` | CIN01–CIN06 đã chạy tay trên Mac này, trừ phần giao diện bàn giao của CIN05. Không có recorder, không có record; **chưa đóng, chưa accepted** |
| `G-MFG-CAD` (R7.1) | `blocked_external`: cây CAD thật của Serve; S-CAD không đóng nó |
| `G-CIN-EXT` | `blocked_external`: một kỹ sư mở STEP của PoC trong công cụ CAD không dùng OpenCASCADE và đo lại |

## Kiểm cuối (Task 8)

- Task 8: `pnpm typecheck`, `pnpm lint`, `pnpm build`: exit 0 (sau commit `a1206004`, sửa hai lỗi type, ba lỗi lint và một chỉ thị `ts-expect-error` thừa của nhánh).
- Sau `bdfd2833`: mọi `tests/unit/cad-*` và `manufacturing-*` 18 file, 203 đạt, 1 bỏ qua (phần giao diện bàn giao của CIN05); pytest của `robotics/cad-intake` 13/13; `pnpm typecheck` và `pnpm lint` exit 0 (`pnpm build` chạy ở Task 8, trước các sửa theo soát). Không `__pycache__`, không `.pytest_cache` dưới `robotics/`.
- Toàn bộ `pnpm test:unit` trên `bdfd2833` (sau khi sửa theo soát, 04/12): 241 file, 239 đạt; 2869 test đạt, 1 hỏng, 10 bỏ qua. Hai file không đạt là `web-replay-capture` và `cell-campaign-actual-reader`, đều dừng với `RETAINED_INPUTS_NOT_CONFIGURED` (cần kho bằng chứng giữ ngoài Git). Worktree chỉ có `.venv-cad`, nên lượt này mượn trình thông dịch của venv đã có ở worktree `arm-a1` qua liên kết tạm (gỡ sau khi chạy, không cài thêm gói); lượt đầu không có chúng hỏng 72 test ở 6 file. `test:integration`, `test:contracts`, `test:adapters` không chạy.
- Sau vòng sửa nhỏ trước khi push (04/12): pytest của `robotics/cad-intake` 15/15 (test so số đo đã thử đỏ bằng cách đổi một chữ số trong bản đo giá đỡ rồi khôi phục); `tests/unit/cad-*` và `manufacturing-*` 18 file, 203 đạt, 1 bỏ qua; `pnpm typecheck`, `pnpm lint`, `pnpm build` exit 0. Toàn bộ `pnpm test:unit` không chạy lại.
- Biên so với `origin/main`: không diff ở `packages/contracts/schemas`, `packages/lab-runtime/src/v2`, `deploy`, `apps/lab`, `robotics/simulation-mujoco`, `robotics/catalog`, `cad-tree-v1.schema.json`, `serve-cad-ref-v1.json`, `serve-mbom-hw-b-ref-v1.json`.

## Soát cả nhánh

Một agent soát `318a5cbf..10999d2e`: 1 Critical, 3 Important, 9 Minor. Bốn lỗi đầu đã sửa, mỗi lỗi có test đỏ trước:

| Lỗi | Nay |
|---|---|
| Chi tiết `make` khai `parameters: []` không còn dòng giả định nào | Một dòng `CAD_PARAMETER_ASSUMED` "no parameter declared" |
| Hai nửa mặt trụ ở hai độ cao khác nhau bị cộng thành một lỗ | Góc chỉ cộng giữa các mặt cùng độ cao; phần không đủ vòng vào `partialCylinders`. Mặt đã bị gộp vẫn là giới hạn (README của công cụ) |
| Một `partNumber` + `revision` đặt tên hai file trong một cây | `import-cad` từ chối `CAD_REVISION_REUSED` |
| `measure` đóng dấu hash của lock dù trình thông dịch nào đo | Từ chối `CAD_TOOL_LOCK_MISMATCH` khi phiên bản không đúng cặp lock ghim |

Minor để hoãn (ledger của nhánh): `check`/`build --files` (mã R7.1) đi theo symlink ra ngoài thư mục; `declared.holes[].axis` bằng `[0,0,0]` lọt phép so trục; hơn 64 manifest hoặc bản đo thì ném lỗi thay vì từ chối; `--cad-measure`, `--cad-policy`, nguồn tham số được đọc không kiểm cỡ; STEP được băm trước khi tiến trình con đọc; `modelledMassKg` chưa có chỗ gọi; thiếu test symlink cho nguồn tham số và manifest quá cỡ ở `import-cad`/`seal-manifest`; `inputs/cad/context.json` lặp `manifest.inputs.cad`.

## Hai chi tiết thử

| | P1 khay | P2 giá đỡ LD19 |
|---|---|---|
| STEP | 51 110 byte | 44 020 byte |
| Thời gian `measure` (cả khởi động Node và nạp CadQuery) | 3,08 s | 3,05 s |
| Hộp bao (mm) | 400 × 460 × 3 | 60 × 60 × 3 |
| Thể tích (mm³) | 550779,059 | 10645,669 |
| Lỗ đo được | 4 × Ø4,5 | 4 × Ø2,5, 2 × Ø4,5 |

Gói PoC: `manufacturable:false`, 38 blocker (gói tham chiếu 25; khay mất một `FABRICATION_FILE_MISSING`, thêm 14 `CAD_PARAMETER_ASSUMED`): `NO_DOCUMENTED_OPTION` 14, `CAD_PARAMETER_ASSUMED` 14, `CANDIDATE_READINESS_OPEN` 6, `FABRICATION_FILE_MISSING` 2, `CAD_TREE_REFERENCE` 1, `KNOWN_GAP` 1. Mọi tham số của hai chi tiết là `assumed`.

**Sổ tay LD19** (bản ghim V2.3, sha256 `a21792ea…c7c78`, hash khớp, lưu ngoài repo): không có bản vẽ lắp ghi kích thước, nên khoảng cách lỗ 30 mm và đường kính 2,5 mm là số tạm (`assumed`, `source:null`). Hình nhìn từ trên ở trang 12 vẽ **ba** tai bắt vít, không phải bốn lỗ trên lưới vuông của giá đỡ P2. Giá đỡ này chỉ thử đường nhập; **không được coi là lắp vừa LD19**.

## Chính sách `cad-intake-policy-v1` — mọi dòng `assumed`, chờ người dùng xem

| Khóa | Giá trị | Lý do |
|---|---|---|
| `lengthToleranceMm` | 0,01 | Spec §5.3: nhỏ hơn dung sai gia công tấm thông thường một bậc, lớn hơn độ chính xác ghi STEP nhiều bậc |
| `volumeToleranceFraction` | 1e-4 | Ứng với khoảng 0,01 mm trên chiều 300 mm |
| `axisToleranceRad` | 1e-4 | Lệch 0,01 mm trên chiều dài lỗ 100 mm |
| `maxStepBytes` | 2097152 | Hai STEP thử là 51 và 44 KB; 2 MiB đủ cho một chi tiết tấm |
| `measureTimeoutS` | 60 | Trần cho file xấu; hai chi tiết thử đo trong khoảng 3 s |

## Mười ba lựa chọn của plan (spec để ngỏ)

| # | Lựa chọn |
|---|---|
| P1 | Một file bản đo cho mỗi file STEP, khóa bằng sha256 của STEP |
| P2 | Công cụ Python in số đo thô; lệnh `measure` của Node kiểm schema, thêm hash lock, seal và ghi file |
| P3 | `seal-manifest` điền mọi sha256 và digest vào bản nháp |
| P4 | Lỗ = các mặt trụ lõm cùng trục, cùng bán kính, phủ đủ 360°; trụ nổi không tính; chưa đủ vòng thì vào `partialCylinders` |
| P5 | Mỗi lỗ khai khớp đúng một lỗ đo (đường kính, trục, khoảng cách tới đường trục); số lỗ phải bằng nhau |
| P6 | Dung sai và trần như bảng trên |
| P7 | Nguồn của tham số không băm lại được thì tính như `assumed` (`source not verified`) |
| P8 | Bản đo của lock khác tính như chưa đo |
| P9 | Hai đầu vào mâu thuẫn, hoặc đầu vào không ứng với cây, thì từ chối build |
| P10 | Đầu vào CAD nằm ở khóa tùy chọn `inputs.cad` và dưới `inputs/cad/` |
| P11 | `DRIFT_CHECKS` thêm đúng một dòng `CAD_MEASURE_MISMATCH` |
| P12 | Hai chi tiết soạn theo đường 2 (CadQuery do agent viết, chạy tay) |
| P13 | P3 hộp điện `not_run` |

## Chỗ quyết thêm khi thực thi

- Schema manifest giới hạn `id` theo `^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$` vì `id` thành tên file trong gói; trần số chi tiết, tham số, lỗ nằm trong `CAD_LIMITS`, không trong schema.
- Nút mới được có cha là một nút mới khác của cùng manifest (đã được người dùng xác nhận và ghim bằng test).
- Hai mặt trụ lõm đồng trục cách nhau một khe dọc trục là hai lỗ. Quán tính làm tròn 1e-3.
- `measure` không có `--policy` thì dùng chính sách fixture. Hash của STEP lấy từ byte đọc ngay trước khi chạy tiến trình con. So lỗ ghép tham lam; không có `declared` là lệch.
- `CAD_MANIFEST_CONFLICT` so điều được khai về một file (nguồn, tham số, `declared`, vật liệu, quy trình), không so nút dùng nó; cũng ra khi hai manifest khác nhau cùng `id` và `revision`. `CAD_MANIFEST_INVALID` chạy cả `checkCadManifest`.
- `drift.md` ghi `không chạy / not run (no usable --cad-measure)` khi không bản đo nào được đem so.
- `verify` trả `CAD_CONTEXT_INVALID` cho `inputs/cad/context.json` sai dạng (mã plan không liệt kê).
- CIN06 so với sha256 ghim của ba file gói tham chiếu ở `origin/main`, không gọi `git show main:`.
- Gói PoC được build với hash của hai STEP; bước lắp thêm là `FA/01A`.
- Một test R7.1 thêm kỳ vọng, không test nào bị xóa: `manufacturing-package.test.ts`, "a checked file clears its blocker, an unchecked one does not".

## Giới hạn

- Số đo **không độc lập với nhân hình học**: CadQuery ghi và đọc STEP bằng cùng OpenCASCADE.
- Một bản đo JSON viết tay có digest đúng không bị phát hiện (cùng mức tin với `fileDigests` của R7.1). Test so byte chỉ bảo vệ hai bản đo của PoC, và chỉ ở máy có `.venv-cad`.
- **Job CI `cad-intake` chưa từng chạy** (chưa push). Chưa ai cài lock trên Linux; số đo trên Linux x86-64 chưa được so với Mac. Job đã có test so đúng bằng (bỏ `file`, `tool.lockSha256`, `digest`): lệch một chữ số cuối cũng làm job hỏng, và đó là một phát hiện cần xem, không phải để nới dung sai.
- Byte STEP không lặp lại khi chạy lại script (header có dấu thời gian).
- `modelledMassKg` có và có test, nhưng chưa lệnh nào in; hai chi tiết thử không khai vật liệu.
- Script CAD do người vẽ chạy tay; sản phẩm chỉ băm chúng.

## Để về `main`

- Cần lệnh của người dùng, và một commit pin riêng chỉ chạm `apps/lab` (commit nguồn đổi).
- Gói tham chiếu `serve-hw-b-ref-package` đã sinh lại (`drift.md`, `manifest.json`, `checksums.json`).
- `scripts/bootstrap-portable-simulation.mjs`: dòng `WORKERS` bị cả nhánh này (thêm `cad`) và `arm/a1-cell-analysis` (thêm `armkin`) sửa; **phải gộp tay**.
- `.github/workflows/ci.yml`: chỉ nhánh này sửa (thêm job `cad-intake`).
- Người soát đọc thấy `main` local đã có `arm-cell-v1/handoff-interface.json`: sau khi gộp, test giao diện bàn giao của CIN05 sẽ tự chạy, và dòng `not_run` ở trên phải cập nhật theo kết quả thật.
