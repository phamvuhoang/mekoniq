# Plan R6 — Đánh giá mặt bằng (Venue Readiness)

**Spec:** [MKQ-ENG-R6-01](../hardware-electrical/design/06-r6-venue-readiness-spec.md) · **Lập:** 02/12/2026 (S00) · **Nhánh:** `main` trực tiếp · **Trạng thái:** đang triển khai.

Plan này gắn mỗi yêu cầu R6-01…R6-12 với case, gate, lệnh kiểm và artifact. Các quyết định chi tiết nằm cạnh yêu cầu liên quan, đánh số `P-xx`. Spec đã có D01–D11; `P-xx` là lựa chọn triển khai trong phạm vi spec. Đổi metric, dung sai hay phạm vi gate thì người dùng quyết.

## 1. Baseline (S00, 02/12/2026)

| Mục | Giá trị |
|---|---|
| `main` local = `origin/main` | `12d2f086` (cây sạch) |
| Identity theo path | source `e4dadcab`, Lab `7b965a64` (pin Lab = `e4dadcab`) |
| CI của `12d2f086` | run 46804382520: bốn job xanh, `verify` còn chạy lúc lập plan (cập nhật ở status) |
| R5 | `r5-candidate-04`, 43/48 tested, `accepted:false`, sidecar bảy gate; G-VIO1, G-CLOUD3 bị cắt; CLD06 chuyển sang R6 |
| Cloud Run | ghi ở R5: `00008-dkf` phục vụ `e4dadcab`, rollback `00007-q9t` (kiểm lại bằng `GET /lab/v2/health` trước khi lập thủ tục release) |
| Đĩa | 31 GiB trống (93%). Một chuỗi đầy đủ kiểu R4/R5 cần khoảng 12 GB, phải đo lại trước S11 |
| Hash schema đóng băng | `lab-project-v2` `29737e45…` (= baseline R2a), `navigation-scene-v1` `e01a0899…`, `navigation-model-2d-v1`, `robot-physical-model-v1`, `engineering-component` (golden ở `tests/fixtures/venue/legacy-golden.json`) |

**Đường hiện tại từ project tới scene.** Lab gửi `EngineeringProject` (`runtimeProject: LabProjectV2` + `assembly`). Luồng xử lý:

1. `compileEngineeringProject` (`engineering/gateway.ts`)
2. `resolveAssembly` → `prepareEngineeringCompileInput`
3. profile `engineering-irsim-2d-v1` → `createNavigationCompiler`
4. `projectPhysicalModel` → `projectNavigationModel` (footprint là bao lồi)
5. `compileNavigationScene`: 4 tường biên cộng vật cản **chữ nhật** từ `world.obstacles`, trạm lấy từ `points`/`handoffPoints`
6. Python `irsim_worker.compile`: YAML IR-SIM sinh từ scene, đã nhận được đa giác
7. bundle đã băm → run qua `engineeringRef`

## 2. Quyết định triển khai

