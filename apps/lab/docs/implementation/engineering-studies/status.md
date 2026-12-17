# EM0/EM1 (MKQ-ENG-EM-01): trạng thái thực thi

Spec: `robot/docs/2026-12-11-roadmap-v9/04-engineering-studies-spec.md`. Plan: `plans/02-engineering-studies.md` cạnh đó, Task 0–12.

- Nhánh `eng/em-studies`, worktree `robot/worktrees/em-studies`, tách từ `main` `be16d253` (bằng `origin/main`). Ba lượt chạy ngày 15/12 dùng SHA `767f5e3d`; ba lượt ngày 16/12 dùng SHA `70663828`. Commit chứa file này đến sau các lượt đó.
- Chỉ sửa `apps/lab/`. Pin giữ nguyên: `config/source-runtime.lock.json` vẫn ở source `9fba2c53`, artifact `2b5ab80d…`.
- **K1:** chủ dự án duyệt cột tiếng Việt của "Bảng câu chữ" ngày 14/12/2026, như plan viết.
- **Đã merge fast-forward vào `main` ở `f5256ffd` ngày 17/12/2026 (push lúc 2026-12-17T08:50:16Z; kết quả kiểm production ở mục "Quyết định ngày 17/12/2026 và phát hành"). Không cần record phát hành (TQ-02). Chưa ai accepted.** Không có recorder, record hay sidecar nào được ghi.

## Case

`tested` nghĩa là test nêu tên đã đạt trong `lab-vitest.json` hoặc `lab-pw-browser.json` của lượt trên `767f5e3d`. Đường dẫn tính từ `apps/lab/`.

| Case | Trạng thái | Chứng bằng |
|---|---|---|
| EMS01 ba model đồng nhất thứ nguyên, năm seed; bản khai sai thì không qua | tested | `tests/unit/study-models.test.ts` |
| EMS02 miền và ràng buộc khai trùng hàm tính ở mọi biên, kể cả tổng tỉ lệ bằng 1 | tested | `study-models.test.ts` |
| EMS03 đơn vị lạ, sai thứ nguyên, `deg` cho hiệu suất, `mm` và `deg` được đổi | tested | `study-document.test.ts` |
| EMS04 tên lạ, tên thiếu, trường `result`, khoảng không chứa giá trị | tested | `study-document.test.ts`; `study-evaluate.test.ts` (thiếu thành `MISSING_INPUT`) |
| EMS05 ví dụ §5.8: ba đầu ra, biên dư, thứ tự sáu tham số | tested | `study-sensitivity.test.ts` |
| EMS06 tất định, kết quả không có boolean | tested (kiểm `evaluateStudy` trên mẫu truyền động; kết quả độ nhạy và hỏi ngược không được quét boolean) | `study-evaluate.test.ts` |
| EMS07 `tested`, `failed`, `NO_REQUIREMENT`, `MISSING_INPUT` | tested | `study-evaluate.test.ts` |
| EMS08 một `assumed` giữa các `measured` cho `assumed` | tested | `study-evaluate.test.ts` |
| EMS09 xếp hạng: đổi kết quả kiểm đứng trên; không khoảng thì không xếp | tested | `study-sensitivity.test.ts` |
| EMS10 hỏi ngược: năm trạng thái | tested | `study-sensitivity.test.ts` |
| EMS11 nạp từ thiết kế mẫu; `estimateSummary` không đổi | tested | `study-from-design.test.ts`; `engineering-estimates.test.ts` (snapshot chụp trên code cũ) |
| EMS12 nguồn chỉ được giữ khi thiết kế đang mở trích; digest không đổi | tested (vế digest đúng theo cách dựng: digest chỉ tính từ tài liệu) | `study-evaluate.test.ts` |
| EMS13 thang của `study`; LAD07 thêm một dòng, là thay đổi duy nhất trong test cũ của thang | tested | `study-ladder.test.ts`, `ladder.test.ts` |
| EMS14 `energy-v1`, pha chờ, `OUTSIDE_MODEL_DOMAIN`, `continuousTorqueStatus` | tested | `study-evaluate.test.ts` |
| WEB40 `#studies` không runtime: sửa bằng bàn phím thì kết quả, "cần đo trước" và thang cùng đổi | tested (sửa bằng bàn phím được khẳng định trên cả ba mẫu từ 15/12) | `tests/e2e/studies-page.spec.ts` |
| WEB41 xuất rồi nhập cùng digest; tệp sai đơn vị hiện mã và đường dẫn; thẻ HTML hiện thành chữ | tested | `tests/e2e/studies-file.spec.ts` |
| WEB42 ba ngôn ngữ, ba bề rộng, axe, Tab | tested, **trừ hai phần:** "axe không báo lỗi" chỉ khẳng định mọi mức bên trong `[data-testid=studies]`, phần còn lại của trang chỉ serious và critical; Tab chỉ được kiểm ở một trạng thái (mẫu truyền động, EN, viewport mặc định) và chỉ với điều khiển bên trong trang nghiên cứu | `tests/e2e/studies-a11y.spec.ts` |

