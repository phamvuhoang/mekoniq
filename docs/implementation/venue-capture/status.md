# S-SCAN, nhận bản quét mặt bằng: trạng thái (2026-12-07)

Plan: `docs/2026-12-04-fidelity-and-workcells/plans/04-s-scan-venue-capture-intake.md` (T0–T21). Spec: `06-venue-capture-intake-spec.md` cùng thư mục. Runbook: `docs/operations/venue-capture.md`. Bảng case: `scripts/sim-extension-scan.mjs`, test `tests/unit/scan-qualification-table.test.ts`.

**Không có gì `accepted`.** Đây là kết quả các suite chạy lại được, không phải record chính thức (D4, L17). Chỉ người duyệt ký.

## Commit

Nhánh `eng/s-scan-venue-capture` (local, chưa push), base phát hành `b61630f1`.

- Các suite bên dưới chạy trên HEAD `ace89c66`: source theo đường dẫn là `a4f65579c1924e7321a0e3e63920f75433d83121`, Lab là `ace89c66`.
- Lab đang ghim source `a4f65579` (commit pin `84fd9318`, schemaHash `6a4d9afb…`, artifactSha256 `9e0db126…`).
- Commit chứa tài liệu này đổi commit source theo đường dẫn. Lab chỉ bắt kịp ở lần ghim cuối, và lần ghim đó chờ lệnh riêng.

## Kết quả từng suite (chạy một lần, theo thứ tự `SUITES_SCAN`, mỗi suite bọc `perl -e 'alarm …'`, 2026-12-07)

| Suite | Repo | Lệnh | Kết quả |
|---|---|---|---|
| `scn-unit` | source | vitest, 5 file `venue-capture-*` | 61 passed, 0 failed, 0 skipped |
| `scn-py` | source | pytest `robotics/venue-import/tests` (`.venv-spatial`) | 62 passed |
| `scn-venue` | source | vitest, 4 unit `venue-*` + `venue-gateway` | 103 passed, 0 failed, 0 skipped |
| `scn-chain` | source | vitest `tests/integration/venue-capture.test.ts` | 9 passed, 0 failed, 0 skipped |
| `web-unit` | lab | vitest `venue-capture`, `venue-editor`, `samples` | 29 passed, 0 failed, 0 skipped |
| `e2e-marking` | lab | playwright `venue-capture-marking.spec.ts` | 12 expected, 0 unexpected, 0 skipped |
| `e2e-a11y` | lab | playwright `venue-capture-a11y.spec.ts` | 10 expected, 0 unexpected, 0 skipped |
| `e2e-sample` | lab | playwright `venue-capture-sample-offline.spec.ts` | 4 expected, 0 unexpected, 0 skipped |

## Case và gate (từ `qualifyScanStructure` trên các kết quả trên)

| Gate | Case | Trạng thái |
|---|---|---|
| G-SCAN1 | SCN01–SCN05 | `tested` |
| G-SCAN2 | SCN06–SCN10 | `tested` |
| G-WEB11 | WEB35, WEB36, WEB37 | `tested` |
| G-SCAN-REAL | SCN11 | `not_run`: một phòng thật, do người quét và đo bằng thước. Dữ liệu sinh không bao giờ được tính |
| G-SITE1 | (ngoài bảng) | `blocked_external`: khảo sát hiện trường một quán thật |

Một suite bị bỏ qua (ví dụ thiếu `.venv-spatial`, nên `scn-py` có test bị skip) làm case của nó thành `not_run`, và G-SCAN1/G-SCAN2 không phải `tested`; test bảng có ca này. Một suite đỏ làm gate của nó thành `failed`. `accepted` luôn là `false`.

## Chỗ spec và code lệch nhau (L1–L19) và các lựa chọn đã dùng (P1–P27)

Nội dung đầy đủ nằm trong plan, mục "Spec và code lệch nhau ở đâu" và "Lựa chọn của plan". Tóm tắt cách đã làm:

- **L1, L2:**
  - Một ngưỡng riêng `SCAN_DERIVED_LIMIT_M = 0.05` (P1).
  - Bộ kiểm lối đi lấy `band = max(dải của lối mở, capture.errorBandM)` cho mọi ngưỡng của một revision có `capture` (P2).
- **L3, L4:**
  - Thêm trường tùy chọn `capture`, `coverage` vào schema mặt bằng v1 (P4). Digest của mọi tài liệu cũ không đổi (`venue-legacy-bytes`). `schemaHash` của runtime đổi, nên đã ghim lại `84fd9318`.
  - Sáu schema tài liệu nằm trong `robotics/venue-import/schemas/` (P5).
- **L5:** lý do `route_through_unobserved`, có trong cả hai enum của báo cáo sẵn sàng (P6, P7).
- **L6:** giữ luật `as_observed` cần `basedOn` là `as_designed`. Thiếu thì `CAPTURE_BASE_REQUIRED`. Thiết kế lệch digest hoặc khác bản phiếu đánh dấu đã dùng thì `CAPTURE_BASE_INVALID` / `CAPTURE_BASE_MISMATCH` (D2).
- **L7:** đặt khung bằng ≥ 3 neo, tam giác ≥ 0,5 m², chỉ quay và tịnh tiến, `CAPTURE_FRAME_MISFIT` (P11).
- **L8, L10, L15, L16:**
  - Mọi việc Lab ở `apps/lab/src/ui/venue-page.ts` và `apps/lab/src/venue/{capture,capture-view}.ts`. Vẽ vẫn bằng hình chữ nhật.
  - Cửa trên bản nháp từ bản quét lấy bề rộng và basis từ bản quét, ô basis bị khóa.