| ID | Quyết định | Lý do |
|---|---|---|
| P-01 | Mô hình mặt bằng là tài liệu mới `venue-spatial-model-v1.schema.json`. Nó được gắn vào **`engineering-project` qua trường tùy chọn `venue`** (nhúng nguyên mô hình đã niêm phong). Không có trường này thì project giữ nguyên byte, digest và scene. `lab-project-v2` và `navigation-scene-v1` không đổi | Hai schema đóng băng. Tiền lệ `driveExperimentId` (R4) thêm trường tùy chọn vào `engineering-project` |
| P-02 | `digest` = SHA-256 RFC 8785 của tài liệu với trường `digest` bị bỏ (`sealDocument`, giống `sceneDigest`). Admission tính lại, lệch thì `VENUE_DIGEST_MISMATCH` | Một quy tắc băm cho mọi tài liệu engineering |
| P-03 | Revision: `nextVenueRevision(history, imported)` cấp revision = max+1 cho cùng `id`. `as_observed` có `basedOn` trỏ tới một revision `as_designed`. Nhập lại thiết kế không bao giờ thay bản `as_observed`; lịch sử chỉ thêm | D02 |
| P-04 | Khung: đơn vị m, góc dưới trái của bao `outline` phải ở (0, 0), sai thì `VENUE_FRAME_NOT_ORIGIN`. Bộ nhập dời gốc và ghi ma trận vào `frame.fromSource` | World cũ bắt đầu ở (0, 0) |
| P-05 | Phép chiếu world: `id`/`revision` = của mô hình; `width`/`height` = bao của `outline`; `points` lấy từ `stations`; `handoffPoints` có id `<station>.handoff`, `[x, y, 0]`, yaw; `obstacles` là hình chữ nhật bao của từng tường và vật cản (sắp theo id). Vượt 200 thì `VENUE_TOO_COMPLEX`. Project có `venue` mà `runtimeProject.world` khác phép chiếu (so canonical JSON) thì `VENUE_WORLD_MISMATCH` | §5 spec |
| P-06 | Scene: vật cản gồm phần lồi của tường, vật cản cắt dải cao robot, đa giác chắn lối mở `closed`, **hai má cửa** (mỗi bên rộng `(đoạn − clearWidth)/2`, chính là cách áp bề rộng thông thủy vào hình học), vùng `blocked`, và mỗi cạnh `outline` làm một dải dày 0,1 m phía ngoài. Đa giác lõm được tách theo tam giác hóa ear-clipping rồi gộp Hertel–Mehlhorn. Id phần là `<element>#<k>`. Vượt 500 thì `VENUE_TOO_COMPLEX`. Vùng `speed_limit`/`directed` không vào scene (ghi giới hạn; zone của scene là vùng đặt chỗ) | §5 spec; trục tách chỉ đúng với lồi |
| P-07 | Dải cao robot = [min z, max z] của các primitive va chạm trong khung drive, tính từ physical model (`robotHeightBandM`). Vật cản và tường có dải cao không cắt dải đó thì không vào scene và không vào bộ kiểm | §5 spec |
| P-08 | Dấu vết mô hình trong evidence: world của scene mang `id`/`revision` của mô hình; bundle có thêm `venue-spatial-model.json`. Evidence VEN04 đọc lại id, revision, digest từ bundle của run và đối chiếu với scene. Schema evidence run không đổi | R6-03 |
| P-09 | Bộ kiểm khoảng hở (`venue/clearance.ts`, hàm thuần TS): lưới của policy (`gridResolutionM`, 0,05 m). Trường khoảng cách chính xác tới đa giác, có trần `capM = R + c + 2·res`. Đường rộng nhất (maximin, 4 lân cận, xếp hàng tất định). Sai số lưới cho bề rộng `e = √2·res` (0,0707 m với policy mặc định): bề rộng thật nằm trong [đo − res, đo + √2·res], lấy cận đối xứng bảo thủ | D07 |
| P-10 | Ngưỡng: `W` = bề ngang nhỏ nhất của footprint (rotating calipers trên bao lồi), `R` = bán kính ngoại tiếp quanh gốc drive (giống planner), `c` = `safetyMarginM` của policy. Nhánh kết quả theo đúng bảng §6. `aligned_only` và `free_rotation` còn phải có đường từ planner `grid-diff-v1` (gọi qua `createNavigationController(...).route`). Planner không tìm được đường thì `blocked` với lý do `planner_no_path`; vượt ngân sách planner thì `needs_survey` với lý do `planner_budget` | D06, §6 |
| P-11 | **D04 áp cho cửa:** cơ sở `nominal` có biên ±0,05 m, `assumed` ±0,10 m, `measured`/`derived` 0. Nút thắt **dính một lối mở** khi điểm nút thắt cách đoạn cửa ≤ `clearWidth/2 + res`. Nếu nút thắt dính cửa có cơ sở yếu và `|bề rộng − ngưỡng| ≤ e + biên` với một trong hai ngưỡng thì kết quả là `needs_survey`, lý do `weak_basis_near_threshold`. Cửa yếu nhưng xa ngưỡng thì giữ nhánh tính được, kèm ghi chú cơ sở. Ngoài cửa: trong `e` của một ngưỡng thì `needs_survey`, lý do `within_grid_error` | Hiểu "trong biên của ngưỡng" của D04 khớp với bảng §6. Test sát ngưỡng khóa hành vi |
| P-12 | Hai phần tử giới hạn: phần tử gần nhất tại ô nút thắt, và phần tử gần nhất có hướng điểm gần nhất lệch > 90° so với phần tử đầu. Mỗi phần tử kèm `sourceRef`. Phần do bộ chiếu sinh ra (má cửa, chắn cửa, dải outline) mang id phần tử gốc | §6 |
| P-13 | Cặp trạm: mỗi trạm `kitchen` (không có thì `parking`) tới mỗi trạm `table`/`coffee_pickup` có handoff; đứng ở handoff của cả hai đầu. Trạm thiếu handoff là issue, không bị suy đoán | §6 |
| P-14 | Báo cáo `VenueReadinessReportV1` là JSON có schema và digest, dựng trong runtime từ `(mô hình, robot, policy, kết quả)`; ba ngôn ngữ do Lab render, chữ thuộc Lab. Báo cáo ghi loại revision, giả định, giới hạn cố định (D10) và **không** có từ khóa an toàn (test cấm cụm "an toàn"/"safe"/"安全" ngoài câu giới hạn) | R6-07 |
| P-15 | So đội: hai kịch bản đã đăng ký `IR-VEN01` (1 robot) và `IR-VEN02` (2 robot), **cùng** danh sách đơn (4 đơn tới bàn 0–3, tick cố định), xác nhận scripted, seed 61. Số đo lấy từ report của run: thời gian từng đơn, makespan, quãng đường. Chạy hai lần, digest kết quả phải trùng | D11, R6-08 |
| P-16 | IFC: tool Python `robotics/venue-import` (IfcOpenShell 0.9.0.post1 + shapely, Python 3.11) trong `.venv-spatial` dựng từ `requirements.lock` có hash. Tool không nằm trong closure portable và không vào image runtime. Fixture IFC do `gen_tiny_ifc.py` của dự án tự sinh, kiểm byte bằng sha256 trong test. Runtime chỉ nhận JSON mô hình đã sinh | D09 |
| P-17 | Vẽ lại trên ảnh: tỉ lệ = khoảng cách thật / khoảng cách pixel giữa hai điểm. Một kích thước kiểm độc lập lệch quá `max(2%, 0,05 m)` thì `TRACE_SCALE_MISMATCH`, kèm số đo và gợi ý đo lại. Ảnh không vào mô hình; chỉ sha256 và kích thước ảnh vào `sources[]` | R6-10 |
| P-18 | Lab: trang mới `#venue` (Mặt bằng). Trình vẽ SVG dùng chung cho dựng tay và vẽ trên ảnh; nhập JSON mô hình (đầu ra IFC); chọn thiết kế robot từ kho engineering; gọi runtime `POST /lab/v2/venue/admit`, compile robot + mặt bằng, rồi `POST /lab/v2/venue/report` (báo cáo dựng từ bundle); giải thích; so đội qua run IR-SIM thật; in bằng `@media print`; xuất JSON/HTML | R6-11 |
| P-19 | Cloud: route `venue/admit` và `venue/report` nằm trong runtime, nên có trong image. Báo cáo cần bundle `engineering-irsim-2d-v1`, mà bộ compile đó chạy worker Python IR-SIM: từ S11 image cài `.venv-irsim` theo lock (hash) và bật `MEKONIQ_LAB_IRSIM=1`. Không có route nhập IFC, tool IFC không vào image | D09 |