`G-EM1` và `G-WEB13`: **đạt theo chủ dự án, 17/12/2026.** Căn cứ: 17 case `tested` trên `70663828` (`em-studies-followup2-20261216T110158Z`) và `ci.yml` xanh trên nhánh ở `f5256ffd` (lượt 49782739393, attempt 2; `em-studies-ci-20261217T064559Z`). Không có record, không có sidecar, không ai accepted.

## Quyết định ngày 15/12/2026 (chủ dự án)

| Số | Quyết định | Commit |
|---|---|---|
| 1 | Chuỗi tiếng Việt chưa duyệt được duyệt như viết, trừ hai câu (mục dưới), sửa cả bản Nhật và Anh cho khớp | `68e78b4c`, `767f5e3d` |
| 2 | Không tính được đầu ra nào thì mức tham số để trống (—) và bậc 3 không mang nhãn mức | `da475ce8` |
| 3 | `Wh` không còn được nhận cho mô-men: `N·m` mang −1 trên trục góc. Thay P18 của plan | `448ba5fc` |
| 4 | Tệp nhập được dùng mã ghi chú của Lab; ghi chú tối đa 500 ký tự, mã `SOURCE_INVALID` | `9278547b` |
| 5 | Không sửa `engineeringEstimateInputs` trong EM | — |
| 6 | Thêm test bàn phím cho mẫu năng lượng và quãng dừng; giữ phạm vi axe của WEB42 | `3b0b456b` |
| thêm a | Lỗi khi vẽ lại sau khi mở bản nháp không còn bị `catch` rỗng nuốt | `cc8e4aee` |
| thêm b | Không in nhãn đơn vị khi đơn vị là `1` | `e759ef0b` |
| thêm c | Thẻ Kết quả hiện nhãn đã dịch cho mẫu và cho "Từ thiết kế đang mở"; tiêu đề chỉ hiện với tệp nhập | `69b5f83c` |
| thêm d | Giá trị thanh trượt làm tròn 12 chữ số có nghĩa, rồi kẹp trong khoảng của nó | `aee635a3` |

`ES-20` của spec chưa ghi thứ nguyên góc của `N·m`; spec không được sửa trong lượt này.

## Câu chữ đã duyệt (tiếng Việt), kèm Nhật và Anh như trong code

Bản Nhật và Anh chưa ai soát. `{v}` là giá trị kèm đơn vị; đơn vị `1` không được in trong câu.

