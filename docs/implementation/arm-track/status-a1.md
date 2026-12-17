# Trạng thái A1: phân tích cell tay máy (khả thi, chu kỳ, trang Lab)

**Plan:** `robot/docs/2026-12-03-arm-amr-tracks/plans/02-a1-arm-cell-analysis.md`. **Spec:** `04-arm-analysis-and-teach-spec.md`. Task 1–4 (oracle động học, G-KIN1) đã có trên `main` trước đợt này. Task 5–12 làm trên nhánh local `arm/a1-feasibility` (worktree `worktrees/arm-a1-feasibility`), bắt đầu từ `main` local `beeb4e43`.

**Nhánh chưa được gộp, chưa push và chưa deploy. Chưa có ai ký.** Record tuyến A1 đã ghi theo lệnh ở source `8da6b3fb` / Lab `958cb321`, làm mốc trước khi đo: chỉ mục (`evidence/arm-track/a1-track-8da6b3fb-lab-958cb321-2026-12-06/README.md`, đã gỡ khỏi cây vì record A1 trong `a0-candidate-02` thay thế; còn trong lịch sử Git: `git show 21506aea:<đường dẫn>`). Mọi giá trị chính sách và bố trí đều là `assumed`, trừ ngưỡng so chu kỳ 0,15 (`derived`, người dùng chốt sau khi thấy dữ liệu). Record phát hành `a0-candidate-01` giữ nguyên, không sửa.

**FEA03 chưa đạt.** Với chính sách của plan (1 rad, 0,02 m) mà người dùng giữ, trạm `handoff` của `coffee-bar-cell-v1` là `needs_measurement`: link 6 đi cách khay 13,7 mm trên đoạn tiếp cận chỗ giao, ngưỡng là 20 mm. Vì vậy G-FEA1 tính ra `failed`. Hình học fixture giữ nguyên.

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
| `a972404f`, `dd9ec755` | Tài liệu review và pin của nó |
| `7c06d462` | Vòng sửa trước merge, mục 1 và 2: kiểm IK liên tục trong một trạm, khôi phục 1 rad và 0,02 m, ngưỡng chu kỳ 0,15 trong chính sách, `reportSha256` thống nhất |
| `b8c842c1` | Mục 3: recorder và reader của stage a1 |
| `46e619bc` | Pin `b8c842c1` |
| `475f56a2`, `73aa672f` | Lab: mẫu sinh lại, spec e2e và test mẫu theo kết luận thật |
| `5171cd2f`, `4aa0e84b` | Tài liệu vòng sửa thứ nhất và pin của nó |
| `1a680f69` | Vòng sửa thứ hai, mục 3: IK không có lời giải giữa đoạn là `CONTINUITY_UNVERIFIED` |
| `86f3bf78` | Mục 1 và 2: reader A1 xử lý mọi cách thoát của tiến trình kiểm, FEA04 chỉ tính trên báo cáo toàn vẹn, run gắn với source sạch của record |
| `f5663d2a` | Mục 4: journey WEB20 so với một run MuJoCo thật, nhãn ba ngôn ngữ của mã mới |

Commit tài liệu này đổi source commit, nên sau nó có một commit pin chỉ chạm `apps/lab`.

## Kiểm theo các lần chạy tay lần đầu (06/12/2026, source `0f364d59`, Lab pin `9c7c943c`, darwin-arm64)

