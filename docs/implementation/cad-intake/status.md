# S-CAD — Trạng thái ngày 04/12/2026

Nhánh `mfg/cad-intake`, tách từ `origin/main` `318a5cbf`. Chưa push, chưa merge, chưa pin lại.
Spec MKQ-ENG-SCAD-01, plan 04 (`robot/docs/2026-12-03-arm-amr-tracks/`).

**Plan 04 dừng giữa Task 3**: lock không giải được với hai phiên bản đã ghim. Không phiên bản nào bị đổi.

## Lỗi nguyên văn

```
$ uv pip compile requirements.in --python-version 3.11 --universal --generate-hashes -o requirements.lock
  × No solution found when resolving dependencies:
  ╰─▶ Because cadquery==2.8.0 depends on cadquery-ocp>=7.9.3.1,<8.0
      and you require cadquery==2.8.0, we can conclude that you require
      cadquery-ocp>=7.9.3.1,<8.0.
      And because you require cadquery-ocp==8.0.1.1.0, we can conclude that
      your requirements are unsatisfiable.
```

`requirements.in`: `cadquery==2.8.0`, `cadquery-ocp==8.0.1.1.0`, `pytest==9.2.0`; uv 0.10.9. Không gói nào được cài, `.venv-cad` chưa tạo, `import cadquery` chưa chạy.

Spec §2 ghi hai wheel này "tải được". Tải từng wheel không kiểm ràng buộc giữa chúng.

## Điều bộ giải cho biết (chỉ giải, không cài, không ghi file; Mac arm64, Python 3.11)

| Yêu cầu | Kết quả |
|---|---|
| `cadquery==2.8.0` một mình | `cadquery-ocp==7.9.3.1.1`, `cadquery-ocp-proxy==7.9.3.1.1` |
| `cadquery` (không ghim) + `cadquery-ocp==8.0.1.1.0` | `cadquery==2.3.0` (bản cũ; lọt vì nó không đặt trần cho OCP, chưa ai kiểm nó chạy với OCP 8) |

## Lựa chọn chờ người dùng

| # | Cách | Hệ quả |
|---|---|---|
| a | Giữ `cadquery==2.8.0`, đổi `cadquery-ocp` thành `7.9.3.1.1` (đề xuất) | Đúng cặp mà CadQuery 2.8.0 khai. Nhân OpenCASCADE là dòng 7.9, không phải 8.0; spec §2, §5.1 (ví dụ `kernel`) và plan Task 3 cần sửa số |
| b | Giữ `cadquery-ocp==8.0.1.1.0`, hạ `cadquery` xuống `2.3.0` | Cặp không ai khai là tương thích |
| c | Viết tay lock và cài `--no-deps` | Bỏ qua ràng buộc mà gói tự khai; không đề xuất |

## Đã xong

| Task | Commit | Nội dung |
|---|---|---|
| 0 | — | Baseline R7.1: 32/32; `verify` gói tham chiếu exit 0; 25 blocker (ghi trong `c333c6b5`) |
| 1 | `c333c6b5` | Ba schema, validator, ba mã blocker, `checkCadManifest`, chính sách |
| 2 | `eebb5c90` | `importCad`, lệnh `import-cad` |
| — | `ca163b33` | Sửa lint trong test |

Sau `ca163b33`: `pnpm typecheck` đạt; eslint trên file của nhánh đạt; mọi `tests/unit/cad-*` và `manufacturing-*` (13 file, 123 test) đạt khi **không** có file WIP bên dưới. `pnpm build` và `pnpm lint` toàn repo chưa chạy.

WIP của Task 3, **chưa commit** (test đỏ), nằm trong worktree: `robotics/cad-intake/requirements.in`, `robotics/cad-intake/tests/test_measure.py` (chưa chạy lần nào), `tests/unit/cad-intake-tool.test.ts` (3 đỏ, 1 xanh).

## Case

| Case | Trạng thái |
|---|---|
| CIN01 | Phần manifest đã chứng minh (`tests/unit/cad-manifest.test.ts`); phần trên gói PoC `not_run` |
| CIN02 | Đã chứng minh (`tests/unit/cad-import.test.ts`, `cad-import-cli.test.ts`) |
| CIN03–CIN06 | `not_run` |
| `G-CIN1` | Mở |
| `G-MFG-CAD`, `G-CIN-EXT` | `blocked_external` |

Chưa nối bốn luật CAD vào gói chế tạo: ba mã blocker đã khai trong `BLOCKER_CODES` nhưng chưa chỗ nào phát chúng. Gói tham chiếu chưa sinh lại.

## Chính sách `cad-intake-policy-v1` (mọi dòng `assumed`, chờ người dùng xem)

| Khóa | Giá trị | Lý do |
|---|---|---|
| `lengthToleranceMm` | 0.01 | Spec §5.3. Nhỏ hơn dung sai gia công tấm thông thường một bậc, lớn hơn độ chính xác ghi STEP nhiều bậc |
| `volumeToleranceFraction` | 1e-4 | Ứng với khoảng 0,01 mm trên chiều 300 mm |
| `axisToleranceRad` | 1e-4 | Lệch 0,01 mm trên chiều dài lỗ 100 mm |
| `maxStepBytes` | 2097152 | Hai chi tiết thử dưới 100 KiB (chưa đo); 2 MiB đủ cho một chi tiết tấm |
| `measureTimeoutS` | 60 | Trần cho file xấu; thời gian đo thật chưa đo |

## Chỗ làm khác plan (Task 1–2)

- Schema manifest giới hạn `id` theo `^[A-Za-z0-9][A-Za-z0-9._-]{0,199}$`: `id` sẽ thành tên file trong gói.
- Trần số chi tiết, tham số, lỗ nằm trong `CAD_LIMITS`, không nằm trong schema (để ra mã `CAD_LIMIT`).
- Nút mới được phép có cha là một nút mới khác của cùng manifest; vòng lặp do `checkCadTree` bắt.