| Nơi / mã | Tiếng Việt | 日本語 | English |
|---|---|---|---|
| Dòng luôn hiện | Phép tính trên model giả định. Không phải mô phỏng, không phải số đo. | 仮定したモデル上の計算です。シミュレーションでも測定値でもありません。 | A calculation on an assumed model. Not a simulation, not a measurement. |
| `tested` | đạt trong model này | このモデルでは合格 | met in this model |
| `failed` | không đạt trong model này | このモデルでは不合格 | not met in this model |
| `not_run` | chưa kiểm | 未検査 | not checked |
| `STUDY_NOT_DRAWN` | Nghiên cứu là phép tính, không có gì để vẽ | 検討は計算であり、描画するものがありません | A study is a calculation; there is nothing to draw |
| `NO_REQUIREMENT` | Nghiên cứu chưa có yêu cầu, nên chưa có gì để kiểm | 検討に要求がないため、検査するものがありません | The study has no requirement yet, so there is nothing to check |
| `MISSING_INPUT` | Còn đầu vào thiếu | 不足している入力があります | Some inputs are missing |
| `OUTSIDE_MODEL_DOMAIN` | Tham số nằm ngoài miền của model | パラメーターがモデルの適用範囲外です | A parameter is outside the domain of the model |
| `REQUIREMENT_NOT_MET` | Yêu cầu không đạt trong model này | このモデルでは要求を満たしません | The requirement is not met in this model |
| `NO_LINKED_RUN` | Chưa có run nào nối với nghiên cứu này | この検討に紐づく実行はまだありません | No run is linked to this study yet |
| `found` | Yêu cầu vừa đạt ở {v} | {v}で要求がちょうど満たされます | The requirement is just met at {v} |
| `met_at_both_ends` | Đạt ở cả 64 điểm đã quét từ {min} tới {max}. Không thấy biên trong khoảng | {min}から{max}まで走査した64点すべてで合格。範囲内に境界は見つかりません | Met at all 64 points scanned from {min} to {max}. No boundary seen in the range |
| `not_met_at_both_ends` | Không đạt ở cả 64 điểm đã quét từ {min} tới {max}. Không thấy biên trong khoảng | {min}から{max}まで走査した64点すべてで不合格。範囲内に境界は見つかりません | Not met at any of the 64 points scanned from {min} to {max}. No boundary seen in the range |
| `multiple_boundaries` | Có {n} biên trong 64 điểm đã quét. Biên đầu tiên tính từ {min}: {v} | 走査した64点の中に境界が{n}個あります。{min}から数えて最初の境界: {v} | {n} boundaries among the 64 scanned points. The first one counting from {min}: {v} |
| `outside_domain` | Một điểm quét nằm ngoài miền của model. Không tìm biên | 走査点の一つがモデルの適用範囲外です。境界は探しません | A scanned point is outside the domain of the model. No boundary is searched |
| Giới hạn phương pháp | Mỗi lần đổi một tham số. Không nói gì về hai tham số cùng đổi. | 一度に1つのパラメーターだけを変えます。2つが同時に変わる場合については何も示しません。 | One parameter changes at a time. This says nothing about two changing together. |
| Ô trống từ thiết kế | thiết kế chưa khai | 設計に記載なし | not stated by the design |
| Nhãn tệp | do công cụ soạn | ツールが作成 | drafted by a tool |
| Ghi chú `EDITED_ON_PAGE` | đã sửa tay trên trang | このページで手動編集 | edited by hand on the page |
| Ghi chú `EXAMPLE_VALUE` | số ví dụ | 例示の数値 | example value |
| Mục không khoảng | Chưa khai khoảng | 範囲が未宣言 | No range declared |
| Tiêu đề danh sách | Cần đo trước | 先に測定する項目 | Measure first |
| Nút | Tìm biên | 境界を探す | Find the boundary |
| Tên đối tượng của thang | Nghiên cứu kỹ thuật | 技術検討 | Engineering study |

## Chuỗi tiếng Việt duyệt ngày 15/12/2026

Không nằm trong bảng trên. Chủ dự án duyệt như viết ngày 15/12, với hai câu đã sửa dưới đây. Bản Nhật và Anh chưa ai soát.

