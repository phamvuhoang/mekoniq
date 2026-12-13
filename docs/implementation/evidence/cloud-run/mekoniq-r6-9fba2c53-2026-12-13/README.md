# Bản phát hành `9fba2c53`: CLD07–CLD09 trên Cloud Run, revision `00013-dv9` (13/12/2026 ~13:19Z)

Supplement mang `accepted:false`. Bước 3 trong lệnh "làm 2-4" của chủ dự án gồm 3a (dựng và kiểm image amd64) và 3b (deploy).
- Supplement nằm cạnh record đầu vào R6 `r6-7525e01f-chain` của chuỗi phát hành `9fba2c53` và không sửa record đó.
- Record phát hành của chuỗi: [`a0-candidate-02`](../../arm-track/a0-candidate-02-9fba2c53-lab-9152866-2026-12-13/README.md).
- Runbook: [r6-qualification.md](../../../../operations/r6-qualification.md#phần-cloud-g-cloud4), [r5-qualification.md](../../../../operations/r5-qualification.md#cld06-quy-trình-phát-hành-hiện-hành).

**G-CLOUD5 của `a0-candidate-02` vẫn `not_run`.** Tool CLD10/CLD11 (`scripts/a0-cloud.mjs`, `A0_BASE`) còn ghim vào `a0-candidate-01` / `1386e5c5`. Một supplement A0 cho `a0-candidate-02` cần đổi source, ghim lại và một tuple mới. Việc đó do chủ dự án quyết; chưa làm.

## Kết quả

| Case | Issue |
|---|---|
| CLD07 (image x86-64 chấm cùng kết quả với Mac) | `[]` |
| CLD08 (Cloud Run phục vụ đánh giá) | `[]` |
| CLD09 (image không có tool IFC, thân IFC bị từ chối) | `[]` |

Guard cuối: `LAB_R6_EXPECT_CLD08=1 LAB_SIMEXT_EVIDENCE_DIR=<r6-7525e01f-chain> LAB_CLOUD_EVIDENCE_DIR=<supplement> pnpm test:acceptance -- cloud-run`. Kết quả 1/1 qua trong 359,6 s, load 3,0 lúc bắt đầu.

## Đường lùi (ghi trước khi deploy)

- **Cloud Run:** `mekoniq-lab-runtime-00012-4p8`, khi đó nhận 100 % traffic.
  - Image `asia-southeast1-docker.pkg.dev/mekoniq/lab/mekoniq-lab-runtime@sha256:3d83f38f6b3a1f4094b330267d61d4cb500a0174069fed8233573cfc60afef91`.
  - Health báo `sourceCommit` `e610ea0d`.
  - Lệnh lùi: `gcloud run services update-traffic mekoniq-lab-runtime --project mekoniq --region asia-southeast1 --to-revisions=mekoniq-lab-runtime-00012-4p8=100`.
- **Vercel:** cả hai deployment tạo ngày 07/12/2026.
  - `mekoniq`: `dpl_9Y6axFQPWkJj46ihbMAQVN3ttX7u`.
  - `mekoniq-lab`: `dpl_HPrSEJUchMrWYRGJWZ5JhnKMQXSx`.

## Image

Image không dựng lại. Nó là artifact `r6-image-…` của [run `49107868906`](https://github.com/phamvuhoang/mekoniq/actions/runs/49107868906/attempts/1), workflow `r6-cld-native.yml`, chạy trên x86-64 thật. Nhánh `r6/cld-native` được đẩy đúng source commit `9fba2c53`.

Ba digest khớp trước khi đẩy:
- `archiveSha256` của `image.tar`: `2669ecedde1bba2c2508fe0a4cd60f15ef892454c811b2cda1bde00d2c95343c`.
- `imageId` sau `docker load`: `sha256:b38cc85a945509f9929465e8794b8d5fb696ceebfd412635dbc96509edf4d882` (linux/amd64, nhãn revision `9fba2c53`).
- `nativeImageSha256`: `9e29db7d…`, bằng sha256 của `native/image.json`.

Image được đẩy lên Artifact Registry thành `…/mekoniq-lab-runtime:r6-9fba2c53`, digest `sha256:fa69dce7a80cdb6dfe255827e1e9fc102fb963c47a3fbb4b1a658af1c1a449b6`. Config của manifest là `b38cc85a…`.

## Deploy

- **Deploy:** `deploy/lab-runtime/cloud-run.sh --execute`, nhánh A (service đã có, giữ host), với `IMAGE` theo digest.
  - Traffic của service đang ghim vào `00012-4p8`, nên revision mới `mekoniq-lab-runtime-00013-dv9` lên với 0 % traffic.
  - Sau đó chạy `gcloud run services update-traffic … --to-latest`, như bước 3 của CLD06. Lúc 13:19:33Z, `00013-dv9` nhận 100 %.
- **So spec revision cũ với mới:** chỉ khác digest image, cùng operation-id, nonce và nhãn route của gcloud. Nhãn route thiếu vì lúc đọc revision chưa có traffic.
  - Không đổi: service account `mekoniq-lab-runtime@mekoniq.iam.gserviceaccount.com`; `LAB_ALLOW_ORIGIN=https://lab.mekoniq.app`; `LAB_PUBLIC_HOST`; secret `lab-access-key:latest`; gen2, tối đa 1, tối thiểu 0, concurrency 20, timeout 3600, 1 CPU, 2 GiB.
- **`GET /lab/v2/health`** trả:
  - `sourceCommit` `9fba2c53d37a788a4c757a87055119279474d905`;
  - `schemaHash` `cba488d798bc55b5dbd0fb4fefe77704b01a9d947238847a9e7e7192fae6816c`.
  - Health không có trường artifact. `cloud/deployment.json` ghi artifact `2b5ab80d68e8f32fb641ed455bec50a6ac8c730c90c984c628eacb1142c5dbe1` và Lab `91528668`.

## CLD07 và CLD09 (phần native)

`record-r6-cloud.mjs native` exit 0, không có issue. Lệnh chạy trong worktree `ci-green`, tức tuple `9fba2c53` / `91528668`.
- Digest:
  - bundle của image `f3a7cd58…`;
  - clearance `01bba932…`, Mac biên dịch lại cho cùng giá trị;
  - báo cáo `2cb0050f…`.
- IFC: thân thô bị từ chối 415 `JSON_REQUIRED`, thân JSON bị từ chối 422. Danh mục tool không có `venue-import`.

Lượt guard đầu trên supplement native hết hạn 1200 s sau 2159 s (12:22–12:58Z). Lúc kết thúc, load là 24,5 và swap 13,5/14,3 GB. Ở 12:59Z, các dịch vụ nền macOS ăn CPU nhiều nhất: `mobileassetd` 45 %, `modelcatalogd` 41 %.

Chạy lại một lần, riêng, cùng lệnh và cùng hạn: 1/1 qua trong 374 s. Load lúc đó giảm từ 12 xuống 3,8–5,6. Để so: guard R6 ở bước 34 của chuỗi mất 5,9 phút.

Kết luận: lần đầu hỏng vì máy quá tải, không phải vì một phép kiểm. Không nới hạn, không đổi code. Lượt đầu không có số đo tải trong lúc chạy.

## CLD08

- **Lệnh:** `record-r6-cloud.mjs execute --release-approved`, chạy trong worktree `ci-green`. Lệnh này không chạy được trên `main`, vì commit docs `3d552dc4` đổi source commit theo đường dẫn.
- **Khoá truy cập** được đọc từ Secret Manager vào biến môi trường. Không có file nào trong bằng chứng chứa khoá.
- **Kết quả:** không có issue.
  - Producer đọc lại deployment bằng gcloud và docker: `cloud/deployment.json`, `revision.json`, `service.json`, `promotion.json`.
  - Rồi nó chạy health, admit, compile và báo cáo mẫu: `cloud/smoke.json`.
  - Bundle `f3a7cd58…` và báo cáo `2cb0050f…` trùng image CI.

## File

Trong cây:
- `summary.json`;
- `checksums.json` (sha256 `c9a35062…`, phủ 21 file);
- `cloud/*.json`;
- `native/`, gồm artifact bằng chứng của run CI;
- `image-handoff.json`.

Ngoài Git, ở `robot/evidence-archive/release-chain-9fba2c53/cloud-amd64/`:
- `image/image.tar`;
- `evidence/`;
- `native-supplement/`;
- `cld08/`;
- `deploy/`: lệnh và output 01–13, diff spec, lệnh lùi;
- `cloud-run-before/`, `vercel-before/`;
- `native-guard.log`, `native-guard-2.*`.
