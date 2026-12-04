# serve-cad-poc-v1 — hai chi tiết thử của S-CAD

Hai chi tiết đi hết đường nhập CAD (spec MKQ-ENG-SCAD-01 §8): **P1** khay của Serve (nút `tray` đã có) và **P2** giá đỡ LiDAR LD19 (nút mới). Đây là fixture thử, **không** phải bản vẽ chế tạo: mọi tham số đều `assumed`, cây giữ `reference_from_assembly`, gói luôn `manufacturable:false`. Gói tham chiếu của R7.1 không trỏ tới thư mục này.

## Từng file do đâu mà có

| File | Do đâu |
|---|---|
| `cad/tray.py`, `cad/lidar-bracket.py` | Agent (Claude Code) viết, 04/12/2026; đường soạn số 2 của spec §7 |
| `cad/tray.step`, `cad/lidar-bracket.step` | Chạy tay: `(cd <thư mục này> && <repo>/.venv-cad/bin/python -B -E -s cad/<tên>.py)`, cadquery 2.8.0, cadquery-ocp 7.9.3.1.1, Mac arm64, 04/12/2026. Byte không lặp lại được khi chạy lại (header STEP có dấu thời gian) |
| `manifest.draft.json` | Viết từ các tham số ở đầu hai script; chưa có hash nào |
| `manifest.json` | `node scripts/lab-manufacturing.mjs seal-manifest --draft manifest.draft.json --files . --out manifest.json` (đường dẫn tính từ thư mục này) |
| `measures/<sha256 của STEP>.json` | `node scripts/lab-manufacturing.mjs measure --step cad/<tên>.step --out measures/<sha256>.json` |
| `tree.json`, `mbom.json`, `package/` | `pnpm exec tsx scripts/author-serve-cad-poc.mts` (không gọi Python); `--check` so byte |

Đổi một tham số thì: tăng `revision` của chi tiết và của manifest, chạy lại script CAD, `seal-manifest`, `measure`, rồi script sinh gói.

Luật revision chỉ thấy cây đang được nhập vào. Script sinh gói luôn nhập lên cây tham chiếu `serve-cad-ref-v1`, nên nó **không** bắt được việc dùng lại một revision cũ giữa hai lần sinh; phép đó chỉ có khi nhập lên cây đã nhập trước (`import-cad --base tree.json`).

## Sổ tay LD19

Kiểm 04/12/2026 trên bản đã ghim "LD19 Development Manual V2.3" (sha256 `a21792ea21d08bea4fb4e7e298d32fb3c58461073ee5e9e810cb1d4c133b7c78`, lưu ngoài repo; hash khớp): **không có bản vẽ lắp ghi kích thước**. Vì vậy `ld19HoleSpacingMm` = 30 và `ld19HoleDiameterMm` = 2,5 là **số tạm, không lấy từ tài liệu nào** (`assumed`, `source:null`).

Hơn nữa, hình nhìn từ trên ở trang 12 của sổ tay vẽ vỏ LD19 với **ba** tai bắt vít (không có kích thước), không phải bốn lỗ trên lưới vuông như giá đỡ thử này. Giá đỡ này chỉ chứng minh đường nhập; nó **không được** coi là lắp vừa LD19. Cần bản vẽ cơ khí của hãng hoặc đo trên vật thật trước khi thiết kế giá thật.

## Giới hạn

Công cụ đo và công cụ vẽ dùng chung nhân OpenCASCADE, nên số đo không độc lập với nhân hình học. Một kỹ sư mở hai file STEP trong công cụ CAD không dùng OpenCASCADE và đo lại là gate ngoài `G-CIN-EXT`, còn mở. `G-MFG-CAD` của R7.1 cũng giữ nguyên.