- Điều hướng và liên kết: `Nghiên cứu kỹ thuật` (tên mục điều hướng và tiêu đề trang; cùng chữ với tên đối tượng đã duyệt, nhưng chỗ dùng này không có trong bảng), `Xem thiết kế có đủ không với các con số đang có, và con số nào đáng đo trước.` (câu dẫn của trang), `Mở trong Nghiên cứu kỹ thuật` (liên kết ở trang Lắp ráp).
- Ô bằng chứng của thang: `Nghiên cứu`, `Model`, `Biên dư`.
- Thanh công cụ và bố cục: `Model`, `Năng lượng`, `Quãng đường dừng` (tên model; model truyền động dùng lại `Truyền động` của thang), `Mẫu`, `Từ thiết kế đang mở`, `Nhập tệp`, `Xuất tệp`, `Tham số`, `Kết quả`, `Yêu cầu`, `Khoảng từ`, `tới`, `Ghi chú`, `Mức tham số`, `Giả định của model`, `Biên dư`, `Độ lệch`, `Yêu cầu ở hai đầu khoảng`, `Không có tham số giả định nào có khoảng để xếp hạng`, `Vấn đề` (cũng ghép thành `Nhập tệp · Vấn đề`).
- Tên tham số: `Khối lượng`, `Gia tốc`, `Hệ số cản lăn`, `Độ dốc`, `Bán kính bánh`, `Số bánh dẫn động`, `Tỉ số truyền`, `Hiệu suất truyền động`, `Mô-men liên tục của motor`, `Điện áp pin`, `Dung lượng pin`, `Phần dung lượng dùng được`, `Hệ số suy giảm`, `Tỉ lệ thời gian di chuyển`, `Tỉ lệ thời gian làm việc`, `Công suất khi di chuyển`, `Công suất khi làm việc`, `Công suất khi chờ`, `Số giờ cần chạy`, `Tốc độ`, `Thời gian phản ứng`, `Gia tốc hãm`, `Khoảng trống cho phép`.
- Tên đầu ra: `Lực kéo`, `Mô-men bánh`, `Mô-men motor`, `Năng lượng dùng được`, `Công suất trung bình`, `Thời gian chạy`, `Quãng đường dừng`.
- Ghi chú của Lab: `đã nhập tay trên trang`, `giả định của thiết kế`, `tổng khối lượng các link`, `trung điểm khoảng điện áp của cổng`, `không đọc được nguồn trong thiết kế`, `đặt cứng trong design/engineering-estimates.ts`.
- Câu giả định của model: `Model lực kéo ở bánh xe, coi như gần tĩnh`; `Mô-men đỉnh không chứng minh được khả năng chạy liên tục`; `Không khẳng định gì về độ bám, nhiệt hay nghiệm thu phần cứng`; `Công suất đo tại pin`; `Chu kỳ làm việc không đổi; chưa kiểm chứng trên phần cứng`; `Tốc độ không đổi trong thời gian phản ứng`; `Hãm với gia tốc không đổi tới khi dừng`; `Không khẳng định gì về độ dốc, tải hay mặt sàn`.

Mã vấn đề hiện nguyên mã, không có câu tiếng Việt: `UNIT_UNKNOWN`, `UNIT_DIMENSION_MISMATCH`, `VALUE_NOT_FINITE`, `VALUE_NOT_INTEGER`, `VALUE_OUT_OF_DOMAIN`, `RANGE_NOT_ALLOWED`, `RANGE_INVALID`, `RANGE_INCOMPLETE`, `SOURCE_INVALID`, `SOURCE_NOT_IN_DESIGN`, `SOURCE_KIND_LOWERED`, `FIELD_UNKNOWN`, `FIELD_INVALID`, `NOT_AN_OBJECT`, `MODEL_UNKNOWN`, `PARAMETER_UNKNOWN`, `REQUIREMENT_INVALID`, `JSON_INVALID`, `FILE_TOO_LARGE`, `FILE_UNREADABLE`, `DESIGN_UNIT_UNUSABLE`. Câu chi tiết đi kèm mã chỉ có tiếng Anh. Tiêu đề tài liệu chỉ hiện với tệp nhập.

## Lệnh đã chạy (15/12/2026, Mac, Node 24.22.2, SHA `767f5e3d`)

| Lệnh | Kết quả |
|---|---|
| typecheck, build, `check:source` | exit 0 |
| `vitest run tests/unit tests/integration` | 1146 đạt, 1 skip, 0 hỏng, 137 tệp |
| `playwright test` (cấu hình mặc định) | 220 đạt, 45 skip, 0 hỏng |
| `node scripts/test-mock-e2e.mjs` với 17 tệp mà lượt mặc định skip | 16 tệp đạt, 1 tệp hỏng; 46 test đạt, 1 hỏng |

Ba lượt cuối chạy trong một lượt nặng `em-studies`: TAKE 2026-12-14T22:21:16Z, RELEASE 22:33:18Z (UTC), exit 1 vì tệp hỏng.

So với các lượt trước:

| Bộ | `9fba2c53` | 14/12 (`d50c1244`) | 15/12 (`767f5e3d`) |
|---|---|---|---|
| vitest đạt / skip | 1061 / 1 | 1136 / 1 | 1146 / 1 |
| Playwright mặc định đạt / skip | 199 / 45 | 218 / 45 | 220 / 45 |

