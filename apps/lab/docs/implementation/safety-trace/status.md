# SV0: truy vết yêu cầu ↔ kịch bản, trạng thái thực thi

Spec: `robot/docs/2026-12-11-roadmap-v9/05-sv0-hazard-scenario-traceability-spec.md` (bản 3, đã sửa theo review B1–B4 và D7, rồi theo review sau build A1, A2 ngày 18/12/2026). Plan: `plans/03-sv0-safety-trace.md` cạnh đó, Task 0–12. Task 13 (D9) không thuộc lệnh này.

- Nhánh `eng/sv0-safety-trace`, worktree `robot/worktrees/sv0-safety-trace`, tách từ `main` `9023ef8b` (bằng `origin/main`).
- Chỉ sửa `apps/lab/`. Pin giữ nguyên: `config/source-runtime.lock.json` vẫn ở source `9fba2c53`. Source theo đường dẫn vẫn là `4bd73121`. Không đổi runtime, schema, campaign hay record.
- Chưa push, chưa merge, chưa CI nhánh. `accepted:false` ở mọi nơi.
- D7: câu VI, JA, EN và nhãn nút dùng đúng nguyên văn đã duyệt ngày 18/12/2026.

## Dữ liệu thật trong mẫu

2 yêu cầu, 39 kịch bản (16 `stop-v1`, 23 `fault-v1`), 3 liên kết thiết kế, 0 liên kết đã khai, 16 báo cáo `stop-v1`, 0 kết quả theo ca của `fault-v1`. Cả hai danh mục chọn `a0-candidate-02` ở pin (`at_pin`), đọc từ Git chứ không viết cứng. Tệp liên kết đầu tiên rỗng: chưa ai khai liên kết hay phạm vi. Người chịu trách nhiệm khai trong một commit Lab sau.

## Case

`tested` nghĩa là test nêu tên đã đạt trong lượt chạy theo task trên nhánh (log trong thư mục bằng chứng `evidence-archive/sv0-build-20261218T010606Z/logs/`, và cho JSON chặt và issue hai ca trong `evidence-archive/sv0-final-hardening-20261218T032849Z/`). Kết quả của lượt hồi quy cuối trên SHA cuối nằm trong README của thư mục đó, không ở trang này. Đường dẫn tính từ `apps/lab/`.

| Case | Trạng thái | Chứng bằng |
|---|---|---|
| SVT01 tệp liên kết: vai trò, ngày, digest 63 ký tự, khoá lạ; tệp rỗng được nhận | tested | `tests/unit/safety-trace-links.test.ts`, `safety-trace-types.test.ts` |
| SVT02 sổ đăng ký lệch: mọi mục chưa gắn; thiết kế gắn sổ khác | tested | `safety-trace-table.test.ts` |
| SVT03 tên khớp đúng từng ký tự | tested | `safety-trace-table.test.ts` |
| SVT04 tệp rỗng trên dữ liệu thật: số đếm, liên kết thiết kế, record | tested; số đếm và record trùng bản tham chiếu R3 21/21 dòng | `safety-trace-table.test.ts`; log `t5-so-sanh-r3.log` |
| SVT05 tệp bị từ chối: `TRACE_LINKS_UNREADABLE` ở mọi dòng, kể cả tệp có khoá trùng | tested | `safety-trace-links.test.ts`, `safety-trace-table.test.ts`, `safety-trace-integrity.test.ts` (H09) |
| SVT06 ca lạ trong `links` và `outOfScope` | tested | `safety-trace-table.test.ts` |
| SVT07 cột bằng chứng: `current`, `stale`, `none`, `invalid` và bảy biến thể | tested | `safety-trace-table.test.ts` |
| SVT08 tham chiếu: ba tín hiệu dùng chung, ba thiết bị không có trong thiết kế | tested | `safety-trace-table.test.ts` |
| SVT09 cùng đầu vào cho cùng byte; khoá boolean duy nhất là `accepted:false` | tested | `safety-trace-table.test.ts` |
| SVT10 kiểm chữ và bản dịch đã duyệt; nhánh chặn bản dịch chưa duyệt (fixture, B4) | tested | `safety-trace-text.test.ts`, `safety-trace-view.test.ts` |
| SVT11 SV-09: kho nông, so từng byte, manifest; bốn biến thể đầu vào | tested | `safety-trace-sample.test.ts` |
| SVT12 lỗi cấu trúc được báo đủ, theo pointer | tested | `safety-trace-links.test.ts` |
| SVT13 kiểm dữ liệu public trên đầu ra và trên hai tệp đã giao | tested | `safety-trace-public.test.ts`, `safety-trace-sample.test.ts` |
| SVT14 digest ca đổi: `review_needed` | tested | `safety-trace-scenario.test.ts`, `safety-trace-table.test.ts` |
| SVT15 digest của 39 ca trùng bản tham chiếu | tested | `safety-trace-scenario.test.ts` |
| SVT16 chọn record, kho nông, đồ thị Git, B1 `SOURCE_CONFLICT`; khoá trùng ở kiểm kê, định vị, chọn và đường đọc Git | tested; 92/92 biến thể trùng bản tham chiếu `trace_table_v3b.py` | `safety-trace-records.test.ts`, `safety-trace-git.test.ts` (H14), `safety-trace-integrity.test.ts` (H05, H07, H08) |
| SVT17 thứ tự kiểm SV-18 và 200 biến thể hỏng tất định; JSON chặt (khoá trùng, cả sau escape); issue có hai `caseId` khác nhau | tested | `safety-trace-records.test.ts`, `safety-trace-strict-json.test.ts` (J01–J11), `safety-trace-integrity.test.ts` (H00–H04, H06, H10–H13) |
| WEB43 bảng Mẫu không cần runtime, ba ngôn ngữ × 390/1024/1440, axe, bàn phím, byte đổi bị từ chối | tested | `tests/e2e/safety-trace-offline.spec.ts` |
| G-TRACE1 (SVT01) | tested | như SVT01 |
| G-WEB14 (WEB43) | tested | như WEB43 |

