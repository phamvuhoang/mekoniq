# MEKONIQ R7 — Hồ sơ chế tạo và vòng đời

**Ngày thiết kế:** 2026-12-03 · **Trạng thái:** spec được người dùng duyệt ngày 03/12/2026; plan đã viết, chờ người dùng xem. Chưa có dòng code nào.

**Yêu cầu (03/12):** đọc bộ [R5~](../2026-11-25-R5~/README.md) và bộ [hardware bench](../2026-11-26-hardware-bench/README.md). Trong lúc R6 đang được implement trên `source/main`, implement R7 trên một worktree riêng.

R7 theo [roadmap R5~ §3.4](../2026-11-25-R5~/02-roadmap.md#34-r7--hồ-sơ-chế-tạo-và-vòng-đời) gồm ba đợt:

| Đợt | Nội dung |
|---|---|
| R7.1 | Hồ sơ chế tạo |
| R7.2 | Sổ từng robot theo serial |
| R7.3 | Cho thuê và tiền cọc |

## 0. Hướng đã chốt với người dùng

Ngày 03/12, sau khi được báo rằng hai điều kiện mở của R7.1 chưa có (chưa có cây CAD của Serve, chưa phương án R5 nào ở mức `documented`), người dùng quyết:

1. **Viết spec và plan trước, chạy trên đầu vào tham chiếu.** Đầu ra phải nói rõ là chưa chế tạo được.
2. **Spec và plan phủ cả R7.1–R7.3. Chỉ implement R7.1.** R7.2 và R7.3 chỉ có tài liệu: không migration, không code platform.
3. **Thay cây CAD bằng phương án A:** một cây CAD tham chiếu sinh từ assembly của Lab, trong một định dạng trung lập mà sau này CAD thật xuất sang được.
4. **Được push nhánh `r7/manufacturing`** (không phải `main`) để CI Linux chạy. `main`, Cloud Run và việc về `main` vẫn chờ lệnh riêng.

## 1. Đọc theo thứ tự

| Tài liệu | Nội dung |
|---|---|
| [01 — Spec R7.1](01-r71-manufacturing-spec.md) | `CadTreeV1`, EBOM/MBOM, kiểm lệch, hướng dẫn lắp, checklist QC, báo giá theo cấu hình, CLI, gate G-MFG1/G-MFG2 |
| [02 — Spec R7.2/R7.3](02-r72-r73-lifecycle-spec.md) | `RobotUnit`, `AsBuiltConfig`, `QcTestResult`, `ServiceEvent`, `RentalContract`, cọc thuê; chỉ là tài liệu |
| [Plan 01 — R7.1](plans/01-r71-manufacturing-package.md) | Task 0–10, sẽ thực thi trên worktree `r7/manufacturing` |
| [Plan 02 — R7.2/R7.3](plans/02-r72-r73-lifecycle.md) | Chỉ lưu; chi tiết hóa khi có lệnh chế tạo hoặc hợp đồng thuê đầu tiên |

## 2. Quan hệ với tài liệu đang có

- Bộ này nối tiếp R5~ và không sửa nó. Mọi quyết định R5- và R6- giữ hiệu lực.
- R7.1 đọc gói ứng viên phần cứng của R5 làm đầu vào điện.
- Bộ bench (B1–B3) là lane L-BENCH và không phụ thuộc R7. Khi có số đo của bàn thử, các giới hạn của checklist QC R7.1 sẽ có nguồn đo.
- ID mới:
  - yêu cầu `R7-NN`
  - case `MFG01`–`MFG08`
  - gate `G-MFG1`, `G-MFG2`, `G-MFG-CAD`, `G-MFG-DOC` (R7.1) và `G-UNIT1`, `G-SVC1`, `G-RENT1`, `G-ECON1` (R7.2/R7.3)

## 3. Những lựa chọn bộ này tự quyết, cần người dùng xem

1. Chỉ CLI và gói file cho R7.1; không route, không UI. Schema đặt ngoài `packages/contracts` để schema hash không đổi.
2. Đầu vào điện là gói ứng viên R5 đã đóng gói, không compile lại thiết kế.
3. MBOM là file soạn tay (cách chia cụm là quyết định của người chế tạo). Máy kiểm rằng mỗi dòng EBOM được tiêu thụ đúng một lần.
4. Không giá mặc định, không quy đổi tiền tệ. Catalog hôm nay có 0 báo giá, nên báo giá tham chiếu là `incomplete` và mọi tổng là `null`.
5. R7.1 không có recorder hay record qualification; gói tham chiếu commit cùng test byte-for-byte là evidence.
6. Worktree ở `robot/worktrees/r7-manufacturing`, nhánh `r7/manufacturing`. Không chạy suite nặng khi chuỗi R6 còn chạy. Về `main` chờ lệnh riêng sau khi R6 đóng.
7. R7.2/R7.3 đặt sổ của MEKONIQ trong một organization của chính platform, có một venue `depot`. Sổ cọc của đặt bàn được tổng quát hóa thay vì viết sổ thứ hai.