Tăng so với `9fba2c53`: vitest +85 (84 test của EM, 1 test `samples.test.ts` từ `main` `be16d253`); Playwright +21 (test `studies-*`). Skip trùng theo từng tệp.

### 17 tệp cần mã ghép

| Tệp | Test | Kết quả |
|---|---|---|
| `twin-polish` | 10 | đạt |
| `twin-layout` | 9 | đạt |
| `twin-transport` | 7 | đạt |
| `twin-workspace` | 6 | đạt |
| `legacy-campaign` | 3 | đạt |
| `arm-simulation`, `arm-teach-i18n`, `coffee-journey`, `fault-schedule`, `ladder-mock`, `remote-origin`, `service-journey`, `twin-inputs`, `twin-plan01`, `twin-recovery`, `twin-runbar-layout` | 1 mỗi tệp | đạt |
| `twin-replay-inplace` | 1 | **hỏng** |

Không tệp nào tự skip.

### `twin-replay-inplace` hỏng: nguyên nhân

- Bấm "Xem lại" thì trang cuộn từ 0 xuống 378 px (viewport 1280×640, trang cao 1380 px), nên nút "Chi tiết" nằm trên mép màn hình. Test nhấn chuột theo toạ độ (`hold()`) mà không cuộn tới nút, nên cú nhấn trượt và `aria-expanded` không đổi.
- Không do nhánh này: chạy với mã giao diện của `main` cũng hỏng y hệt; bỏ mục điều hướng thứ 10 cũng vậy.
- Bản sao tạm của test chỉ thêm một lệnh cuộn nút vào tầm nhìn thì cả test đạt. Test trong Git không bị sửa.
- Chuỗi phát hành `9fba2c53` không chạy test này (README của chuỗi ghi vậy). Tôi không tìm thấy log nào trong `evidence-archive/` cho thấy nó từng đạt.
- Chrome trên máy tự cập nhật từ 158 lên 159 lúc 05:26 giờ máy, giữa đợt chạy; test này chạy sau đó. Chưa loại được việc Chrome đổi có vai trò, vì không có bản 158 chạy được để so.

## Quyết định ngày 16/12/2026 (chủ dự án) và lượt chạy

| # | Quyết định | Commit |
|---|---|---|
| 1 | Sửa `twin-replay-inplace.spec.ts`: `hold()` gọi `scrollIntoViewIfNeeded()` trước `boundingBox()`; không đổi viewport, thời gian giữ hay khẳng định | `d7979136` |
| 2 | Minor 1 của lượt soát 3: `restoreDraft().then(go, go)` ở nút "Từ thiết kế đang mở"; test đỏ trước (ô giữ 45, sau sửa thành 29.4) | `70663828` |
| 3 | Không sửa gì khác; Minor 4 và các Minor còn lại giữ trong danh sách | — |

Phiên lập kế hoạch đã chạy `twin-replay-inplace` trên `main` `be16d253` nguyên bản (Chrome 159.0.8154.60) và nó hỏng cùng dòng 44 (theo chủ dự án). Lỗi có sẵn trên `main`, không do EM; số đo: trang cuộn 378 px, mép trên nút −296 px.

Ba lượt chạy trong một lượt nặng `em-studies`, SHA `70663828` (TAKE 2026-12-16T11:02:24Z, RELEASE 11:09:29Z, exit 0), Chrome 159.0.8154.60 trước và sau, không đổi giữa chừng:

| Lệnh | Kết quả |
|---|---|
| typecheck, build, `check:source` | exit 0 |
| `vitest run tests/unit tests/integration` | 1146 đạt, 1 skip, 0 hỏng, 137 tệp |
| `playwright test` (mặc định) | 221 đạt, 45 skip, 0 hỏng (thêm 1 test WEB40) |
| `test-mock-e2e.mjs` với 17 tệp | 47 đạt, 0 hỏng, 0 skip; `twin-replay-inplace` đạt |

Bảng 17 tệp ở trên là của lượt 15/12 (`767f5e3d`); lượt 16/12 cả 17 tệp đạt. Bằng chứng: `em-studies-followup2-20261216T110158Z`.

## Quyết định ngày 17/12/2026 và phát hành

