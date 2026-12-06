# Trạng thái A1: phân tích cell tay máy (khả thi, chu kỳ, trang Lab)

**Plan:** `robot/docs/2026-12-03-arm-amr-tracks/plans/02-a1-arm-cell-analysis.md`. **Spec:** `04-arm-analysis-and-teach-spec.md`. Task 1–4 (oracle động học, G-KIN1) đã có trên `main` trước đợt này. Task 5–12 làm trên nhánh local `arm/a1-feasibility` (worktree `worktrees/arm-a1-feasibility`), bắt đầu từ `main` local `beeb4e43`.

**Nhánh chưa được gộp, chưa push và chưa deploy. Chưa có record tuyến, chưa có ai ký.** Mọi giá trị chính sách và bố trí đều là `assumed`. Record phát hành `a0-candidate-01` giữ nguyên, không sửa.

## Commit của đợt (trên `beeb4e43`)

| Commit | Nội dung |
|---|---|
| `91f9383b` | Task 5: schema `arm-cell-layout-v1` và `arm-feasibility-policy-v1`, admission, fixture `coffee-bar-cell-v1` |
| `81cf4768` | Task 6: tầm với, biên khớp, quét va chạm, chu kỳ, tải tĩnh (`analyseCell`) |
| `7cf90d69` | Task 7: `arm-cell-feasibility-report-v1`, so sánh với một run `MJ-ARM-PP01` |
| `e86e06b4` | Sửa lint của test Task 5–7 |
| `611f43f8` | Task 8: route `POST /lab/v2/arm-cell/feasibility`, capability `arm_cell_feasibility_v1`, CLI `lab-arm.mjs check / feasibility / verify --report` |
| `fe20c895` | Pin `611f43f8` (chỉ chạm `apps/lab`) |
| `d20c79ac` | Task 9: trang **Cell tay máy** (`#arm-cell`) |
| `d027876a` | Task 10: mẫu tĩnh `samples/arm-cell-report` và bản in |
| `0f364d59` | Task 11: bảng qualification A1, `stageSuites` cho `--stage a1`, runner chạy được suite pytest |
| `9c7c943c` | Pin `0f364d59` (chỉ chạm `apps/lab`) |
| `280a71fb`, `6cf29405` | Tài liệu này và pin của nó |
| `b6be7540` | Sửa sau review: via và home thuộc trạm mà bước di chuyển phục vụ; CLI chỉ exit 0 khi chu kỳ đủ |
| `4bcf4892` | Pin `b6be7540` |
| `33bceb2c` | Sửa sau review: escape chữ của bố trí và mã lạ trên trang; từ chối bố trí thiếu đế tay máy; sinh lại mẫu |

Commit tài liệu này đổi source commit, nên trước khi gộp phải pin lại một lần nữa.

## Kiểm theo các lần chạy tay (06/12/2026, source `0f364d59`, Lab pin `9c7c943c`, darwin-arm64)

- `pnpm contracts:check`, `typecheck`, `lint` và `build` đều exit 0.
- Mỗi suite trong bảng A1 được chạy trực tiếp bằng runner riêng của nó, lần lượt từng suite. **Đây không phải record.**
- Sau các lần chạy, `find robotics -name __pycache__ -o -name .pytest_cache` không in gì.

| Suite | Lệnh | Kết quả |
|---|---|---|
| `kin-unit` | vitest, 4 file | 34/34 |
| `kin-oracle` | vitest `tests/integration/arm-oracle.test.ts` | 32/32, 0 bỏ qua |
| `kin-py` | `.venv-armkin` pytest `tests` trong `robotics/arm-analysis` (`-B -p no:cacheprovider`) | 3/3 |
| `fea-unit` | vitest, 4 file | 55/55 |
| `fea-gateway` | vitest `tests/integration/arm-cell-gateway.test.ts` | 11/11 |
| `web-unit-a1` | Lab vitest, 3 file | 25/25 |
| `e2e-arm-cell-journey` | `test-irsim-e2e.mjs --same-origin --provider mujoco --ui-port 42455 --runtime-port 42456 mujoco-arm-cell-journey.spec.ts` | 1/1 |
| `e2e-arm-cell-i18n` | Playwright trên vite riêng ở `127.0.0.1:42455` | 10/10 |
| `e2e-arm-cell-sample` | Playwright trên vite riêng ở `127.0.0.1:42455` | 4/4 |

Gate tính từ các lần chạy tay này (record tuyến chưa ghi):

| Gate | Trạng thái theo lần chạy tay |
|---|---|
| G-KIN1 (KIN01–KIN04) | đủ suite xanh |
| G-FEA1 (FEA01–FEA05) | đủ suite xanh |
| G-WEB6 (WEB20–WEB22) | đủ suite xanh |
| G-CLOUD6 (CLD12, CLD13) | `not_run`: chờ lệnh push nhánh và lệnh deploy |

