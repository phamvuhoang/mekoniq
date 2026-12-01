# Cloud Run chạy `e4dadcab` (revision `00008-dkf`, 02/12/2026)

`accepted:false`. Deploy theo lệnh của người dùng ngày 02/12/2026 ("commit hồ sơ, push main, deploy cloud run, rồi cùng nhau ký acceptance"); lệnh này không kèm lệnh chạy CLD06 và không có smoke R4.

- **Image:** artifact CI CLD05 (run `46532153404`, runner x86-64 thật), không dựng lại. Ba digest khớp trước khi đẩy: `archiveSha256` `62cc22fc…` của `image.tar`, `imageId` `sha256:2587aadd…` sau `docker load`, `nativeImageSha256` `4d66b2a6…` trùng giá trị trong `r5-candidate-04`. Đẩy lên Artifact Registry thành `…/mekoniq-lab-runtime:r5-e4dadcab` (`sha256:6df09ece…`). Một lần đẩy nhầm sang tên `mekoniq-lab-runtime5-e4dadcab` (lỗi tag trong shell) đã bị xoá; registry còn sáu image.
- **Deploy:** `deploy/lab-runtime/cloud-run.sh --execute` (service có sẵn, giữ host), 100 % traffic. Thay `00007-q9t` (`9de1a285`). `GET /lab/v2/health` công khai trả `sourceCommit` `e4dadcab`, `schemaHash` `20dcb91d…` (không đổi), có `mujoco_arm` và `mujoco_3d`. Origin `https://lab.mekoniq.app` được phép, origin khác trả 403; `www.mekoniq.app/health/ready` `{"ready":true}`.
- **Đường lùi (ghi trước khi deploy):** Cloud Run `mekoniq-lab-runtime-00007-q9t`; Vercel `dpl_3rC4ZL5pF52sWu2CSktVGo9cP8x8` (mekoniq), `dpl_Cs3oynGAt2TgLtQGfnvL2WSKz6fK` (mekoniq-lab).
- **Sau deploy**, CLD06 được đo trên `00008-dkf` và đọc lại cùng record candidate 04. CLD06 ghi nhận `CLD06_TOLERANCE_EXCEEDED:peakDecelerationMps2`. [Số liệu và kết quả guard đóng](../mekoniq-r5-cld06-2026-12-02/README.md)