- **Lượt `ci.yml` 49782739393 trên nhánh, SHA `f5256ffd`:** attempt 1 (16/12) failure vì `macos-engines` bị huỷ, 0 bước, 15 phút ("The job was not acquired by Runner of type hosted even after multiple attempts"; sáu job còn lại success). Chủ dự án cho chạy lại riêng job đó (`gh run rerun 49782739393 --job 153369898976`); attempt 2 (17/12) success, `macos-engines` 17 bước, 23 phút 47 giây. Bằng chứng: `em-studies-ci-20261217T064559Z`.
- **Phiên lập kế hoạch tự kiểm ngày 17/12 trên `f5256ffd`:** `twin-replay-inplace` đạt; `studies-page.spec.ts` 9/9; bỏ `, go` khỏi `app.ts` thì test restoreDraft đỏ với "45". Log: `planning-20261217T084250Z/checks/`.
- **Quyết định:** G-EM1 và G-WEB13 đạt theo chủ dự án (xem mục gate). Lệnh dứt điểm gồm: merge fast-forward, hai lần push `main`, ba commit kết thúc trong `apps/lab`, sửa `AGENTS.md` §2, dọn worktree. Không gồm: pin lại, deploy Cloud Run, record, ký, sửa `ci.yml`, sửa spec hay plan.
- **Khối B:** `main` fast-forward vào `f5256ffd`, `check:source` đạt (pin `9fba2c53` không đổi); push lần một lúc 2026-12-17T08:50:16Z.
- **Khối C (production):** hai bản build Vercel của `f5256ffd` đều success (`mekoniq-lab` 08:51:06Z, `mekoniq` 08:51:31Z); `/health/live` `{"live":true}`, `/health/ready` `{"ready":true}`; Cloud Run `sourceCommit` vẫn `9fba2c53`. Playwright trên `https://lab.mekoniq.app` (Chrome 159.0.8154.60): `studies-page`, `studies-file` và `studies-a11y` cho 13 đạt, 9 hỏng; 9 hỏng đều là WEB42 axe, do dòng 10 của test chặn mọi địa chỉ ngoài `localhost` nên `page.goto` bị `net::ERR_FAILED`; kết quả này được giữ nguyên. Đổi phép đo theo lệnh chủ dự án: chạy riêng `studies-a11y.spec.ts` bằng bản sao tạm ngoài Git, bộ lọc chỉ thêm gốc `https://lab.mekoniq.app/`, không đổi khẳng định nào: 10/10 đạt (phiên lập kế hoạch cũng chạy độc lập: 10/10 trên production, `planning-20261217T104605Z/checks/`). Sáu ảnh `#studies` (VI, JA, EN; 1440 và 390 px) nằm trong bằng chứng.
- **Khối D:** `5108ebfa` test: khẳng định `failNext` về false ở test restoreDraft (đỏ khi đổi chuỗi dấu hiệu thành chuỗi không có trên trang, xanh khi trả lại); `d32da187` test: `vi.useRealTimers()` vào `finally`; commit này. Kiểm local trước commit: typecheck exit 0; `tests/unit/studies-page.test.ts` 14 đạt; `tests/e2e/studies-page.spec.ts` 9 đạt.
- **Push lần hai và `ci.yml` trên `main`** (lượt của `f5256ffd` và của SHA cuối): ghi ở README của `em-studies-release-20261217T084959Z`.

## Không chạy (`not_run`) và vì sao

- 1 skip của vitest: `tests/integration/twin-telemetry-measure.test.ts` là phép đo tự chọn, chỉ chạy khi có `LAB_TWIN_MEASURE`.
- `offline-bv01`: cần gói offline, ngoài lệnh này.
- `irsim-*`, `webots-*`, `mujoco-*`, `native-run-report`, `arm-teach-journey` nằm ngoài cấu hình mặc định (`testIgnore`).
- Không có record phát hành, không deploy Cloud Run, không pin lại. `ci.yml` đã chạy: xanh trên nhánh ở `f5256ffd`, và kết quả trên `main` ghi ở README của `em-studies-release-20261217T084959Z`. Trang `lab.mekoniq.app` đã được mở bằng Playwright và chụp ngày 17/12 (đọc, không ghi). Trình đọc màn hình và bản Nhật, Anh chưa có người soát.
- Trình đọc màn hình chưa thử. Bản Nhật, Anh và bố cục chưa có người soát.