## 3. Ma trận yêu cầu → case → gate → lệnh → artifact

| Yêu cầu | Case | Gate | Lệnh kiểm (host) | Artifact |
|---|---|---|---|---|
| R6-01 schema, admission, project cũ giữ byte | VEN01 | G-VEN1 | `vitest tests/unit/venue-contracts.test.ts tests/unit/venue-legacy-bytes.test.ts` (Mac) | `suites/VEN01/*.json` |
| R6-02 phép chiếu tất định, tách lồi, cửa đóng | VEN02 | G-VEN1 | `vitest tests/unit/venue-projection.test.ts` (Mac) | idem |
| R6-02 giới hạn, dữ liệu sai | VEN03 | G-VEN1 | `vitest tests/unit/venue-limits.test.ts` (Mac) | idem |
| R6-03 FD01 trên mặt bằng nhập | VEN04 | G-VEN1 | `vitest tests/integration/venue-irsim.test.ts -t VEN04` (Mac, `.venv-irsim`) | `venue-mission.json` (id, revision, digest, sceneDigest, bundleDigest, outcome) |
| R6-04 bề rộng giải tích | CLR01 | G-CLR1 | `vitest tests/unit/venue-clearance.test.ts -t CLR01` | idem |
| R6-05 năm kết quả, đổi footprint | CLR02 | G-CLR1 | `-t CLR02` | idem |
| R6-05 đóng cửa đổi đường và lý do | CLR03 | G-CLR1 | `-t CLR03` | idem |
| R6-06 truy nguồn, cơ sở yếu sát ngưỡng | CLR04 | G-CLR1 | `-t CLR04` | idem |
| R6-07 nội dung báo cáo, ba ngôn ngữ, giới hạn | RDY01 | G-RDY1 | `vitest tests/unit/venue-report.test.ts` + Lab `tests/unit/venue-editor.test.ts` (phần báo cáo) | idem |
| R6-07 in và xuất | RDY02 | G-RDY1 | Lab Playwright `venue-print.spec.ts` (print media, PDF, tải JSON/HTML) | Playwright JSON |
| R6-08 so 1 và 2 robot, lặp lại trùng | RDY03 | G-RDY1 | `vitest tests/integration/venue-irsim.test.ts -t RDY03` (Mac, `.venv-irsim`) | `fleet-comparison.json` |
| R6-09 IFC giữ id và đơn vị | IMP01 | G-IMP1 | `.venv-spatial/bin/python -m pytest robotics/venue-import/tests -k imp01` (Mac) | pytest JSON |
| R6-09 dữ liệu lỗi dừng có lý do | IMP02 | G-IMP1 | `-k imp02` | idem |
| R6-09 hai lần nhập trùng digest | IMP03 | G-IMP1 | `-k imp03` | idem |
| R6-10 vẽ trên ảnh, phát hiện tỉ lệ sai | IMP04 | G-IMP1 | `vitest tests/unit/venue-trace.test.ts` + Lab `tests/unit/venue-editor.test.ts` | idem |
| R6-11 hành trình người dùng | WEB14 | G-WEB4 | Lab `test:irsim-e2e -- tests/e2e/irsim-venue-journey.spec.ts` (runtime thật) | Playwright JSON |
| R6-11 ba ngôn ngữ × 390/1024/1440 × axe | WEB15 | G-WEB4 | Lab `venue-a11y.spec.ts` | idem |
| R6-11 báo cáo mẫu mở offline | WEB16 | G-WEB4 | Lab `venue-sample-offline.spec.ts` (chặn mạng ngoài) | idem |
| R6-12 qualification một tuple | REG07 | G-REG7 | đọc lại `r5-candidate` **cùng tuple** (chuỗi đầy đủ; xem §5) | record lồng |
| R6-11 image x86-64 có route venue, kết quả trùng Mac | CLD07 | G-CLOUD4 | workflow `r6-cld-native.yml` trên image CI x86-64 (cần push) | artifact workflow |
| R6-11 Cloud Run phục vụ `venue/report`, digest trùng Mac | CLD08 | G-CLOUD4 | `scripts/record-r6-cloud.mjs` với revision đã deploy (cần lệnh deploy) | supplement |
| R6-11 image không có tool IFC, runtime từ chối IFC | CLD09 | G-CLOUD4 | kiểm image CI (danh mục file, `POST` thân IFC → 4xx) | artifact workflow |

