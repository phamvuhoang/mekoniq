# CLD06 chấm lại trong R6 (cửa sổ 10 tick)

CLD06 chuyển từ R5 sang R6 khi đóng R5. Supplement R5 [`../mekoniq-r5-cld06-2026-12-02/`](../mekoniq-r5-cld06-2026-12-02/) và verdict của nó (`failed`, `CLD06_TOLERANCE_EXCEEDED`) giữ nguyên, không ghi lại.

**Sự kiện (đo từ stream vật lý của hai run):** dừng khẩn ở tick 601. Cả Mac (arm64) và Cloud Run (x86-64) xác nhận receipt và torque bánh bằng 0 ngay tick đó. Điều kiện vào phanh trùng nhau. Quãng dừng lệch 0.09%, thời gian dừng lệch 1.2%. Đỉnh giảm tốc trên cửa sổ 5 tick: Mac 0.17205, Cloud 0.18103 m/s², lệch 5.215% (giới hạn 5%).

**Giả thuyết (chưa chứng minh):** số thực khác nhau giữa hai nền tảng làm hai quỹ đạo tách dần, và đỉnh trên một cửa sổ ngắn khuếch đại chênh lệch đó. Ngày 02/12 có một ví dụ cùng loại: `quat_to_rpy` cho `0.12000000000000001` với libm macOS và `0.12` với glibc. Chẩn đoán nằm ở `robot/evidence-archive/r6-cld06-diagnosis-e4dadcab/out.txt`, gồm bảng cửa sổ 1–100 tick, giảm tốc trung bình và giảm tốc làm mượt.

**Quyết định (người dùng, 02/12/2026):** chấm đỉnh giảm tốc trên cửa sổ trượt 10 tick (200 ms), giữ dung sai 5% và điều kiện vào phanh. Đỉnh 5 tick giữ làm chẩn đoán. Cửa sổ được chọn **sau khi đã thấy dữ liệu**.

| Chỉ số | Mac | Cloud | Lệch | Kết quả |
|---|---|---|---|---|
| Đỉnh giảm tốc, 10 tick | 0.16762 | 0.16841 | 0.469% | đạt |
| Đỉnh giảm tốc, 5 tick (chẩn đoán R5) | 0.17205 | 0.18103 | 5.215% | không đạt |

[`cld06-rescore.json`](cld06-rescore.json) ràng buộc với sha256 của `qualification.json` r5-candidate-04 và của `checksums.json` của supplement. Record vẫn `accepted:false`.

Tái lập (cần supplement đã giải nén, có `physics/` và `mac/physics/`, tại `robot/evidence-archive/r5-cld06-e4dadcab/`):

```sh
node scripts/record-r6-cld06.mjs <supplement dir> <r5 qualification.json> <out.json>   # từ chối ghi đè
LAB_SIMEXT_EVIDENCE_DIR=<r5-candidate-04 đã giải nén> LAB_CLOUD_EVIDENCE_DIR=<supplement dir> \
  LAB_CLD06_RESCORE=docs/implementation/evidence/cloud-run/mekoniq-r6-cld06-window10-2026-12-02/cld06-rescore.json \
  pnpm test:acceptance -- cloud-run
```

CLD06 không phải case R6. Nó không mở hay đóng G-CLOUD4.