## Khác plan

| Chỗ | Đã làm | Vì sao |
|---|---|---|
| Yêu cầu (ES-33) | `limit` là bất kỳ tham số đã khai cùng thứ nguyên với đầu ra | Spec cao hơn plan; plan chỉ cho tham số giới hạn |
| Tính và xếp hạng | Đầu ra không hữu hạn là `OUTSIDE_MODEL_DOMAIN`; điểm quét cuối là đúng `max`; đầu khoảng ra ngoài miền vào nhóm một cả khi kết quả kiểm không đổi (ES-55) | Đầu vào hữu hạn vẫn tràn được; làm tròn vượt `max` một ulp |
| Nạp từ thiết kế | Giá trị ngoài miền bị bỏ khỏi tài liệu và báo bằng mã; chỉ component có instance mới trích được nguồn | Không sinh tài liệu tự trượt phép kiểm của nó |
| "Cần đo trước" | Liệt kê `measureFirst`, không phải mọi dòng đã xếp; không có dòng thì hiện một câu thay cho bảng | ES-52 |
| Focus (ES-91) | `app.ts` giữ node của trang nghiên cứu bằng `ui/morph.ts` và có nhánh `focusout`; thêm case WEB40 về bàn phím | `innerHTML` làm mất focus khi Tab |
| Xuất, nhập | `app.ts` xoá ô chọn tệp sau khi nhận; xuất JSON gọn khi bản thụt lề vượt 64 KB; thêm mã `FILE_UNREADABLE` | Chọn lại cùng tệp; mọi tệp xuất phải nhập lại được (ES-89) |
| Bản nháp đã lưu | Trang nghiên cứu mở bản nháp một lần mỗi phiên (`restoreDraft()`); thêm hai case WEB40 | Sửa phát hiện Important của soát 2 |
| WEB42 | Thêm khẳng định axe không vi phạm ở mọi mức trong trang nghiên cứu | Spec chặt hơn plan |
| Số test | 19 test `studies-*`, plan ghi 16 | Thêm case bàn phím và hai case bản nháp |
| Thứ tự Task 12 | Trang status (Step 7) viết trước bước niêm (Step 6) | Để trang nằm trong sổ đã niêm |
| Đơn vị mô-men | `Wh` bị từ chối | Quyết định 15/12, thay P18 |
| Quy trình | Hai lượt soát độc lập theo lệnh của chủ dự án; các lượt chạy lại của Task 1–5 không chạy trước hai lệnh kiểm lượt nặng và chuỗi record | Sơ suất đã ghi trong sổ; từ Task 6 đã kiểm trước mỗi lượt |

## Soát độc lập

| Lượt | Phạm vi | Kết quả |
|---|---|---|
| 1 | `main..00eb152e` (phần tính) | 0 Critical, 0 Important, 13 Minor. Không sửa mã |
| 2 | `main..0f09476f` (thang, trang, xuất nhập, spec e2e) | 0 Critical, 1 Important, 9 Minor. Important I1: sau khi tải lại ở `#studies`, "Từ thiết kế đang mở" đọc bản nháp rỗng. Đã sửa ở `d50c1244`, hai case mới đỏ trước khi sửa |
| 3 (15/12) | `d50c1244^..aee635a3` (commit sửa I1 và lượt sửa nhỏ) | 0 Critical, 0 Important, 4 Minor. Một Minor (câu Nhật) sửa ở `767f5e3d`, commit này không được soát lại |

## Để lại (minor)

Phần tính:
- Thiếu một đầu vào của hàm thì tham số có khoảng không nằm ở danh sách nào; trang chỉ nói còn thiếu đầu vào nào.
- `kind` ghi trong chính `SourceRef` của tệp không chặn nguồn hiệu lực; chỉ mức của thiết kế chặn.
- Đường dẫn trong vấn đề không thoát theo JSON Pointer, nên khoá chứa `/` cho đường dẫn mơ hồ (chuỗi đã được `esc()`).
- Thiếu hẳn khoá `value` bị từ chối bằng `VALUE_NOT_FINITE`, trong khi `value: null` là đầu vào thiếu; chưa có test ghim.
- Đường dẫn thiết kế của khối lượng (`/assembly/instances/…/links/…`) không trỏ tới gì trong thiết kế.
- Test giả định của `energy-v1` so với danh sách viết tay, không so với hàm.
- Đơn vị khối lượng link chỉ báo link xấu đầu tiên.
- Độ dài chuỗi của `SourceRef` đếm theo UTF-16, schema đếm theo code point.
- Chưa có test đổi đơn vị cho tham số giới hạn; phép quét boolean không đi qua độ nhạy và hỏi ngược.

