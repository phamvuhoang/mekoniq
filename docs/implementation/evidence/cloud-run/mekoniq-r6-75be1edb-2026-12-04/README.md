# R6 G-CLOUD4: CLD08 trên Cloud Run, revision `00009-9hr` (03/12/2026 ~18:18Z)

`accepted:false`. Người dùng ra lệnh deploy ngày 03/12/2026: "Deploy" image CI đã test, rồi "Push sau khi deploy xong". Supplement nằm cạnh [r6-candidate-02](../../venue-readiness/r6-candidate-02-75be1edb-lab-dee62ef-2026-12-03/README.md) và không sửa record. Nó chứa cả phần native: CLD07 và CLD09 lấy từ [supplement native](../mekoniq-r6-native-75be1edb-2026-12-03/README.md).

## Đường lùi (ghi trước khi deploy)

- Cloud Run: `mekoniq-lab-runtime-00008-dkf`, khi đó nhận 100% traffic, image `…@sha256:6df09ece…` (`e4dadcab`).
- Vercel:
  - `mekoniq`: `dpl_9Sfh1sXKSjhCKtWaqRJkRBE6bM81`.
  - `mekoniq-lab`: `dpl_E1EM4EoYhN9qpCKz5mK7keUrpS8i`.

  Cả hai ở `12d2f086`.

## Image

Image không dựng lại; đó là artifact `r6-image-…` của [run `47127838992`](https://github.com/phamvuhoang/mekoniq/actions/runs/47127838992/attempts/1) trên x86-64 thật. Ba digest khớp trước khi đẩy:

- `archiveSha256` `d4a56892…` của `image.tar`;
- `imageId` `sha256:61d2b4b8…` sau `docker load`;
- `nativeImageSha256` `5df90d00…`, bằng `image.json` trong supplement native.

Image được đẩy lên Artifact Registry thành `asia-southeast1-docker.pkg.dev/mekoniq/lab/mekoniq-lab-runtime:r6-75be1edb`, digest `sha256:51a12eea…`. Config của nó là `61d2b4b8…`.

Lần đẩy đầu có tên sai: zsh đọc `$R:r` thành modifier, nên image lên thành `mekoniq-lab-runtime6-75be1edb:latest`. Image đó đã bị xoá khỏi registry ngay; registry chỉ còn package `mekoniq-lab-runtime`. Đây là cùng loại lỗi đã gặp ở R5, nên trong shell phải viết `${R}:tag`.

## Deploy

- Lệnh: `deploy/lab-runtime/cloud-run.sh --execute`, nhánh A (service đã có, giữ host). Revision `mekoniq-lab-runtime-00009-9hr` nhận 100% traffic.
- `GET /lab/v2/health` công khai trả:
  - `sourceCommit` `75be1edb`;
  - `schemaHash` `34a87e4b…`, khớp pin `dee62ef1`;
  - `venue_readiness_v1` và `irsim_2d`.
- Origin `https://lab.mekoniq.app` nhận 200; một origin khác nhận 403.

## CLD08

- **Lệnh:** `record-r6-cloud.mjs execute --release-approved`. Khoá truy cập được đọc từ Secret Manager vào biến môi trường và đã kiểm là không có trong bằng chứng.
- **Kết quả:** không có issue.
  - Producer đọc lại deployment bằng gcloud và docker (`cloud/deployment.json`, `revision.json`, `service.json`, `promotion.json`).
  - Rồi nó chạy health, admit, compile và báo cáo mẫu (`cloud/smoke.json`).
  - Bundle `f3a7cd58…`, clearance `01bba932…` và báo cáo `2cb0050f…` trùng image CI.
- **Chạy ở commit nào:** HEAD được tạm detach về `dee62ef1`, vì recorder đòi source commit theo đường dẫn phải bằng pin, mà commit docs `a0188d65` đã nằm trên đó. Sau đó HEAD về lại `main`.
- **Guard:** `LAB_R6_EXPECT_CLD08=1 LAB_SIMEXT_EVIDENCE_DIR=<r6-candidate-02> LAB_CLOUD_EVIDENCE_DIR=<supplement> pnpm test:acceptance -- cloud-run`, qua (1/1, 383 s).

## File

Trong cây có:
- `summary.json`;
- `checksums.json`, sha256 `803b3f76…`, phủ 21 file;
- `cloud/*.json`;
- `image-handoff.json`.

Ngoài Git, ở `robot/evidence-archive/r6-cld-native-75be1edb/`:
- `cld08/`: supplement đầy đủ;
- `cld08-deploy.log`, `cld08-execute.log`, `cld08-guard.log`;
- `cld08-execute-refused-on-main.log`: lần chạy trên `main` bị từ chối với `CLEAN_CANDIDATE_SOURCE_REQUIRED`.