Ca bị skip là `not_run`. CLD07–CLD09 chỉ `tested` khi có bằng chứng từ x86-64 thật; Mac hay Linux arm64 không thay thế được.

## 4. Task

| Task | Nội dung | Đầu ra |
|---|---|---|
| S00 | Baseline, golden giữ byte, plan này | `tests/unit/venue-legacy-bytes.test.ts`, `tests/fixtures/venue/legacy-golden.json` |
| S01 | Schema, types, admission, digest, revision | `venue-spatial-model-v1.schema.json`, `packages/lab-runtime/src/venue/contracts.ts` |
| S02 | Tách lồi, phép chiếu world/scene, compiler nhận venue | `venue/geometry.ts`, `venue/projection.ts`, `navigation-compiler.ts` |
| S03 | Fixture mặt bằng nhập + FD01 qua IR-SIM | `tests/fixtures/venue/*`, `venue-irsim.test.ts` |
| S04–S05 | Bộ kiểm khoảng hở, kết quả, giải thích | `venue/clearance.ts` |
| S06 | Báo cáo + schema | `venue-readiness-report-v1.schema.json`, `venue/report.ts`, route |
| S07 | `IR-VEN01/02`, so đội | `scenario-registry.ts`, `venue/fleet.ts` |
| S08 | Tool IFC, lock, fixture tự sinh | `robotics/venue-import/` |
| S09 | Vẽ trên ảnh | `venue/trace.ts`, editor Lab |
| S10 | Trang Lab, báo cáo mẫu, e2e | `apps/lab/src/ui/venue-page.ts`… |
| S11 | Bảng case, recorder, reader, guard, runbook, chuỗi | `scripts/sim-extension-r6.mjs`, `record-sim-extension-r6.mjs`, `r6-readback.mjs`, `docs/operations/r6-qualification.md` |

## 5. Qualification và cloud

- REG07 theo luật repo: chuỗi đầy đủ trên tuple R6. Chuỗi gồm Lab regression → IR-SIM → r1 → r1.1 → r2a → r2b → r4 → r5 → r6, cây sạch, retained inputs như driver R5 v10. Trước khi chạy phải đo lại đĩa và thời gian, kiểm port 4175/4176, Supabase, màn hình mở khóa.
- G-CLOUD4 (CLD07–09) cần image CI x86-64. Workflow `r6-cld-native.yml` chạy khi push **nhánh** `r6/cld-native` ở source commit (như `r5/cld05` của R5), không phải `main`; vẫn là một lần push nên **phải chờ quyết định của người dùng**. CLD08 cần thêm lệnh deploy Cloud Run. Bảng thực tế có 22 case (VEN 4, CLR 4, RDY 3, IMP 4, WEB 3, REG 1, CLD 3); runbook `docs/operations/r6-qualification.md`.
- CLD06 (từ R5) được theo dõi riêng trong status R6. Kết quả của nó không mở hay đóng G-CLOUD4, và ngược lại.

## 6. Việc ngoài phạm vi

Theo §8 của spec. Thêm: vùng `speed_limit`/`directed` chỉ được lưu và hiển thị, không vào scene (P-06). Người dùng không vẽ được nhiều tầng.