Kết quả của các suite khác trong lúc làm:

- Lab vitest toàn bộ: 948 qua, 2 hỏng, 3 bỏ qua. Hai test hỏng ở `webots-launcher` báo `WEBOTS_PYTHON_MISSING` vì worktree không có `.venv-webots`. Lỗi do môi trường, không liên quan đợt này.
- `track-record.test.ts` và `a0-qualification.test.ts` cùng `a1-qualification.test.ts`: 37/37.

## Chu kỳ dự đoán so với mô phỏng (đo để đề xuất ngưỡng)

Cách đo:

- Chạy năm lần lần lượt: `node scripts/lab-armtask.mjs run --scenario MJ-ARM-PP01 --seed 7`.
- Mỗi lần chạy xong thì chạy `node scripts/lab-arm.mjs feasibility --layout robotics/simulation-mujoco/fixtures/coffee-bar-cell-v1/layout.json --simulated-report <run>/arm-task-report.json`.
- Bằng chứng thô nằm ngoài repo, ở `robot/evidence-archive/arm-a1-cycle-0f364d59/` (`run-1…5`, `feasibility-1…5`).

| Lần | runId | Chu kỳ đo (tick, 2 cốc) | Dự đoán (tick) | Chênh (tick) | Chênh / mô phỏng |
|---|---|---|---|---|---|
| 1 | `6432048f` | 645, 645 | 553 | −92 | −14,26 % |
| 2 | `3a5c07c4` | 645, 645 | 553 | −92 | −14,26 % |
| 3 | `920db221` | 645, 645 | 553 | −92 | −14,26 % |
| 4 | `7511fba3` | 645, 645 | 553 | −92 | −14,26 % |
| 5 | `a8e85ea3` | 645, 645 | 553 | −92 | −14,26 % |

Đọc số liệu:

- Năm lần chạy cho cùng một chu kỳ, 645 tick (12,9 s). Bằng 645 tick của A0, nên mô phỏng tất định ở seed 7 và độ trải giữa các lần là 0.
- Phần dự đoán là 553 tick (11,06 s): 503 tick chuyển động cộng 25 tick chờ kẹp và 25 tick chờ nhả.

Nguồn của độ lệch, tách theo việc:

- **Pick:** mô phỏng 235 tick, dự đoán 202 tick (81 + 45 + 25 + 51). Mô phỏng dài hơn 33 tick.
- **Place:** mô phỏng 410 tick, dự đoán 351 tick (61 + 62 + 44 + 25 + 44 + 62 + 53). Mô phỏng dài hơn 59 tick.
- Hai bên dùng cùng waypoint, cùng profile `quintic-sync-v1`, `speedFraction 0.5` và cùng gia tốc. Sai số bám nhỏ: đỉnh 0,018 rad, RMS dưới 0,007 rad. Vì vậy độ lệch **không đến từ chuyển động**.
- Độ lệch nằm ở **phần chờ ổn định của gripper và tiếp xúc**:
  - Thời gian đóng và mở gripper cho tới khi plant xác nhận có vật hoặc đã nhả (`releaseObservationRequired`).
  - Thời gian lắng sau khi nhả (`releaseSettleTicks` 25).
  - Thời gian kiểm nhấc (`liftMinM`).
- Mô hình dự đoán chỉ cộng hai khoảng chờ cố định `gripWaitTicks` và `releaseWaitTicks` (25/25, `assumed`).

**Ngưỡng đề xuất, chọn sau khi đã thấy dữ liệu: `|differenceFraction| ≤ 0,15`.**

- Ngưỡng này chỉ chấp nhận độ lệch hệ thống hiện có, với dư 0,74 điểm phần trăm. Nó không cho biết mô hình chờ là đúng.
- Có một cách khác cho người dùng chọn: sửa `gripWaitTicks` và `releaseWaitTicks` của bố trí theo số đo (khoảng 58 và 84 tick), rồi đặt ngưỡng chặt hơn, ví dụ 0,05. Cách này là hiệu chỉnh trên mô phỏng chưa hiệu chuẩn, nên giá trị vẫn là `assumed`.
- **Ngưỡng chưa được điền vào chính sách, cũng chưa vào báo cáo.** `comparison.threshold.value` vẫn là `null` cho tới khi người dùng chốt.

## Review toàn nhánh (reviewer mới, 06/12/2026)

Không có lỗi Critical. Bốn lỗi Important:

1. **Đã sửa:** via và home không thuộc trạm nào.
   - Trước khi sửa, một via không tới được, hoặc va chạm trên bước về home, vẫn để mọi trạm `reachable`, và CLI exit 0.
   - Giờ via và home thuộc trạm mà bước di chuyển phục vụ: trạm kế tiếp, hoặc trạm cuối nếu không còn trạm nào sau.
   - CLI chỉ exit 0 khi chu kỳ đủ.
   - Kết luận của fixture không đổi. Các chỉ số của trạm giờ tính cả home và via: số điều kiện lớn nhất của `nozzle-stand` là 32,9 (trước là 24,7), biên khớp nhỏ nhất của `handoff` là 0,516 rad (trước là 1,120 rad).
   - Chu kỳ dự đoán vẫn là 553 tick, nên năm số đo ở trên vẫn đúng.
2. **Chưa sửa, chờ người dùng:** `IK_BRANCH_JUMP` đo mọi bước khớp lớn, không đo việc đổi nhánh.
   - Bước từ home tới pick approach là 1,35 rad, nên ngưỡng 1,0 rad của plan báo sai.
   - Một lần đổi nhánh thật nhỏ hơn 1,5 rad sẽ không bị bắt.
   - Reviewer đề xuất chỉ xét đổi nhánh trong nhóm approach/trạm/lift/retreat của một trạm, hoặc so với lời giải IK lấy seed từ chính pose của trạm.
   - Việc này gắn với quyết định ngưỡng, nên tôi để người dùng chọn.
3. **Chờ người dùng:** hai ngưỡng 1,5 rad và 0,01 m được nới sau khi thấy dữ liệu. Cho tới khi người dùng chốt, FEA02 và FEA03 chỉ xanh có điều kiện.
4. **Đã sửa:** XSS lưu trong file.
   - `revision` của một bố trí nhập vào được chèn vào HTML không escape.
   - Mã lạ của lý do, kết luận và ghi chú cũng không escape.
   - Một bố trí thiếu `arm.baseInMap` làm trang hỏng.

Các lỗi Minor ghi lại, chưa sửa:

- Route tính đồng bộ trên luồng gateway. Ở trần 64 bước, nó có thể chặn vài giây.
- Không có cảnh báo khi `sequence` không quay về điểm đầu.
- `reportSha256` của route và của CLI khác nhau cho cùng một run.
- `--stage` giờ chỉ nhận `a0` hoặc `a1`. Tài liệu `a0-qualification.md` còn ghi `<id>`.
- Kết quả pytest chỉ được kiểm qua exit code và phần tóm tắt.

Sau khi sửa:

- Unit nguồn của A1 qua 58/58, gateway 11/11.
- Lab vitest: 950 qua, 2 hỏng (Webots, môi trường như trên), 3 bỏ qua.
- Offline e2e 14/14, journey MuJoCo 1/1.
- typecheck và lint exit 0.

## Giá trị chính sách `coffee-bar-cell-policy` (đều `assumed`, chờ người dùng xem)

| Giá trị | Mức | Lý do |
|---|---|---|
| `ik.positionM` | 0,001 m | Ngưỡng IK vị trí dùng khi sinh fixture `xarm6-g2-v1` |
| `ik.angleRad` | 0,0087266463 rad (0,5°) | Ngưỡng IK hướng của cùng fixture |
| `ik.maxCondition` | 1000 | Mức `solvePose` từ chối (`MAX_CONDITION`) |
| `ik.maxBranchJumpRad` | **1,5 rad** | Plan đề xuất 1 rad. Đo trên fixture: J5 đi 1,3497 rad từ home tới pick approach. **Chọn sau khi thấy dữ liệu** |
| `marginal.jointMarginRad` | 0,0873 rad (5°) | Dưới mức này, sai số lắp đế vài mm có thể đẩy khớp vào giới hạn |
| `marginal.condition` | 100 | Thấp hơn mức từ chối một bậc |
| `marginal.clearanceM` | **0,01 m** | Plan đề xuất 0,02 m. Đo trên fixture: link 6 cách khay 0,0137 m khi tiếp cận chỗ giao, trong một cell đã chạy được trên MuJoCo (A0). **Chọn sau khi thấy dữ liệu** |
| `marginal.staticLoadFraction` | 0,5 | Để dành nửa giới hạn mô-men cho phần quán tính mà báo cáo không tính |

Bố trí `coffee-bar-cell-v1` cũng dùng các giá trị `assumed`:

- dung sai trạm vòi ±5 mm
- `gripWaitTicks` 25 và `releaseWaitTicks` 25
- mọi pose lấy từ waypoint của `arm-cell-v1`

## Các điểm "dừng và báo" đã gặp

