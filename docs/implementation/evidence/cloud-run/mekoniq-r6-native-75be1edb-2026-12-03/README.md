# R6 G-CLOUD4: CLD07 và CLD09 trên x86-64 thật, candidate 02 (03/12/2026)

Supplement nằm cạnh [r6-candidate-02](../../venue-readiness/r6-candidate-02-75be1edb-lab-dee62ef-2026-12-03/README.md) và không sửa record. Record vẫn ghi CLD07 và CLD09 là `not_run`. `accepted:false`.

## Nguồn

- **Nhánh:** `r6/cld-native` ở source `75be1edb`, fast-forward từ `6cc68e05`. Người dùng cho phép push nhánh này ngày 02/12.
- **Workflow:** `.github/workflows/r6-cld-native.yml`, [run `47127838992`](https://github.com/phamvuhoang/mekoniq/actions/runs/47127838992/attempts/1), kết quả `success`.
- **Image amd64:** `sha256:61d2b4b86de7c622e5263b47a69f43d91fbda1aadf86b9aeaef35838cf330ae1`.

## Image đã test, cho CLD08

Cùng run có artifact `r6-image-…`. `image-handoff.json` là bản sao `handoff.json` của artifact đó:

- `imageId` bằng `image.json` của artifact bằng chứng.
- `image.tar` có sha256 `d4a56892…`.
- `image.json` có sha256 `5df90d00…`.

Cả ba đã kiểm trên Mac sau khi tải về. `image.tar` (774 MB) nằm ngoài Git. CLD08 phải deploy đúng image này, không dựng lại.

## Nhập

Lệnh: `node scripts/record-r6-cloud.mjs native --candidate <r6-candidate-02> --artifact <artifact> --out <supplement>`.

- **CLD07:** không có issue. Mac và image cho cùng clearance `01bba932…` và cùng báo cáo `2cb0050f…`.
  - Bundle image là `f3a7cd58…`. Nó khác bundle Mac chỉ ở `robots/*.urdf`, do cặp số thực libm/glibc đã ghi trong runbook.
  - Các digest này trùng với run `46995328470` của candidate-01.
- **CLD09:** không có issue. Image không có `venue-import` hay `ifcopenshell`, và thân IFC bị từ chối.

## Guard

Lệnh: `LAB_SIMEXT_EVIDENCE_DIR=<r6-candidate-02> LAB_CLOUD_EVIDENCE_DIR=<supplement> pnpm test:acceptance -- cloud-run`. Kết quả: qua (1/1, 387 s).

## CLD08

Trong supplement này CLD08 là `CLD08_NOT_RUN:deploy_order_pending`. Sau lệnh deploy của người dùng, CLD08 được ghi ở [supplement CLD08](../mekoniq-r6-75be1edb-2026-12-04/README.md).

## File

Trong cây có:

- `summary.json`;
- `checksums.json`: sha256 `e73a250e…`, phủ 15 file của supplement;
- `cld07.json`: bản sao `native/container/cld07.json`;
- `image-handoff.json`.

Ngoài Git:

- Supplement đầy đủ, gồm artifact gốc và `SHA256SUMS`, cùng log guard: `robot/evidence-archive/r6-cld-native-75be1edb/supplement/` và `…/cloud-run-guard.log`.
- Hai bản tải về chưa sửa: `…/download/native/` và `…/download/image/`.
