# EM0/EM1 (MKQ-ENG-EM-01): trạng thái thực thi

Spec: `robot/docs/2026-12-11-roadmap-v9/04-engineering-studies-spec.md`. Plan: `plans/02-engineering-studies.md` cạnh đó, Task 0–12.

- Nhánh `eng/em-studies`, worktree `robot/worktrees/em-studies`, tách từ `main` `be16d253` (bằng `origin/main`). Lượt chạy đủ dùng SHA `d50c1244`; commit chứa file này đến sau lượt đó.
- Chỉ sửa `apps/lab/`. Pin giữ nguyên: `config/source-runtime.lock.json` vẫn ở source `9fba2c53`, artifact `2b5ab80d…`.
- **K1:** chủ dự án duyệt cột tiếng Việt của "Bảng câu chữ" ngày 14/12/2026, như plan viết.
- **Chưa merge, chưa push, chưa deploy, chưa ai accepted.** Không có recorder, record hay sidecar nào được ghi.

## Case

`tested` nghĩa là test nêu tên đã đạt trong `lab-vitest.json` hoặc `lab-pw-browser.json` của lượt trên `d50c1244`. Đường dẫn tính từ `apps/lab/`.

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
| WEB40 `#studies` không runtime: sửa bằng bàn phím thì kết quả, "cần đo trước" và thang cùng đổi | tested, **trừ một phần:** sửa tham số bằng bàn phím chỉ được khẳng định trên mẫu truyền động. Mẫu năng lượng và quãng dừng chỉ được kiểm đầu ra ban đầu và dòng luôn hiện | `tests/e2e/studies-page.spec.ts` |
| WEB41 xuất rồi nhập cùng digest; tệp sai đơn vị hiện mã và đường dẫn; thẻ HTML hiện thành chữ | tested | `tests/e2e/studies-file.spec.ts` |
| WEB42 ba ngôn ngữ, ba bề rộng, axe, Tab | tested, **trừ hai phần:** "axe không báo lỗi" chỉ khẳng định mọi mức bên trong `[data-testid=studies]`, phần còn lại của trang chỉ serious và critical; Tab chỉ được kiểm ở một trạng thái (mẫu truyền động, EN, viewport mặc định) và chỉ với điều khiển bên trong trang nghiên cứu | `tests/e2e/studies-a11y.spec.ts` |

`G-EM1` và `G-WEB13`: các case đã chạy trên Mac này; chưa đóng, chưa accepted. Chưa merge, chưa push, chưa deploy.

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

## Chuỗi tiếng Việt chưa duyệt

Không có trong bảng đã duyệt. Chủ dự án chưa duyệt chuỗi nào dưới đây.