1. **Task 6, ngưỡng plan làm fixture không đạt:**
   - Với `maxBranchJumpRad 1.0` và `clearanceM 0.02` như plan đề xuất, cả hai trạm của fixture bị `marginal` (`IK_BRANCH_JUMP` 1,3497 rad, `CLEARANCE_LOW` 0,0137 m), dù cell này chạy được trên MuJoCo.
   - Tôi đã đổi đề xuất thành 1,5 rad và 0,01 m, và ghi rõ là chọn sau khi thấy dữ liệu. **Người dùng chốt.**
2. **Task 9, khung 3D không có tay máy khi chưa có run:**
   - `twin3d` chỉ lấy góc khớp từ telemetry hoặc world snapshot của một run (`drawn()` trong `twin3d.ts`), nên không vẽ được tay máy ở `homeJointsRad` khi chưa có run.
   - Theo plan, trang giao bảng và báo cáo trước. `TwinFrame.stations` và khối cầu của trạm **chưa làm**; đây là một việc riêng cần người dùng quyết.

## Các lựa chọn P1–P15

P1–P15 giữ như bảng lựa chọn của plan. Chỗ thực hiện khác hoặc cần nói thêm:

- **P8, P9:**
  - Bố trí có thêm `supportId` cho từng trạm (cặp tiếp xúc được phép với vật đỡ) và `ARM_CELL_SUPPORT_UNKNOWN`.
  - Trạm bàn giao có `tcp` trong hệ trạm.
  - Trạm lấy có thêm đích `retreat`. Approach và retreat lùi theo trục −z của dụng cụ, đúng như `arm-cell-v1`, không lùi thẳng đứng.
- **P11:** khoảng hở chỉ đo với vật cố định (world-only), lấy 64 mẫu trên mỗi đoạn. Cặp tự va của tay máy (link-1:link-4 khoảng 8 mm) không tính vào `CLEARANCE_LOW`.
- **P13:**
  - Capability chỉ bật khi launcher truyền `--mujoco-worker`.
  - `lab:mock` truyền cờ này khi fixture khớp pin, nên trên `lab:mock` capability **có** bật. Điều này khác ghi chú của plan.
  - Không có cờ thì route trả 501 `ARM_CELL_UNAVAILABLE`.
- **P14:**
  - Ngưỡng tính theo tỉ lệ của chu kỳ mô phỏng.
  - Route băm báo cáo run bằng `sha256(JSON.stringify(armTask))`, còn CLI băm byte của file. Vì vậy cùng một run có hai digest khác nhau.
- **P15:** chưa làm (xem điểm dừng 2).
- **Trang:**
  - Lý do của lỗi chỉ hiện mã, không hiện đường dẫn tới trường lỗi. Nếu cần đường dẫn, dùng CLI `check`.
  - Ô so với mô phỏng là ô nhập id run, như trang venue.
  - Trang tự hỏi `health` khi đã ghép phiên. Trên cổng thay thế, dùng bearer, Lắp ráp không tự dò runtime. Trang venue có cùng lỗ hổng này, đợt này chưa sửa.
- **Spec journey:** đổi tên thành `mujoco-arm-cell-journey.spec.ts`, vì config Playwright chỉ chạy runtime spec có tên `mujoco-*`.

## Còn chờ người dùng

1. **Ngưỡng và chính sách:**
   - Xem các giá trị chính sách ở trên, nhất là hai giá trị chọn sau khi thấy dữ liệu.
   - Chốt ngưỡng "dự đoán so với mô phỏng": 0,15 như đề xuất, hoặc hiệu chỉnh thời gian chờ rồi dùng ngưỡng chặt hơn.
2. **Lệnh ghi record tuyến A1:**
   - `node scripts/track-record.mjs record --track arm --stage a1 --release-record <a0-candidate-01> --out <ngoài repo> --suites kin-unit,kin-oracle,kin-py,fea-unit,fea-gateway,web-unit-a1,e2e-arm-cell-journey,e2e-arm-cell-i18n,e2e-arm-cell-sample`.
   - Lệnh cần nhánh sạch, pin khớp source commit và baseline cùng nền tảng.
   - Chưa chạy.
3. **Quyết định về khung 3D** của trạm (P15).
4. **Gộp vào `main`, push, deploy:**
   - Schema hash đã đổi (`30e144b0…` thành `228f4cd4…`) và portable tools digest cũng đổi, vì fixture mới nằm dưới `robotics/simulation-mujoco`.
   - Vì vậy bản phát hành cần pin lại và, khi người dùng ra lệnh, deploy lại Cloud Run. Cloud Run hiện báo `sourceCommit` `50d8b63d`.
   - G-CLOUD6 vẫn `not_run`.