- **L9:** hai lượt cắt, xem trước và chính (P8, P9).
- **L11–L14:**
  - `sources[]` là bản quét, phiếu đo, rồi nguồn của bản thiết kế. Thêm `capture.capturedOn`.
  - Khóa mục khảo sát `opening:<id>` / `at:<x>,<y>` (P16). Phiếu đo và phiếu đánh dấu có `revision`/`supersedes`.
- **L17:** đóng bằng bảng case, chưa bằng record tuyến Serve (D4).
- **L18:** lệnh thứ bảy `seal`.
- **L19:** `SCAN_OCCUPIED_UNTRACED` chặn khi còn ô chiếm chưa được vẽ (P19).
- **P20:** Lab không tính tỉ lệ hay sai số. Bảng kiểm vẽ từ báo cáo CLI.
- **P20, sửa thêm sau review `0cf75f79` / `fcfa7fc3`:**
  - Phiếu đánh dấu mở trong Lab được kiểm digest của chính nó và các tham chiếu manifest, survey, slice, basedOn theo luật `checkMarks`.
  - Điểm làm trên phiếu hoặc thiết kế khác bị khóa (`MARKS_STALE`) cho tới khi mở lại đúng bộ, hoặc người dùng chọn "Bỏ các điểm cũ".
  - Một lô file bị từ chối không làm mất phiên đang làm.
  - Thiết kế lệch digest bị từ chối `VENUE_DIGEST_MISMATCH` trước khi thay gì.
- **P22–P27:** giấy phép, dấu dữ liệu sinh ba đường, `verify` không chạy Python (`notRechecked: slice, coverage`), `--robot-band-m`, job CI `venue-import` (chưa chạy lần nào), mẫu tĩnh ngoài `catalog.json`.

### Số đo trần (Task 7 Step 5, P13)

Máy này: Mac, Apple silicon, `.venv-spatial`, đọc từ bộ nhớ đệm, không đo đọc lạnh. Bằng chứng: `evidence-archive/s-scan-baseline/t7-ceiling.log`, `t7-ceiling.time.log`.

| Dạng | Điểm | File | Đọc | Sàn | Lưới | Tổng | Bộ nhớ đỉnh |
|---|---|---|---|---|---|---|---|
| PLY nhị phân | 20 000 000 | 240 MB | 1,48 s | 0,99 s | 1,86 s | 4,34 s | ≈ 1,9 GB |
| PLY ASCII | 2 000 000 | 50 MB | 0,35 s | 0,08 s | 0,11 s | 0,54 s | ≈ 0,29 GB |

Cả hai đều dưới 120 s rất xa, nên giữ trần của P13: 1 GiB, 20 triệu điểm nhị phân, 2 triệu điểm ASCII, Python hết giờ sau 300 s, `coverage` tối đa 20 000 đỉnh.

## Bốn điểm D còn chờ người dùng

- **D1.** Ngưỡng `derived` 0,05 m (P1), và cộng dải sai số của bản quét vào mọi ngưỡng (P2). Phương án khác: mọi lối mở từ bản quét là `assumed`.
- **D2.** Bản quét luôn cần một bản thiết kế `as_designed` trước. Phương án khác: nới `admitVenue`/`reviseVenue`, tức là đổi hành vi R6.
- **D3.** Thêm trường tùy chọn vào schema mặt bằng v1 thay vì ra v2. Hệ quả: ghim lại và một lần deploy Cloud Run.
- **D4.** Đóng bằng bảng case, chưa bằng record tuyến Serve.

## Việc cần lệnh của người dùng

- Ghim lần cuối Lab theo commit source chứa tài liệu này (`chore: pin source runtime <sha>`).
- Merge nhánh `eng/s-scan-venue-capture`.
- Push nhánh để job CI `venue-import` chạy lần đầu trên GitHub.
- Deploy Cloud Run, vì `schemaHash` đã đổi (`6a4d9afb…`). Pin trên `main` phải khớp `sourceCommit` mà Cloud Run báo ở `/lab/v2/health`.
- Push `main`. Lệnh này deploy cả app lẫn Lab qua Vercel.
- Record tuyến Serve cho S-SCAN (L17, D4).
- SCN11 / G-SCAN-REAL: một phòng thật, bản quét thật và số đo độc lập, do người dùng làm.
- Ký acceptance: chỉ người duyệt.

## Chủ ý hoãn

Giữ nguyên bảng "Chủ ý hoãn của plan này" trong plan 04:

- bộ chuyển USD/RoomPlan sang JSON tham số;
- tự dò tường và gom cụm vật cản;
- vẽ đa giác, tường xiên, bắt đỉnh, kéo thả, thu phóng;
- phép khớp chạy trong trình duyệt (không dự kiến làm);
- `map.pgm` cho Nav2 (R10);
- cảnh 3D, nhiều tầng, định vị;
- nới luật `as_observed` cần thiết kế (D2);
- record tuyến Serve (L17);
- lệnh gom kết quả CLI thành một gói cho Lab.