- Điều hướng và liên kết: `Nghiên cứu kỹ thuật` (tên mục điều hướng và tiêu đề trang; cùng chữ với tên đối tượng đã duyệt, nhưng chỗ dùng này không có trong bảng), `Thiết kế này có đủ không với các con số đang có, và con số nào đáng đo trước.` (câu dẫn của trang), `Mở trong Nghiên cứu kỹ thuật` (liên kết ở trang Lắp ráp).
- Ô bằng chứng của thang: `Nghiên cứu`, `Model`, `Biên dư`.
- Thanh công cụ và bố cục: `Model`, `Năng lượng`, `Quãng đường dừng` (tên model; model truyền động dùng lại `Truyền động` của thang), `Mẫu`, `Từ thiết kế đang mở`, `Nhập tệp`, `Xuất tệp`, `Tham số`, `Kết quả`, `Yêu cầu`, `Khoảng từ`, `tới`, `Ghi chú`, `Mức tham số`, `Giả định của model`, `Biên dư`, `Độ lệch`, `Yêu cầu ở hai đầu khoảng`, `Không có tham số nào để xếp hạng`, `Vấn đề` (cũng ghép thành `Nhập tệp · Vấn đề`).
- Tên tham số: `Khối lượng`, `Gia tốc`, `Hệ số cản lăn`, `Độ dốc`, `Bán kính bánh`, `Số bánh dẫn động`, `Tỉ số truyền`, `Hiệu suất truyền động`, `Mô-men liên tục của motor`, `Điện áp pin`, `Dung lượng pin`, `Phần dung lượng dùng được`, `Hệ số suy giảm`, `Tỉ lệ thời gian di chuyển`, `Tỉ lệ thời gian làm việc`, `Công suất khi di chuyển`, `Công suất khi làm việc`, `Công suất khi chờ`, `Số giờ cần chạy`, `Tốc độ`, `Thời gian phản ứng`, `Gia tốc hãm`, `Khoảng trống cho phép`.
- Tên đầu ra: `Lực kéo`, `Mô-men bánh`, `Mô-men motor`, `Năng lượng dùng được`, `Công suất trung bình`, `Thời gian chạy`, `Quãng đường dừng`.
- Ghi chú của Lab: `đã nhập tay trên trang`, `giả định của thiết kế`, `tổng khối lượng các link`, `trung điểm khoảng điện áp của cổng`, `không đọc được nguồn trong thiết kế`, `đặt cứng trong design/engineering-estimates.ts`.
- Câu giả định của model: `Model lực kéo ở bánh xe, coi như gần tĩnh`; `Mô-men đỉnh không chứng minh được khả năng chạy liên tục`; `Không khẳng định gì về độ bám, nhiệt hay nghiệm thu phần cứng`; `Công suất đo tại pin`; `Chu kỳ làm việc không đổi; chưa kiểm chứng trên phần cứng`; `Tốc độ không đổi trong thời gian phản ứng`; `Hãm với gia tốc không đổi tới khi dừng`; `Không khẳng định gì về độ dốc, tải hay mặt sàn`.

Mã vấn đề hiện nguyên mã, không có câu tiếng Việt: `UNIT_UNKNOWN`, `UNIT_DIMENSION_MISMATCH`, `VALUE_NOT_FINITE`, `VALUE_NOT_INTEGER`, `VALUE_OUT_OF_DOMAIN`, `RANGE_NOT_ALLOWED`, `RANGE_INVALID`, `RANGE_INCOMPLETE`, `SOURCE_INVALID`, `SOURCE_NOT_IN_DESIGN`, `SOURCE_KIND_LOWERED`, `FIELD_UNKNOWN`, `FIELD_INVALID`, `NOT_AN_OBJECT`, `MODEL_UNKNOWN`, `PARAMETER_UNKNOWN`, `REQUIREMENT_INVALID`, `JSON_INVALID`, `FILE_TOO_LARGE`, `FILE_UNREADABLE`, `DESIGN_UNIT_UNUSABLE`. Câu chi tiết đi kèm mã và tiêu đề tài liệu do Lab viết chỉ có tiếng Anh.

## Lệnh đã chạy (14/12/2026, Mac, Node 24.22.2, SHA `d50c1244`)

| Lệnh | Kết quả |
|---|---|
| typecheck, `pnpm -C apps/lab build` | exit 0 |
| `pnpm -C apps/lab check:source` | lần đầu `RUNTIME_NOT_INSTALLED`; sau khi cài artifact `2b5ab80d` export từ một worktree tạm ở `9fba2c53` (đã xoá) thì exit 0 |
| `vitest run tests/unit tests/integration` (có runtime, không loại tệp nào) | 1136 đạt, 1 skip, 0 hỏng, 137 tệp |
| `playwright test` (cấu hình mặc định) | 218 đạt, 45 skip, 0 unexpected, 0 flaky |

Hai lượt cuối chạy trong một lượt nặng `em-studies`: TAKE 13:29:16Z, RELEASE 13:33:36Z, exit 0.

So với lượt phát hành `9fba2c53`:

| Bộ | `9fba2c53` | Lượt này | Chênh |
|---|---|---|---|
| vitest | 1061 đạt, 1 skip, 129 tệp | 1136 đạt, 1 skip, 137 tệp | +75: 74 test của EM (`study-models` 15, `study-view` 14, `studies-page` 10, `study-evaluate` 9, `study-sensitivity` 7, `study-from-design` 7, `study-document` 6, `study-ladder` 5, `engineering-estimates` 1) và 1 test `samples.test.ts` đến từ `main` `be16d253` |
| Playwright | 199 đạt, 45 skip | 218 đạt, 45 skip | +19: `studies-page` 6, `studies-file` 3, `studies-a11y` 10. 45 skip trùng theo từng tệp; không test nào đổi trạng thái |

## Không chạy (`not_run`) và vì sao

- 1 skip của vitest: `tests/integration/twin-telemetry-measure.test.ts` là phép đo tự chọn, chỉ chạy khi có `LAB_TWIN_MEASURE`.
- 45 skip của Playwright: mọi spec đó cần runtime đã ghim và mã ghép do launcher cấp (`scripts/test-mock-e2e.mjs`), lượt mặc định không cấp. Riêng `offline-bv01` còn cần gói offline.

| Tệp | Skip |
|---|---|
| `twin-polish` | 10 |
| `twin-layout` | 9 |
| `twin-transport`, `twin-workspace` | 5, 5 |
| `legacy-campaign` | 3 |
| `arm-simulation`, `arm-teach-i18n`, `coffee-journey`, `fault-schedule`, `ladder-mock`, `offline-bv01`, `remote-origin`, `service-journey`, `twin-inputs`, `twin-plan01`, `twin-recovery`, `twin-replay-inplace`, `twin-runbar-layout` | 1 mỗi tệp |

- EM sửa `app.ts` và `ladder.ts`, nên nên biết: `ladder-mock`, `twin-workspace` và các spec khác ở bảng trên chưa chạy với runtime trên nhánh này.
- `irsim-*`, `webots-*`, `mujoco-*`, `native-run-report`, `arm-teach-journey` nằm ngoài cấu hình mặc định (`testIgnore`).
- `ci.yml` chưa chạy vì nhánh chưa push. Không có record phát hành, không deploy, chưa mở trang trên `lab.mekoniq.app`.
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
| Quy trình | Hai lượt soát độc lập theo lệnh của chủ dự án; các lượt chạy lại của Task 1–5 không chạy trước hai lệnh kiểm lượt nặng và chuỗi record | Sơ suất đã ghi trong sổ; từ Task 6 đã kiểm trước mỗi lượt |

## Soát độc lập

| Lượt | Phạm vi | Kết quả |
|---|---|---|
| 1 | `main..00eb152e` (phần tính) | 0 Critical, 0 Important, 13 Minor. Không sửa mã |
| 2 | `main..0f09476f` (thang, trang, xuất nhập, spec e2e) | 0 Critical, 1 Important, 9 Minor. Important I1: sau khi tải lại ở `#studies`, "Từ thiết kế đang mở" đọc bản nháp rỗng. Đã sửa ở `d50c1244`, hai case mới đỏ trước khi sửa |

Commit sửa I1 không có lượt soát độc lập riêng.

## Để lại (minor)

Phần tính:
- Vẫn báo mức tham số (và nhãn ở bậc 3) khi không tính được đầu ra nào (`MISSING_INPUT`, `OUTSIDE_MODEL_DOMAIN`).
- Thiếu một đầu vào của hàm thì tham số có khoảng không nằm ở danh sách nào; trang chỉ nói còn thiếu đầu vào nào.
- `Wh` được nhận cho mô-men và nhân 3600 (đúng P18).
- `kind` ghi trong chính `SourceRef` của tệp không chặn nguồn hiệu lực; chỉ mức của thiết kế chặn.
- Tệp ngoài mang được mã ghi chú của Lab (trang dịch như chữ của Lab) và ghi chú dài không giới hạn. Gõ vài chục KB vào ô ghi chú thì tệp xuất bị chính phép nhập từ chối.
- Đường dẫn trong vấn đề không thoát theo JSON Pointer, nên khoá chứa `/` cho đường dẫn mơ hồ (chuỗi đã được `esc()`).
- Thiếu hẳn khoá `value` bị từ chối bằng `VALUE_NOT_FINITE`, trong khi `value: null` là đầu vào thiếu; chưa có test ghim.
- Đường dẫn thiết kế của khối lượng (`/assembly/instances/…/links/…`) không trỏ tới gì trong thiết kế.
- Test giả định của `energy-v1` so với danh sách viết tay, không so với hàm.
- Đơn vị khối lượng link chỉ báo link xấu đầu tiên.
- Độ dài chuỗi của `SourceRef` đếm theo UTF-16, schema đếm theo code point.
- Chưa có test đổi đơn vị cho tham số giới hạn; phép quét boolean không đi qua độ nhạy và hỏi ngược.

