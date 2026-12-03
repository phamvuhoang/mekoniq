# Spec R7.2 và R7.3 — Sổ từng robot và cho thuê

**Mã:** MKQ-ENG-R7-02 · **Trạng thái:** đề xuất ngày 03/12/2026, ở mức spec gọn. Bộ này **chỉ có spec và plan; không implement** (người dùng chốt 03/12). Roadmap giữ điều kiện mở cho bước thực thi:
- R7.2 mở khi có lệnh chế tạo đầu tiên.
- R7.3 mở khi có hợp đồng thuê đầu tiên.

Không migration, không code platform nào được viết từ bộ này cho tới khi có lệnh riêng.

Đọc cùng [báo cáo thô §2 và §5](../2026-11-25-R5~/research/manufacturing-raas-hmi.md) và [nghiên cứu R5~ §4.4](../2026-11-25-R5~/01-research.md#44-chế-tạo-vòng-đời-và-cho-thuê) (giá thuê, mô hình kinh tế một robot).

## 1. Ý định

- **R7.2:** platform biết **từng chiếc robot đã chế tạo**: nó là chiếc nào (serial, nhãn QR), được lắp từ gì (cấu hình thực lắp so với gói chế tạo R7.1), đã qua kiểm tra nào, và đã sửa, thay gì.
- **R7.3:** platform biết **chiếc đó đang cho ai thuê, theo điều khoản nào**, và tiền cọc nào đang là khoản phải hoàn trả. Từ đó lãi đóng góp của từng chiếc được tính bằng **số thật**, không bằng giả định.

Cả hai là **sổ sách của MEKONIQ với tư cách bên chế tạo và bên cho thuê**. Quán là khách hàng. Đây là điểm khác cơ bản so với mọi module hiện có của platform, vốn là công cụ vận hành của chính quán.

## 2. Hiện trạng trong code (đọc ngày 03/12 tại `dee62ef1`)

| Quan sát | Nguồn | Hệ quả |
|---|---|---|
| Robot là aggregate `kind:'robot'` trong `aggregate_snapshot`, khóa theo (organization_id, venue_id). Không có bảng robot riêng | `supabase/migrations/20261030000100_journal.sql`, `domain/configuration/layout.ts`, `trial-import.ts` | Một robot cho thuê chuyển quán chưa có chỗ ghi. `RobotUnit` phải là thực thể riêng, **không** thêm trường phần cứng vào robot của quán (`HARDWARE_PROFILE_IMMUTABLE`) |
| Không có serial, revision phần cứng, cấu hình thực lắp hay sổ bảo trì ở đâu cả. `continuity/maintenance-window.ts` là về phần mềm | grep toàn platform | R7.2 là mới hoàn toàn |
| `Money {currency, minor}`: số nguyên dạng chuỗi, tính bằng BigInt, VND mặc định; có `sumMoney`, `allocateMinor` | `wire.ts`, `domain/shared/money.ts` | Mọi số tiền của R7.3 dùng `Money`, không dùng `number` |
| Tiền cọc là khoản phải trả đã có: `liability = paid − applied − returned − forfeited`, các lệnh `Deposit.Receive/Apply/Return`, mất cọc qua `Booking.NoShow` với quyền `deposit.manage` | `domain/reservations/deposit.ts` | Tổng quát hóa sổ này cho hợp đồng thuê; không viết sổ thứ hai |
| `Payment.Claim` chỉ tạo quan sát `unverified`; chỉ `Payment.VerifyManual` biến nó thành tiền | `billing/payment-ledger.ts`, `tenders.ts` | Tiền cọc thuê và tiền thuê đi qua đúng đường này (bất biến "khách báo đã trả không phải là thanh toán") |
| Thêm một lệnh: handler → `registerRestaurantModules` → `commandPermissions` → `rbac.ts` → route → migration | `domain/restaurant.ts`, `application.ts`, `cloud-web/src/server/modules/routes.ts` | Plan theo đúng đường này. Mẫu nhỏ là `procurement/supplier.ts`; mẫu có route và bảng là e-invoice |
| 15 migration, tên `YYYYMMDDHHMMSS_snake.sql` | `supabase/migrations` | Migration mới đặt tên theo quy ước đó |

## 3. Quyết định trọng tâm (đề xuất)

1. **MEKONIQ là một organization của chính platform**, có một venue `depot` (kho và xưởng). `RobotUnit`, `AsBuiltConfig`, `QcTestResult`, `ServiceEvent`, `RentalContract` và sổ cọc thuê là aggregate trong scope (MEKONIQ, depot). Nhờ vậy đường ghi duy nhất `processCommand`, journal, idempotency và RLS được dùng lại mà không đổi khóa của `aggregate_snapshot`.
   - Vị trí hiện tại của một chiếc là một **trường**, không phải khóa phân vùng.
   - Quán khách hàng chỉ được nhắc tới bằng id (org, venue), chỉ đọc.
2. **Gắn chiếc robot với robot của quán bằng lệnh tường minh.** `RobotUnit.Deploy` ghi `unitId ↔ (customerOrg, customerVenue, robotId)`; `RobotUnit.Recall` gỡ liên kết. Hết hạn hợp đồng **không bao giờ** tự gỡ hay tắt robot, đúng bất biến "quyền điều khiển robot không bao giờ tự chuyển khi hết giờ".
3. **Cấu hình thực lắp là snapshot có hash, chỉ thêm không sửa.** Mỗi lần lắp mới hay thay linh kiện tạo một `AsBuiltConfig` có `sequence` mới, `supersedesId` và `cause`. Không bản nào bị sửa.
4. **QC trỏ về mẫu của R7.1.** `QcTestResult` mang `templateKey`, `templateRevision` và digest của `qc-template.json` trong gói chế tạo. Kết quả lấy từ người đo. Mục an toàn không bao giờ "đạt" bằng máy.
5. **"Xuất xưởng" và "đủ điều kiện cho thuê" là lệnh của người**, không phải trạng thái tính ra.
   - `RobotUnit.Release` đòi mọi mục QC bắt buộc đã có kết quả đạt, cộng `releasedBy`.
   - G-SAFE1 vẫn là điều kiện ngoài: lệnh từ chối nếu chưa có tham chiếu tới biên bản đánh giá an toàn do người có chuyên môn ký.
6. **Tiền cọc là khoản phải trả.** Công thức nợ của sổ cọc đặt bàn được tách thành hàm dùng chung, giữ nguyên. **Đường tiền thì không dùng chung**: cọc đặt bàn nhận và trả qua ca thu ngân (`CashMovementRecorded`), còn cọc thuê ở `depot` không có ca thu ngân. Cọc thuê vì vậy nhận qua `Payment.Claim` → `Payment.VerifyManual` (thường là chuyển khoản) và hoàn bằng một lệnh hoàn có chứng từ. Mất cọc đòi quyền riêng và lý do. Hoàn cọc có `refundDueAt`.
7. **Kinh tế vòng đời chỉ từ số thật.** Báo cáo theo từng chiếc lấy:
   - tiền thuê **đã thanh toán**;
   - giá vốn từ báo giá của cấu hình thực lắp;
   - chi phí và thời gian dừng từ `ServiceEvent`.

   Tiền cọc không bao giờ là doanh thu. Không dự báo trong sản phẩm; mô hình độ nhạy (`probes/raas_sanity.py`) vẫn chỉ là probe.
8. **Tên trường theo AAS.** Dùng Digital Nameplate, Hierarchical Structures, Software Nameplate và Service Request Notification, để việc xuất AAS về sau là cơ học. Không áp AAS nguyên khối.
9. **InvenTree vẫn theo điều kiện cũ.** Khi có đơn mua cho lô từ năm chiếc, hoặc khi lần thay linh kiện đầu tiên ở hiện trường cần truy nguồn theo serial, InvenTree thành hệ ghi sổ chế tạo. Lúc đó `AsBuiltConfig` nhận snapshot một chiều từ nó; các lệnh R7.2 trong platform vẫn giữ nguyên.

## 4. Thực thể

Tên trường viết theo AAS khi có. Mọi số tiền là `Money`.

| Thực thể | Trường chính | Lệnh |
|---|---|---|
| `RobotUnit` | `unitId`, `globalAssetId` (URL trên nhãn QR, IEC 61406-1), `SerialNumber`, `ManufacturerProductDesignation`, `HardwareVersion`, `DateOfManufacture`, `manufacturingPackage {digest, candidateDigest, designId}`, `lifecycleState` (`building → qc → released → deployed → in_service → retired`), `location` | `RobotUnit.Register`, `.Release`, `.Deploy`, `.Recall`, `.Retire` |
| `AsBuiltConfig` | `unitId`, `sequence`, `supersedesId`, `effectiveFrom`, `nodes[] {ebomLineId, partNumber, revision, SerialNumber \| batchCode, BulkCount}`, `software[] {name, InstalledVersion, InstallationChecksum}`, `parameterArchiveSha256`, `deviations[] {ebomLineId, kind, note, approvedBy}`, `cause`, `sha256` | `AsBuilt.Record` (lúc lắp), sinh lại qua `Service.Close` |
| `QcTestResult` | `unitId`, `templateKey`, `templateRevision`, `templateDigest`, `value`, `unit`, `lowLimit`, `highLimit`, `result`, `instrumentId`, `operator`, `station`, `startedAt`, `finishedAt`, `attachmentSha256`, `retestOf` | `Qc.Record`. Mỗi lần thử là một kết quả; kết quả mới nhất quyết định |
| `ServiceEvent` | `ServiceRequestNotificationId`, `Status`, `Priority`, `ServiceType`, `RelatedAsset` = unitId, `ShortText`, `ErrorCode`, `StartOfFault`, `removed[]`, `installed[]`, `labourMinutes`, `cost: Money`, `downtimeFrom`, `downtimeTo`, `resultingAsBuiltConfigId` | `Service.Open`, `.Close` |
| `RentalContract` | `contractId`, `unitId`, `customer {organizationId, venueId}`, `startDate`, `endDate`, `monthlyRent: Money`, `depositRequired: Money`, `slaTerms` (văn bản kèm sha256), `status` (`draft → active → ended → closed`) | `Rental.Draft`, `.Activate` (đòi cọc đã nhận đủ), `.End`, `.Close` (đòi cọc đã hoàn hoặc đã xử lý) |
| Cọc thuê | Aggregate `rental-deposit` dùng chung hàm nợ với `deposit.ts`: `paid`, `applied`, `returned`, `forfeited`, `refundDueAt` | `RentalDeposit.Receive` (đòi một payment đã verify), `.Apply`, `.Refund` (chứng từ chuyển khoản), `.Forfeit` (quyền `rental.deposit.forfeit`, lý do bắt buộc). Không đụng ca thu ngân |
| Tiền thuê | Kỳ thu hằng tháng là khoản phải thu. Thanh toán đi qua `Payment.Claim` → `Payment.VerifyManual`; hóa đơn điện tử qua đường e-invoice sẵn có | `Rental.Charge` (sinh kỳ thu, không tự động thu tiền) |

**Quyền mới:**
- `fleet_asset.manage` cho R7.2
- `rental.manage` và `rental.deposit.forfeit` cho R7.3

Các quyền này chỉ cấp cho vai trò trong org MEKONIQ, không cho vai trò của quán. Quán đọc được hợp đồng của mình qua một route chỉ đọc (R7.3, tùy chọn).

## 5. Bảng mới (plan ghi đầy đủ, chưa viết)

`aggregate_snapshot` đủ cho trạng thái. Chỉ thêm hai thứ:
- `robot_unit_label`: tra từ `globalAssetId` hoặc `SerialNumber` ra `unitId`, duy nhất toàn hệ thống. QR là định danh nên phải tra được nhanh và không trùng.
- `as_built_attachment`: sha256, kích thước và đường dẫn storage của ảnh, biên bản và file tham số. File nằm trong Supabase Storage, không nằm trong snapshot.

Mỗi migration đi kèm `supabase db push` vào project đích **trước** khi push code. Đây là luật trong `docs/operations/cloud-deployment.md`.

## 6. Case và gate (dự kiến)

| Gate | Nội dung | Mở khi |
|---|---|---|
| G-UNIT1 | Đăng ký, gắn nhãn, ghi cấu hình thực lắp, QC, xuất xưởng: lệnh và bất biến (chỉ thêm, xuất xưởng đòi QC đủ và G-SAFE1, không tự chuyển quyền) | Lệnh chế tạo đầu tiên |
| G-SVC1 | Sự kiện dịch vụ sinh cấu hình mới; truy được chuỗi cấu hình của một serial | Như trên |
| G-RENT1 | Hợp đồng, kỳ thu, cọc là khoản phải trả, không tự gỡ robot khi hết hạn, "khách báo đã trả" không phải thanh toán | Hợp đồng thuê đầu tiên |
| G-ECON1 | Báo cáo lãi đóng góp theo chiếc chỉ từ số đã thanh toán và đã ghi | Như trên, cộng ít nhất một tháng thu thật |

## 7. Chủ ý hoãn

- Thanh toán tự động hay định kỳ qua cổng thanh toán.
- Hợp đồng nhiều robot. Một hợp đồng một chiếc là đủ cho tới khi có khách cần.
- Tân trang có quy trình riêng. Hiện nó là `ServiceEvent` cộng các mục QC.
- Định giá còn lại và khấu hao kế toán.
- Xuất AAS.
- Cổng cho quán tự xem lịch bảo trì.
- Đồng bộ InvenTree, theo điều kiện ở §3 mục 9.

## 8. Câu hỏi để lại cho lúc mở

1. Tổ chức MEKONIQ trong platform: dùng một org thật trên production, hay tách một project Supabase riêng cho sổ sách nội bộ? Spec chọn org thật để dùng lại RLS và journal. Câu này cần người dùng quyết trước G-UNIT1.
2. Hợp đồng thuê có cần hóa đơn điện tử cho từng kỳ ngay từ hợp đồng đầu không? Điều đó tùy loại hình doanh nghiệp xuất hóa đơn.
3. Ai ký biên bản đánh giá an toàn để `RobotUnit.Release` được chạy? (L-SAFE)