Trang:
- Gõ đủ một khoảng rồi Tab thì bỏ qua thanh trượt vừa tạo (Shift+Tab vẫn tới được).
- Giá trị nạp từ thiết kế giữ số thực thô (`29.399999999999995`) trong ô, tài liệu và tệp xuất. Thanh trượt đã làm tròn.
- Lệch ES-91: câu chi tiết của vấn đề là tiếng Anh ở cả ba ngôn ngữ; lỗi ô chỉ có mã. Ô chọn tệp gốc hiện chữ theo ngôn ngữ trình duyệt.
- Giá trị trong miền nhưng ngoài khoảng bị từ chối bằng `RANGE_INVALID`, mã nói về khoảng trong khi người dùng sửa giá trị.
- Khoảng gõ một phía bị bỏ không báo khi sửa giá trị của cùng tham số.
- Lỗi ở một ô còn lại sau khi sửa ô khác, cạnh một giá trị đang hợp lệ.
- `Number()` nhận `0x10`, `0b11`; `1,5` bị từ chối.
- Có bản nháp đã lưu thì trang vẽ lại hai lần ngay sau khi tải; chữ gõ dở trong khoảnh khắc đó bị đặt lại.
- axe không bắt được việc mất `aria-label` của `<meter>`.
- Cửa sổ 1024 px vẫn một cột (điều kiện tính theo bề rộng khung trang); ở 390 px bảng "cần đo trước" cuộn ngang; `<details>` đóng lại sau mỗi lần vẽ.
- `studies-a11y.spec.ts` ghi cứng `localhost` trong bộ lọc chặn mạng (dòng 10), nên chỉ chạy được trên máy; ngày 17/12 chạy trên production bằng bản sao tạm ngoài Git (thêm đúng một gốc `https://lab.mekoniq.app/`).

Có sẵn từ trước, không sửa:
- `tests/e2e/twin-replay-inplace.spec.ts` hỏng ở 1280×640: đã sửa ngày 16/12 (`d7979136`).
- Các trang khác của Lab cũng mất focus khi Tab sau một thay đổi.
- `engineeringEstimateInputs` bỏ qua `Scalar.unit` (bán kính 100 mm đọc thành 100 m). Trang nghiên cứu đọc đúng đơn vị; khối ước tính ở trang Lắp ráp thì không.

## Câu hỏi cho chủ dự án

1. Ai soát bản Nhật và Anh?

Spec chưa ghi các quyết định ngày 15/12 (ES-20, ES-31, ES-43, ES-91, WEB42); phiên lập kế hoạch sửa theo lệnh riêng.

## Bằng chứng

`robot/evidence-archive/em-studies-20261214T121552Z/` (ngoài Git): sổ `progress.md`, `review1.md`, `review2.md`, `tasks/`, `git-state.txt`, log và JSON của lượt đủ, `vitest-compare.txt`, `playwright-compare.txt`.

Lượt phát hành ngày 17/12: `robot/evidence-archive/em-studies-release-20261217T084959Z/` (kết quả `ci.yml` trên `main` và lần push thứ hai nằm ở README của thư mục này); `robot/evidence-archive/em-studies-ci-20261217T064559Z/`; các lần tự kiểm của phiên lập kế hoạch `robot/evidence-archive/planning-20261217T084250Z/` (và `planning-20261217T104605Z/checks/` cho axe trên production).

Lượt sửa ngày 16/12: `robot/evidence-archive/em-studies-followup2-20261216T110158Z/`: `README.md`, `heavy.zsh`, log và JSON của ba lượt, `chrome-before.txt`, `chrome-versions.txt`.

Lượt sửa ngày 15/12: `robot/evidence-archive/em-studies-followup-20261214T220901Z/`: sổ `progress.md`, `review1.md`, `review-diff.txt`, log và JSON của ba lượt, các log `diag-*`, ảnh lỗi trong `pw-mock-output/`.
