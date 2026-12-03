# R7.1: Cloud Run revision `00010-z2w` phục vụ `50d8b63d` (04/12/2026)

`accepted:false`. Người dùng ra lệnh ngày 03–04/12/2026: "Merge vào main, pin lại runtime, deploy Cloud Run rồi push main". Đây là bản phát hành runtime thường, không có gate cloud nào của R7; R7.1 không đổi schema và không thêm route.

## Đường lùi (ghi trước khi deploy)

- Cloud Run: `mekoniq-lab-runtime-00009-9hr` (100% traffic), image `…@sha256:51a12eea…` (`75be1edb`).
- Vercel:
  - `mekoniq`: `dpl_2daMCswhNMLPckTnNMoX8eYT6iQa`.
  - `mekoniq-lab`: `dpl_6R9aXNhtjtEky7BQJzYMTjK3JX9H`.

  Cả hai ở `9cadbcbd`.

## Source và pin

- `50d8b63d` là merge của nhánh `r7/manufacturing`. CI run `47130166563` xanh trên `c38fbd6d`; `main` chỉ thêm tài liệu R6 so với gốc nhánh, nên code sau merge giống code đã test.
- `a6e8aec7` pin Lab vào `50d8b63d`:
  - schema hash `34a87e4b…` không đổi;
  - artifact `be7398b6…`, trước đó là `67737bf1…`;
  - `check:source` đạt.

## Image

- Dựng bằng cách A của runbook: bản clone mới tại `50d8b63d`, `pnpm install --frozen-lockfile`, rồi `deploy/lab-runtime/build.sh … --platform linux/amd64` trên Mac (OrbStack).
- Định danh:
  - config `sha256:c0dccb92…`;
  - nhãn revision `50d8b63d`;
  - registry `asia-southeast1-docker.pkg.dev/mekoniq/lab/mekoniq-lab-runtime:r7-50d8b63`, digest `sha256:fe1ee8a13f9a45fb87648dbfa6e9dba93a831a1385fa277a033d160cba47f385`.
- Trước khi đẩy, image đã chạy giả lập tại máy: health trả `50d8b63d`, và `irsim_2d`, `mujoco_arm`, `mujoco_3d` đều `installed`.

## Deploy và smoke

- Lệnh: `deploy/lab-runtime/cloud-run.sh --execute`, nhánh A (giữ host).
- Kết quả:
  - Revision `mekoniq-lab-runtime-00010-z2w` nhận 100% traffic.
  - `GET /lab/v2/health` trả 200 với `sourceCommit` `50d8b63d` và `schemaHash` `34a87e4b…` ([health.json](health.json)).
  - Backend cài đặt: mock, `irsim_2d`, `mujoco_arm`, `mujoco_3d`.
  - Có `venue_readiness_v1`.
  - Origin `https://lab.mekoniq.app` nhận 200, origin khác nhận 403.
- Chưa chạy lại scenario đầy đủ (CLD08/MJ-BV01) trên revision này. Image dựng tại máy, không phải image CI x86-64 như R6.

Log nằm ngoài Git, ở `robot/evidence-archive/r7-release-50d8b63d/`:
- `export.log`, `import.log`, `check-source.log`;
- `lab-unit.log`, `install.log`, `build.log`;
- `push.log`, `deploy.log`, `cloud-health.json`.