Phần này là lần chạy trước vòng sửa; kết quả hiện hành ở phần [Vòng sửa trước merge](#vòng-sửa-trước-merge-06122026).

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
- **Người dùng đã chốt 0,15** (giữ 25/25 tick). Ngưỡng nằm trong chính sách `coffee-bar-cell-policy` ở `comparison.cycleFraction`, `basis: derived`, `chosenAfterData: true`; báo cáo đọc nó từ chính sách.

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

## Vòng sửa trước merge (06/12/2026)

Theo lệnh của người dùng sau lần báo cáo đầu. Source `b8c842c1`, Lab pin `46e619bc`, darwin-arm64.

### 1. Kiểm IK liên tục, chính sách của plan

- `maxBranchJumpRad` trở lại 1 rad, `clearanceM` trở lại 0,02 m. Hình học `coffee-bar-cell-v1` không đổi (`layout.json` trùng byte).
- `IK_BRANCH_JUMP` không còn đo bước khớp giữa hai đích liền nhau. Giờ phép kiểm chỉ xét các bước đi thẳng giữa hai đích **của cùng một trạm** (approach, trạm, lift, retreat):
  - IK được giải nối tiếp qua 16 điểm chia đều trên đường thẳng Descartes, mỗi điểm lấy nghiệm của điểm trước làm seed;
  - độ nhảy là bước khớp lớn nhất giữa hai điểm liền nhau, hoặc khoảng cách còn lại tới nghiệm riêng của đích cuối, lấy giá trị lớn hơn;
  - bước giữa hai trạm hoặc qua via là chuyển động trong không gian khớp, lớn là bình thường, nên không bị xét.
- `IK_BRANCH_JUMP` được báo cả khi trạm đã va chạm, nhưng không bao giờ làm trạm thành `unreachable`.
- Test mới:
  - bước lớn hợp lệ: home tới pick approach đi 1,35 rad, không bị báo;
  - nhấc thẳng 0,4 m: J5 đi 1,37 rad giữa hai đầu nhưng vẫn cùng nhánh, không bị báo;
  - nghiệm gián đoạn thật: `approachM` 0,3 m làm nghiệm approach nằm ở nhánh khác (J1 nhảy π), nên báo `IK_BRANCH_JUMP` trên đoạn `1/nozzle-stand/approach → 1/nozzle-stand`, J1, 3,1416 rad, cùng với va chạm tự thân `link-1:link-6`.

Từng trạm của fixture, đọc từ bằng chứng thật ở mục 3:

| Trạm | Kết luận | Đoạn sát vật nhất | Cặp | Khoảng hở |
|---|---|---|---|---|
| `nozzle-stand` | `reachable`; 8/8 góc dung sai | `1/nozzle-stand/approach → 1/nozzle-stand` và `1/nozzle-stand → 1/nozzle-stand/lift` | `link-6:nozzle-stand` | 72,8 mm |
| `handoff` | `needs_measurement` (`CLEARANCE_LOW`, ngưỡng 20 mm); 8/8 góc phong bì | `3/handoff/approach → 3/handoff` và `3/handoff → 3/handoff/retreat` | `link-6:tray` | 13,7 mm |

Các đoạn còn lại:
- `0/home → 1/nozzle-stand/approach`: `gripper:lower-body` 122,6 mm;
- `1/nozzle-stand/lift → 2/high` và `4/high → 5/home`: `link-4:upper-tray` 125,4 mm;
- `2/high → 3/handoff/approach` và `3/handoff/retreat → 4/high`: `gripper:support-left` 41,5 mm.

**FEA03 chưa đạt tiêu chí "mọi trạm `reachable`".** Muốn đạt thì phải chọn một trong hai: đo lại khay và vị trí giao, hoặc đổi bố trí. Cả hai là quyết định của người dùng; tôi không sửa hình học.

### 2. Ngưỡng chu kỳ, `reportSha256`, P15, phạm vi WEB20

- **Ngưỡng chu kỳ:** chính sách có thêm mục tùy chọn `comparison` (`scenarioId: MJ-ARM-PP01`, `chosenAfterData: true`, `cycleFraction` 0,15 `derived`). Báo cáo lấy ngưỡng từ đó. Thời gian chờ giữ 25/25 tick.
- **`reportSha256`:** là hash JSON chuẩn tắc của báo cáo run (`armTaskReportSha256`), tính một chỗ trong `buildFeasibilityReport`.
  - Test: đổi thứ tự khóa thì vẫn cùng digest.
  - Test: CLI với cùng run ghi gọn và ghi thụt lề ra cùng digest, và digest đó bằng hàm dùng chung.
  - Route không còn tự băm.
- **P15:** hoãn.
- **WEB20 đã kiểm**, trên runtime MuJoCo thật ở 42455/42456:
  - ghép phiên, mở `#arm-cell`, nhập fixture, bấm Tính: `nozzle-stand` `reachable`, `handoff` `needs_measurement` với lý do `CLEARANCE_LOW`;
  - đổi x của `nozzle-stand` thành 1,2, bấm Tính: `unreachable` với lý do IK;
  - xuất bố trí đã niêm phong, nhập lại: cùng số;
  - ba ảnh chụp.
- **WEB20 chưa kiểm:**
  - dòng "so với mô phỏng" qua ô id run trên trang; phần này có ở unit, CLI và bằng chứng A1, không có trong journey;
  - khung 3D (P15);
  - Cloud Run (CLD12, CLD13).

### 3. Recorder và reader của stage a1

- `--stage a1` chạy đúng chín suite của bảng A1; thiếu suite nào thì `A1_SUITES_INCOMPLETE`.
- Sau các suite, recorder chạy theo thứ tự, ghi vào `a1/` của record:
  - `lab-arm.mjs oracle`;
  - một run MuJoCo thật `MJ-ARM-PP01` seed 7 (`lab-armtask.mjs run`);
  - `lab-arm.mjs feasibility` của fixture so với run đó.
- `collectA1Evidence` đọc lại từ file:
  - kiểm lại oracle bằng `verify --oracle` với cây hiện tại;
  - sinh lại báo cáo bằng `verify --report`;
  - kiểm run theo manifest (không file lạ, đúng `MJ-ARM-PP01` seed 7);
  - kiểm báo cáo đã so là của chính run đó, và `layout`/`policy` đầu vào là của fixture đã commit;
  - ra disposition cho KIN01, KIN02 (oracle), FEA03 (trạm, chu kỳ, so sánh trong ngưỡng) và FEA04 (góc phong bì của trạm giao).
- Reader (`verifyTrackDirectory`, qua `checkA1Record`) tính lại bằng chứng, disposition, case và gate A1, rồi so với những gì record khai:
  - khác thì báo `A1_EVIDENCE_MISMATCH:<mục>`, `ARTIFACT_DISPOSITION_MISMATCH:<case>` hoặc `A1_GATE_MISMATCH`;
  - thiếu suite thì `SUITE_MISSING`;
  - lệnh kết thúc sai mã thì `A1_COMMAND_FAILED`.
- G-JOINT1, các hàng sentinel và G-CLOUD6 `not_run` giữ nguyên.
- Một gate mà bằng chứng làm hỏng (G-FEA1 vì FEA03) được ghi là `failed`, không phải lỗi đọc lại.
- Test: 11 ca mới gồm thiếu oracle, oracle không đạt, thiếu run, file run khác manifest, báo cáo so với run khác, báo cáo bị sửa, thiếu báo cáo, record khai sai kết luận, sai gate, sai disposition, thiếu suite, lệnh hỏng. Thêm một ca reader cho record stage a1 và a0.

**Chạy thật** (không phải record), ba bước của recorder ở source `b8c842c1`, vào `robot/evidence-archive/arm-a1-evidence-b8c842c1/`:
- oracle exit 0, run exit 0, feasibility exit 1 (trạm giao), tổng 8 s;
- run `2dab7668`: 4 việc `completed`, chu kỳ 645/645 tick; dự đoán 553; chênh −92 tick (−14,26 %); ngưỡng 0,15, nên `within: true`;
- disposition: KIN01, KIN02, FEA04 `tested`; FEA03 `failed` (`A1_STATION_NOT_REACHABLE:handoff:needs_measurement`);
- gate tính ra: G-KIN1 `tested`, G-FEA1 `failed`, G-WEB6 `tested`, G-CLOUD6 `not_run`;
- đọc lại: không có vấn đề nào.

### 4. Chạy lại

Tất cả chạy trực tiếp bằng runner riêng, lần lượt từng suite, và không phải record. Các suite MuJoCo chỉ chạy khi slot trống, sau khi robot-28 và robot-81 xong.

`contracts:check`, `typecheck`, `lint` và `build` đều exit 0.

Bảng A1 (chín suite):

| Suite | Kết quả |
|---|---|
| `kin-unit` | 34/34 |
| `kin-oracle` | 32/32, 0 bỏ qua |
| `kin-py` (`-B -p no:cacheprovider`) | 3/3 |
| `fea-unit` | 62/62 |
| `fea-gateway` | 11/11 |
| `web-unit-a1` | 27/27 |
| `e2e-arm-cell-journey` (MuJoCo, 42455/42456) | 1/1, ba ảnh |
| `e2e-arm-cell-i18n` | 10/10 |
| `e2e-arm-cell-sample` | 4/4 (đỏ trước khi sinh lại mẫu, xanh sau) |

Recorder và reader: `a1-qualification`, `a1-track-record`, `track-record`, `a0-qualification` qua 50/50.

Hồi quy A0, mười ba suite của bảng A0:

| Suite | Kết quả |
|---|---|
| `ars-unit` | 119/119 |
| `ars-gateway` | 7/7 |
| `hif-unit` | 87/87 |
| `cell-contracts` | 49/49 |
| `cell-runtime` (MuJoCo) | 19/19 |
| `joint` (MuJoCo) | 3/3 |
| `ars-mujoco` (MuJoCo) | 7/7 |
| `hif-standin` (MuJoCo) | 1/1 |
| `track-unit` | 16/16 |
| `web-unit` | 26/26 |
| `e2e-arm-journey` (MuJoCo) | 1/1 |
| `e2e-arm-groups` + `e2e-arm-sample` | 15/15 |

Lab vitest toàn bộ:
- Venv Webots đúng được dựng từ lock bằng `bootstrap-portable-simulation.mjs webots`; `irsim` và `linkforge` cũng dựng vì launcher cần.
- Kết quả: 954 qua, 0 hỏng, 1 bỏ qua.

`pnpm test:unit` toàn bộ của nguồn: 3238 qua, 5 hỏng, 2 bỏ qua (3245). Chạy sau khi dựng `.venv` (requirements-dev) và `.venv-algorithm` trong worktree. Năm test hỏng:
- 2 test (`cell-campaign-actual-reader`, `web-replay-capture`) báo `RETAINED_INPUTS_NOT_CONFIGURED`, vì cần `MEKONIQ_RETAINED_INPUTS` của chuỗi R2b. Đây là lỗi do môi trường.
- 3 test `native-arm-tunnel` và 1 test `owned-source-ci` hết giờ. Chạy riêng thì qua 10/10, nên là lỗi chập chờn về thời gian (máy có load khoảng 5,5).

Lần chạy đầu, trước khi dựng hai venv đó, có 75 test hỏng, phần lớn do thiếu `rfc8785`, `jsonschema` và `.venv-algorithm`.

Ngoài ra có 2 test của `a0-track-readback` hỏng vì thay đổi của đợt này. Fixture của chúng dựng một record tuyến `stage:'a1'` chỉ với suite A0 `ars-unit`; trước đây `a1` chỉ là nhãn. Fixture đã đổi thành `stage:'a0'`, đúng với nội dung của nó.

Pin `46e619bc` khớp source `b8c842c1`, `pnpm check:source` qua. Sau các lần chạy, không có `__pycache__` hay `.pytest_cache` dưới `robotics/`.

## Vòng sửa thứ hai (06/12/2026)

Theo lệnh của người dùng: giữ fixture v1, khoảng hở 20 mm, ngưỡng IK 1 rad và chính sách chu kỳ.

### 1. Reader: oracle, báo cáo và FEA04

- Mỗi cách một tiến trình kiểm (`lab-arm.mjs verify --oracle` hoặc `--report`) kết thúc mà không phải exit 0 đều có mã riêng (`spawnIssues`), và case của nó thành `failed`:
  - hết giờ: `A1_ORACLE_TIMEOUT`, `A1_REPORT_TIMEOUT`;
  - bị signal: `…_SIGNAL:<tên>`;
  - không chạy được: `…_SPAWN_FAILED:<mã>`;
  - exit khác 0 mà không in mã nào: `…_EXIT:<n>`. Trước đây trường hợp này không để lại vấn đề nào, nên KIN01 và KIN02 có thể thành `tested` dù oracle không được kiểm.
- FEA04 chỉ `tested` khi báo cáo tồn tại, `verify --report` qua (tái sinh trùng byte), bố trí và chính sách đầu vào là của fixture đã commit, và trạm giao đủ 8/8 góc.
- Các lý do về kết luận trạm và về so sánh chỉ thuộc FEA03. Vì vậy với fixture hiện nay FEA04 `tested`, còn FEA03 `failed` chỉ vì `A1_STATION_NOT_REACHABLE:handoff:needs_measurement`.

### 2. Run gắn với record

`collectA1Evidence` nhận source commit của record (`identity.before.sourceCommit`); reader lấy nó từ record. FEA03 `failed` khi:
- `manifest.json` của run mang `-dirty` (`A1_RUN_SOURCE_DIRTY`), hoặc khác source của record (`A1_RUN_SOURCE_NOT_THE_RECORD`);
- hai manifest (`manifest.json` và `run-report.json` → `manifest`) khác nhau về source commit hoặc khác `runId` của báo cáo tay máy (`A1_RUN_MANIFESTS_DISAGREE`);
- `armTask` trong báo cáo run khác `arm-task-report.json` (`A1_RUN_REPORT_NOT_THE_ARM_TASK`);
- kịch bản hoặc seed ở bất kỳ chỗ nào trong ba tài liệu khác `MJ-ARM-PP01` seed 7 (`A1_RUN_NOT_MJ_ARM_PP01_SEED_7`);
- backend không phải chỉ `mujoco_arm` (`A1_RUN_BACKEND_NOT_MUJOCO`);
- `outcome.status` hoặc một việc không `completed` (`A1_RUN_NOT_COMPLETED`).

Bằng chứng `run` của record ghi thêm `sourceCommit`, `backends` và `outcome`.

Lần chạy thật ở vòng trước (`evidence-archive/arm-a1-evidence-b8c842c1/`) được làm khi cây còn tài liệu chưa commit, nên run của nó mang `b8c842c1…-dirty`. Reader mới từ chối run đó (`A1_RUN_SOURCE_DIRTY`), đúng như mong muốn. Recorder chỉ chạy trên cây sạch, nên run của record chính thức sẽ mang source sạch.

### 3. IK hỏng giữa đoạn

- Nếu IK không có lời giải ở một điểm bên trong đoạn thẳng giữa hai đích của cùng một trạm, trạm nhận lý do `CONTINUITY_UNVERIFIED`. Lý do ghi đoạn, đích cuối và vị trí (`fraction`) của điểm đầu tiên hỏng. Điều này đúng cả khi hai đầu đoạn đều có lời giải và cách nhau ≤ 1 rad.
- Trước đây trường hợp này lấy độ lệch giữa hai đầu làm độ nhảy, nên không báo gì khi độ lệch ≤ 1 rad.
- Lý do này không làm trạm thành `unreachable`, nhưng trạm không còn `reachable`.
- Test (`arm-cell-continuity.test.ts`) dùng solver thật, chỉ từ chối các pose nằm hẳn bên trong đường nhấc của `nozzle-stand`. Hai đầu giữ đúng nghiệm cũ (cách nhau ≤ 1 rad), và lý do được báo trên `1/nozzle-stand → 1/nozzle-stand/lift` tại 1/16. Test bước lớn hợp lệ giữa hai trạm (home tới pick approach, hơn 1,3 rad) vẫn giữ.
- Fixture không có lý do mới, nên báo cáo và mẫu không đổi.

### 4. WEB20 so với run thật

Journey `mujoco-arm-cell-journey.spec.ts` thêm một phần sau phần cũ:
1. Chạy `MJ-ARM-PP01` trên worker MuJoCo thật từ preset nhóm Tay máy, tới khi xong (4/4 việc).
2. Đọc id run, đặt vào ô "so với run" của `#arm-cell`, rồi tính lại fixture.
3. Kiểm dòng so sánh: đúng run đó, dự đoán 553, chu kỳ mô phỏng bằng trung bình chu kỳ trong báo cáo của run, ngưỡng 15,0 %, kết luận "trong ngưỡng".

Lần chạy đầu, trên pin `4aa0e84b`: run `fde0e28a`, 645,0 tick, chênh −92,0 tick (−14,3 %), có ảnh `WEB20-compared.png`. Chạy lại trên pin `74c63fc3`: 1/1, bốn ảnh.

### 5. Chạy lại

Source `86f3bf78`, Lab pin `74c63fc3`, darwin-arm64. Chạy lần lượt từng suite, không phải record.

- `contracts:check`, `typecheck`, `lint` và `build` đều exit 0. Mẫu `arm-cell-report` khớp (`--check`).
- **Chín suite A1:**

  | Suite | Kết quả |
  |---|---|
  | `kin-unit` | 34/34 |
  | `kin-oracle` | 32/32 |
  | `kin-py` | 3/3 |
  | `fea-unit` (thêm `arm-cell-continuity`) | 64/64 |
  | `fea-gateway` | 11/11 |
  | `web-unit-a1` | 28/28 |
  | `e2e-arm-cell-journey` (MuJoCo thật, có so sánh) | 1/1 |
  | `e2e-arm-cell-i18n` | 10/10 |
  | `e2e-arm-cell-sample` | 4/4 |

- **Reader và bảng** (`a1-track-record` 25, `a1-qualification`, `track-record`, `a0-qualification`, `a0-track-readback`, cùng các file của `fea-unit`): 105/105.
- **`pnpm test:unit` toàn bộ**, với `MEKONIQ_RETAINED_INPUTS` là `evidence-archive/retained-corpus-copy/inputs.json`. Catalog có SHA-256 `30351aae…`, và cả ba mục (`cell-nominal-7`, `payload-cup-fall`, `cell-nominal-export`) qua `retainedInput` trước khi chạy.
  - Kết quả: 3256 qua, 5 hỏng, 2 bỏ qua (3263).
  - Các test cần kho giữ lại giờ đều qua.
  - Năm test hỏng là 4 test `native-arm-tunnel` và 1 test `owned-source-ci`, hết giờ khi máy có load khoảng 7. Chạy riêng hai lần, cả hai lần đều 10/10. Nhánh này không sửa hai file đó.
  - Hai test bỏ qua: `cad-measure-cli` và `cad-poc` CIN03 chỉ chạy khi có `.venv-cad`.
- **Lab vitest toàn bộ:** 955 qua, 0 hỏng, 1 bỏ qua. Test bỏ qua là phép đo `twin-telemetry-measure`, chỉ bật khi đo.
- Hồi quy A0 có MuJoCo không chạy lại: vòng này không đổi runtime tay máy của A0; lần chạy ở vòng trước đều xanh.
- Không có `__pycache__` hay `.pytest_cache` dưới `robotics/`.

## Số đo cần lấy cho trạm giao

Kết luận `needs_measurement` của trạm giao chỉ dựa trên giá trị `assumed`. Để tách sai số mô hình khỏi việc thiếu khoảng hở thật, cần các số đo dưới đây. Đây là danh sách việc cần đo; đợt này không đo gì và không sửa fixture.

**Điểm sát nhất hiện nay** (tính từ fixture, ở pose giao `3/handoff`):
- đầu link 6, tức tâm mặt bích cổ tay ở cuối capsule link 6: (0,2439; 0,2439; 0,5698) m;
- góc gần đế nhất của mặt trên khay: (0,2500; 0,2500; 0,5178) m;
- khoảng cách giữa hai điểm này là 52,7 mm; trừ bán kính capsule link 6 là 39 mm (`linkRadiiM[5]`, `assumed`), còn 13,7 mm;
- các pose tiếp cận và rút ra ở cách 120 mm thì xa hơn nhiều (trục cách khay 138,7 mm);
- thiếu 6,3 mm so với ngưỡng 20 mm.

**Hệ tọa độ tham chiếu:** hệ của cell trùng hệ đế tay máy (`arm.baseInMap` = gốc, yaw 0).
- Gốc: tâm mặt lắp đế xArm 6. Trục z hướng lên. Trục x hướng về trạm vòi.
- Mọi số đo phải quy về hệ này, kèm cách dựng hệ: ví dụ dùng chính tay máy chạm ba điểm, hoặc dùng thước laser từ hai mặt chuẩn của đế.
- Phải ghi lại sai lệch giữa hệ dựng được và mặt lắp thật.

**Vị trí và mép khay** (`/statics/1`, `/stations/1/mount`):
- tọa độ góc khay gần đế nhất (đang giả định (0,25; 0,25) m) và độ cao mặt trên khay (0,5178 m);
- kích thước khay (0,20 × 0,20 m), độ dày (20 mm) và góc quay quanh z (`mount.yawRad` π/2);
- hình dạng mép tại góc đó: vuông, vát hay bo; có gờ hay không. Mô hình hiện coi khay là một hộp vuông cạnh;
- gốc và góc quay của khung trạm giao `coffee-bar-handoff-v1` trong hệ đế, vì khay được đặt theo khung này.

**Pose bàn giao** (`/stations/1`, `/via/0`):
- vị trí TCP khi nhả cốc (đang là (0,3656; 0,3656; 0,5698) m trong hệ đế), tức độ cao đáy cốc so với mặt khay và vị trí cốc trên khay;
- hướng dụng cụ khi nhả;
- hướng và độ dài đoạn tiếp cận và rút ra (120 mm, dọc trục −z của dụng cụ);
- điểm đi qua `high` trước và sau trạm giao.

**Sai số của mô hình tay máy** (`/arm`, `/payload`):
- đường bao thật của link 6 và phần nối gripper quanh mặt bích, so với capsule bán kính 39 mm. Nếu bán kính bao thật nhỏ hơn khoảng 32,7 mm, khoảng hở vượt 20 mm mà không cần đổi bố trí;
- khoảng từ mặt bích tới TCP (`gripperBackM` 0,181 m) và bán kính gripper (63,3 mm);
- mặt lắp đế (`arm.baseInMap`, đang là 0).

**Độ bất định:**
- Mỗi số đo phải ghi độ bất định mở rộng (k = 2) và cách đo.
- Để quyết định được với chênh 6,3 mm, độ bất định gộp của khoảng hở (RSS các thành phần trên, nhất là góc khay, độ cao mặt khay, pose TCP khi nhả và bán kính bao link 6) phải nhỏ hơn rõ rệt 6,3 mm; đề xuất ±2 mm (k = 2).
- Cách đọc sau khi đo:
  - tính lại báo cáo với các giá trị `measured`;
  - nếu khoảng hở trừ độ bất định ≥ 20 mm, độ lệch là sai số mô hình;
  - nếu khoảng hở cộng độ bất định < 20 mm, cell thật thiếu khoảng hở, phải đổi bố trí;
  - ở giữa hai trường hợp trên thì vẫn `needs_measurement`, cần đo chính xác hơn.
- Run MuJoCo của cùng cell đã xong mà không va chạm. Mô hình va chạm của MuJoCo dùng hình khác với capsule của báo cáo khả thi, nên run đó không cho biết khoảng hở thật.

Danh sách "Cần đo lại" của báo cáo nêu đúng các đường dẫn này cho trạm giao: `/arm`, `/payload`, `/statics/1`, `/stations/1`, `/stations/1/mount`, `/via/0`.

## Giá trị chính sách `coffee-bar-cell-policy` (người dùng giữ giá trị của plan)

| Giá trị | Mức | Lý do |
|---|---|---|
| `ik.positionM` | 0,001 m | Ngưỡng IK vị trí dùng khi sinh fixture `xarm6-g2-v1` |
| `ik.angleRad` | 0,0087266463 rad (0,5°) | Ngưỡng IK hướng của cùng fixture |
| `ik.maxCondition` | 1000 | Mức `solvePose` từ chối (`MAX_CONDITION`) |
| `ik.maxBranchJumpRad` | 1 rad | Plan đề xuất. Chỉ áp cho bước khớp lớn nhất khi đi theo đường thẳng giữa hai đích của cùng một trạm; bước giữa các trạm không bị xét |
| `marginal.jointMarginRad` | 0,0873 rad (5°) | Dưới mức này, sai số lắp đế vài mm có thể đẩy khớp vào giới hạn |
| `marginal.condition` | 100 | Thấp hơn mức từ chối một bậc |
| `marginal.clearanceM` | 0,02 m | Plan đề xuất: bán kính capsule gripper mặc định. Trạm `handoff` của fixture không đạt (13,7 mm) |
| `marginal.staticLoadFraction` | 0,5 | Để dành nửa giới hạn mô-men cho phần quán tính mà báo cáo không tính |
| `comparison.cycleFraction` | 0,15 (`derived`) | Người dùng chốt sau năm run `MJ-ARM-PP01` seed 7 (645 tick so với 553 dự đoán). `chosenAfterData: true` |

Bố trí `coffee-bar-cell-v1` cũng dùng các giá trị `assumed`:

- dung sai trạm vòi ±5 mm
- `gripWaitTicks` 25 và `releaseWaitTicks` 25
- mọi pose lấy từ waypoint của `arm-cell-v1`

## Các điểm "dừng và báo" đã gặp

1. **Task 6, ngưỡng plan làm fixture không đạt:**
   - Với `maxBranchJumpRad 1.0` và `clearanceM 0.02` như plan đề xuất, cả hai trạm của fixture bị `marginal` (`IK_BRANCH_JUMP` 1,3497 rad, `CLEARANCE_LOW` 0,0137 m), dù cell này chạy được trên MuJoCo.
   - Tôi đã đổi đề xuất thành 1,5 rad và 0,01 m. **Người dùng không nhận:** giữ 1 rad và 0,02 m, tách bước lớn giữa các đích khỏi phép kiểm IK liên tục. Kết quả ở phần vòng sửa.
2. **Task 9, khung 3D không có tay máy khi chưa có run:**
   - `twin3d` chỉ lấy góc khớp từ telemetry hoặc world snapshot của một run (`drawn()` trong `twin3d.ts`), nên không vẽ được tay máy ở `homeJointsRad` khi chưa có run.
   - **Người dùng hoãn P15.** `TwinFrame.stations` và khối cầu của trạm không làm trong A1.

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
  - `comparison.reportSha256` là hash của JSON chuẩn tắc (RFC 8785) của báo cáo run, tính trong `buildFeasibilityReport`, nên route và CLI ra cùng digest cho cùng một báo cáo, bất kể file định dạng ra sao.
  - Ngưỡng nằm trong chính sách (`comparison`), không còn là tham số riêng.
- **P15:** hoãn theo lệnh người dùng.
- **Trang:**
  - Lý do của lỗi chỉ hiện mã, không hiện đường dẫn tới trường lỗi. Nếu cần đường dẫn, dùng CLI `check`.
  - Ô so với mô phỏng là ô nhập id run, như trang venue.
  - Trang tự hỏi `health` khi đã ghép phiên. Trên cổng thay thế, dùng bearer, Lắp ráp không tự dò runtime. Trang venue có cùng lỗ hổng này, đợt này chưa sửa.
- **Spec journey:** đổi tên thành `mujoco-arm-cell-journey.spec.ts`, vì config Playwright chỉ chạy runtime spec có tên `mujoco-*`.

## Record tuyến A1 (06/12/2026, mốc trước khi đo)

Ghi theo lệnh của người dùng, với fixture và chính sách như trên.
- Tuple: source `8da6b3fb`, Lab `958cb321`, darwin-arm64.
- Archive 4,0 GB ngoài Git: `robot/evidence-archive/arm-a1-track-8da6b3fb/`.
- `qualification.json` SHA-256: `e6e93e266975549066367311edd956774fdf95d49642f33c50265f38957ca3ab`.
- Recorder và reader đều exit 0, không có vấn đề.
- 14 suite xanh: chín suite A1, bốn suite G-JOINT1, và `ars-gateway`. `ars-gateway` chỉ sinh artifact cho hai canh tuyến serve.
- Năm canh khớp baseline `a0-candidate-01`.
- Gate: G-KIN1 `tested`, **G-FEA1 `failed`** (FEA03 vì `CLEARANCE_LOW` trên trạm giao; FEA04 `tested`), G-WEB6 `tested`, G-JOINT1 `tested`, G-CLOUD6 `not_run`. `accepted:false`.

Chi tiết nằm trong chỉ mục bằng chứng (đã gỡ khỏi cây, xem dòng đầu tệp này; archive thô vẫn ở `robot/evidence-archive/arm-a1-track-8da6b3fb/`).

Commit tài liệu này đổi source commit theo đường dẫn, nên không còn trùng pin `8da6b3fb`. Tuple của record vẫn là `8da6b3fb` / `958cb321`. Pin không đổi trong commit này. Trước khi gộp hoặc phát hành cần pin lại theo quy trình.

## Record tuyến A1 trong chuỗi phát hành (13/12/2026)

Đây là bước 38–39 của chuỗi phát hành `9fba2c53`. Baseline là `a0-candidate-02`.
- Tuple: source `9fba2c53`, Lab `91528668`, darwin-arm64, `identityStable: true`.
- Thư mục thô: `robot/evidence-archive/release-chain-9fba2c53/a1-7525e01f/`. Tên thư mục cố định trong driver.
- Bản chép trong cây: [`records/a1-track-qualification.json`](../evidence/arm-track/a0-candidate-02-9fba2c53-lab-9152866-2026-12-13/README.md#record-tuyến-a1-bước-3839).
- Recorder và reader đều exit 0, reader trả `{"problems":[]}`.
- Gate:
  - G-KIN1 `tested`.
  - **G-FEA1 `failed`.** Trạm `handoff` mang `CLEARANCE_LOW`: `link-6:tray` cách 0,013702875906487742 m, ngưỡng 0,02 m. Số này trùng mốc 13,7 mm.
  - G-WEB6 `tested`, G-JOINT1 `tested`, G-CLOUD6 `not_run`.
  - `accepted:false`.
- Kết quả G-FEA1 `failed` là đúng và được ghi nguyên. Record `8da6b3fb` / `958cb321` giữ nguyên.

## Còn mở

1. **FEA03 / G-FEA1:** trạm giao của fixture cách khay 13,7 mm, dưới ngưỡng 20 mm. Các số đo cần lấy nằm ở [Số đo cần lấy cho trạm giao](#số-đo-cần-lấy-cho-trạm-giao). Đo hay đổi bố trí là quyết định của người dùng.
2. **Việc tiếp theo: đo** khay, pose bàn giao và đường bao link 6, theo [Số đo cần lấy cho trạm giao](#số-đo-cần-lấy-cho-trạm-giao). Kết quả đo quyết định có cần đổi bố trí không. Record `8da6b3fb` / `958cb321` là mốc để so.
3. **Gộp vào `main`, push, deploy:**
   - Schema hash đổi (`30e144b0…` thành `7a8e6f9b…`), portable tools digest đổi (`f3f06f73…` thành `842b2f4b…`).
   - Vì vậy bản phát hành cần pin lại và, theo lệnh, deploy lại Cloud Run. Cloud Run hiện báo `50d8b63d`.
   - G-CLOUD6 vẫn `not_run`.
4. **Ký:** chỉ người dùng.