Trang:
- Gõ đủ một khoảng rồi Tab thì bỏ qua thanh trượt vừa tạo (Shift+Tab vẫn tới được).
- Ô giá trị, tài liệu và tệp xuất mang số thực thô (`29.399999999999995`); thanh trượt cũng ghi được số như vậy.
- Lệch ES-91: tiêu đề tài liệu do Lab viết và câu chi tiết của vấn đề là tiếng Anh ở cả ba ngôn ngữ; lỗi ô chỉ có mã. Ô chọn tệp gốc hiện chữ theo ngôn ngữ trình duyệt.
- Giá trị trong miền nhưng ngoài khoảng bị từ chối bằng `RANGE_INVALID`, mã nói về khoảng trong khi người dùng sửa giá trị.
- Khoảng gõ một phía bị bỏ không báo khi sửa giá trị của cùng tham số.
- Lỗi ở một ô còn lại sau khi sửa ô khác, cạnh một giá trị đang hợp lệ.
- `Number()` nhận `0x10`, `0b11`; `1,5` bị từ chối.
- Khi mọi tham số có khoảng đều là `manufacturer` hoặc `measured`, trang nói "Không có tham số nào để xếp hạng" dù đã xếp.
- Có bản nháp đã lưu thì trang vẽ lại hai lần ngay sau khi tải; chữ gõ dở trong khoảnh khắc đó bị đặt lại.
- axe không bắt được việc mất `aria-label` của `<meter>`.
- Cửa sổ 1024 px vẫn một cột (điều kiện tính theo bề rộng khung trang); ở 390 px bảng "cần đo trước" cuộn ngang; `<details>` đóng lại sau mỗi lần vẽ.

Có sẵn từ trước, không sửa:
- Các trang khác của Lab cũng mất focus khi Tab sau một thay đổi.
- `engineeringEstimateInputs` bỏ qua `Scalar.unit` (bán kính 100 mm đọc thành 100 m). Trang nghiên cứu đọc đúng đơn vị; khối ước tính ở trang Lắp ráp thì không.

## Câu hỏi cho chủ dự án

1. Các chuỗi tiếng Việt ở mục "chưa duyệt" có được duyệt không, hay sửa câu nào? Ai soát bản Nhật và Anh?
2. Đầu vào thiếu hoặc ngoài miền thì mức tham số có nên để trống không?
3. Có giữ việc nhận `Wh` cho mô-men (P18), hay giới hạn đơn vị theo từng tham số?
4. Tệp nhập có được dùng mã ghi chú của Lab không, và ghi chú có cần giới hạn độ dài không?
5. Có sửa `engineeringEstimateInputs` để đọc `Scalar.unit` không? Đó là đổi hành vi mà ES-70 đang giữ.
6. Có cần bổ sung test cho hai phần còn hở của WEB40 và WEB42 trước khi gộp không?
7. Có chạy các spec cần mã ghép (ít nhất `ladder-mock`, `twin-workspace`) trước khi gộp không?
8. Có ra lệnh push nhánh `eng/em-studies` để `ci.yml` chạy không? Merge vào `main` và push `main` (deploy Lab lên production) là hai lệnh riêng sau đó.

## Bằng chứng

`robot/evidence-archive/em-studies-20261214T121552Z/` (ngoài Git): sổ `progress.md`, `review1.md`, `review2.md`, `tasks/`, `git-state.txt`, log và JSON của lượt đủ, `vitest-compare.txt`, `playwright-compare.txt`.