Ánh xạ SV-01…SV-28 sang test: `safety-trace-coverage.test.ts`.

## Chưa làm

- **SV-28:** một người review đọc toàn bộ chữ kế thừa trong `public/samples/safety-trace/safety-trace.json` (`function` của hai yêu cầu, `limits` của 16 báo cáo) trước khi merge. Kiểm tự động không phát hiện tên người. Phiên build không đánh dấu bước này.
- CI nhánh: `not_run` (chưa push).
- D9 (Task 13): chưa làm, chờ lệnh riêng.

## Final hardening (review sau build, 18/12/2026)

- **A1, khoá trùng:** `JSON.parse` giữ giá trị sau cùng. Index ghi `"accepted": true` rồi `"accepted": false`, index có hai `sourceCommit`, hay summary có hai `accepted`, từng cho `selected at_pin` và bằng chứng `current`. Mọi đầu vào SV0 giờ đọc bằng JSON chặt (`src/safety-trace/strict-json.ts`). Record như vậy bị từ chối với mã đọc của tệp, không lùi về record khác.
- **A2, issue hai ca:** `s1-normal:ERROR:s1-emergency-coast` từng chỉ gán cho `s1-normal`. Giờ mục đó không thuộc đúng một ca, nên cả record bị từ chối (`SUMMARY_ISSUES`).
- Mẫu đã giao không đổi byte nào: dữ liệu thật không có hai dạng trên.

## Khác plan

- Script Node là `.ts` (`scripts/safety-trace-inputs.ts`, `scripts/build-safety-trace-sample.ts`), không phải `.mts`, để test nhập không cần đuôi.
- `gitFacts` không nhận `rev`; `RecordFiles` không có `dirs`. Khoá tuỳ chọn `indexEntriesNotInGit` chưa được tính.
- Chữ kế thừa riêng tư được thay trong `traceTable` ở commit của Task 5, không ở Task 7.
- Task 8 Step 5: dựng lại `arm-cell-report` ở chế độ ghi đổi một dòng `sourceCommit` của manifest (builder ghi commit source lúc dựng: `b8c842c1` thành `4bd73121`) và sha256 của mục đó tại chỗ. Thứ tự sáu mục giữ. Kết quả không được commit; `--check` cho thấy `layout.json` và `report.json` trùng. WEB25 ở chế độ ghi không đổi byte nào.
