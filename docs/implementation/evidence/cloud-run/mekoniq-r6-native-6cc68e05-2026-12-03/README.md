# R6 G-CLOUD4: CLD07 và CLD09 trên x86-64 thật (03/12/2026)

Supplement nằm cạnh [r6-candidate-01](../../venue-readiness/r6-candidate-01-6cc68e05-lab-80de706-2026-12-02/README.md), không sửa record. Record vẫn ghi CLD07 và CLD09 `not_run`. `accepted:false`.

- **Nguồn:** nhánh `r6/cld-native` ở source `6cc68e05`, được push theo cho phép của người dùng ngày 02/12. Workflow `.github/workflows/r6-cld-native.yml`, [run `46995328470`](https://github.com/phamvuhoang/mekoniq/actions/runs/46995328470/attempts/1), kết quả `success`. Image amd64 `sha256:e07d1255b4ab00dbc27a5c4359aaa77c42fc807efdbfdeb12f964fc1304a00e1`.
- **Nhập:** `node scripts/record-r6-cloud.mjs native --candidate <r6-candidate-01> --artifact <artifact> --out <supplement>`.
  - CLD07: không có issue. Mac và image cho cùng clearance `01bba932…` và cùng báo cáo `2cb0050f…`. Mac dựng báo cáo từ cùng clearance, với `bundleDigest` của image.
  - Bundle image là `f3a7cd58…`, khác Mac chỉ ở `robots/*.urdf` (cặp float libm/glibc đã ghi trong runbook).
  - CLD09: không có issue. Image không có `venue-import` hay `ifcopenshell`, và thân IFC bị từ chối.
- **Guard:** `LAB_SIMEXT_EVIDENCE_DIR=<r6-candidate-01> LAB_CLOUD_EVIDENCE_DIR=<supplement> pnpm test:acceptance -- cloud-run` qua (1/1, 489 s).
- **CLD08:** `CLD08_NOT_RUN:deploy_order_pending`. Case này cần lệnh deploy Cloud Run của người dùng, sau đó chạy `record-r6-cloud.mjs execute`.

Trong cây có `summary.json`, `checksums.json` (sha256 `416ff773…`, phủ mọi file của supplement) và `cld07.json` (bản sao `native/container/cld07.json`). Supplement đầy đủ, gồm artifact gốc và `SHA256SUMS`, nằm ở `robot/evidence-archive/r6-cld-native-6cc68e05/supplement/`. Bản tải về chưa sửa nằm ở `…/download/`.
