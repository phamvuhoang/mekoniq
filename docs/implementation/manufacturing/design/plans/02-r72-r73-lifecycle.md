# R7.2 Sổ từng robot và R7.3 Cho thuê — Implementation Plan (chỉ lưu, chưa thực thi)

> **Không thực thi plan này** cho tới khi người dùng ra lệnh riêng. Điều kiện mở theo roadmap: R7.2 khi có lệnh chế tạo đầu tiên, R7.3 khi có hợp đồng thuê đầu tiên. Lúc mở, đọc lại hiện trạng code (plan viết tại `dee62ef1`, 03/12/2026), trả lời ba câu ở [spec 02 §8](../02-r72-r73-lifecycle-spec.md#8-câu-hỏi-để-lại-cho-lúc-mở), rồi chi tiết hóa từng task thành các bước TDD đầy đủ.
>
> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development hoặc superpowers:executing-plans, sau khi task được chi tiết hóa.

**Goal:** Platform ghi được từng chiếc robot đã chế tạo (serial, cấu hình thực lắp, QC, dịch vụ), và việc cho thuê chiếc đó (hợp đồng, kỳ thu, cọc là khoản phải trả, kinh tế theo chiếc từ số thật).

**Architecture:** Aggregate mới trong scope (org MEKONIQ, venue `depot`), qua đường ghi duy nhất `processCommand`. Hai bảng phụ cho tra nhãn và tệp đính kèm. Công thức nợ của `reservations/deposit.ts` được tách thành hàm dùng chung. Tiền đi qua `Payment.Claim` → `Payment.VerifyManual`.

**Tech Stack:** TypeScript domain (`packages/domain`), Next.js route (`apps/cloud-web`), Supabase Postgres migration, vitest (unit, integration cần Supabase local).

**Spec:** [`../02-r72-r73-lifecycle-spec.md`](../02-r72-r73-lifecycle-spec.md)

## Global Constraints

- Thêm một lệnh theo đúng đường này, theo thứ tự:
  1. handler bằng `handle(registry,'X.Y',…)`;
  2. đăng ký trong `registerRestaurantModules` (`packages/domain/src/restaurant.ts`);
  3. thêm vào `commandPermissions`;
  4. cấp vai trò trong `apps/cloud-web/src/server/modules/identity/rbac.ts`;
  5. route `add(...)` trong `apps/cloud-web/src/server/modules/routes.ts`.
- Mọi số tiền là `Money {currency, minor}` (`packages/domain/src/shared/money.ts`). Không dùng `number` cho tiền.
- Migration đặt tên `YYYYMMDDHHMMSS_snake.sql`, bước 100. Chạy `pnpm exec supabase db push` vào project đích **trước** khi push code (`docs/operations/cloud-deployment.md`).
- Bất biến, mỗi cái có test:
  - hết hạn hợp đồng không tự gỡ hay tắt robot;
  - "khách báo đã trả" không phải thanh toán;
  - cọc không bao giờ là doanh thu;
  - `AsBuiltConfig` chỉ thêm, không sửa;
  - mục QC an toàn không "đạt" bằng máy;
  - `RobotUnit.Release` đòi tham chiếu biên bản an toàn có người ký.
- Quyền `fleet_asset.manage`, `rental.manage`, `rental.deposit.forfeit` chỉ cấp cho vai trò trong org MEKONIQ.
- Push `main` deploy production. Mọi push, `db push` và deploy cần lệnh của người dùng.

## Review Focus

1. Hai lệnh `RobotUnit.Register` song song với cùng `SerialNumber` hoặc `globalAssetId` → một bị từ chối (ràng buộc duy nhất của `robot_unit_label`, không chỉ kiểm trong app).
2. `Rental.Activate` khi cọc mới chỉ được *claim* (chưa verify) → từ chối.
3. `Service.Close` trên một chiếc mà `AsBuiltConfig` hiện hành đã bị một sự kiện khác thay → xung đột phiên bản (`expectedVersion`), không ghi đè.
4. `RentalDeposit.Refund` vượt quá nợ còn lại, hoặc khác tiền tệ → từ chối.
5. Người dùng của quán gọi route của MEKONIQ → 403. Đọc hợp đồng của quán khác → 404.

---

## Phần A — R7.2

### Task A1: Org MEKONIQ, venue `depot`, quyền

- **Files:** `supabase/migrations/<ts>_mekoniq_depot.sql` (seed theo cách `pnpm local:bootstrap` làm, chỉ cho local; trên production tạo bằng lệnh vận hành có người duyệt); `rbac.ts`; `packages/domain/src/restaurant.ts` (`commandPermissions`).
- **Test:** `tests/integration/fleet-asset-permissions.test.ts`. Vai trò quán không có `fleet_asset.manage`; vai trò MEKONIQ có.

### Task A2: `RobotUnit` và nhãn

- **Files:** `packages/domain/src/fleet-asset/unit.ts`; `supabase/migrations/<ts>_robot_unit_label.sql` (`unique(global_asset_id)`, `unique(serial_number)`).
- **Lệnh:**
  - `RobotUnit.Register {serialNumber, globalAssetId, manufacturingPackage:{digest, candidateDigest, designId}}`
  - `.Release {releasedBy, safetyAssessmentRef}`
  - `.Deploy {customer:{organizationId, venueId}, robotId}`
  - `.Recall`
  - `.Retire`
- **Trạng thái:** `building → qc → released → deployed → in_service → retired`. Mọi chuyển trạng thái khác bị từ chối.
- **Test:** `tests/unit/fleet-asset-unit.test.ts`:
  - chuyển trạng thái hợp lệ và không hợp lệ;
  - `Release` thiếu `safetyAssessmentRef` → từ chối;
  - `Deploy` không đổi robot aggregate của quán.

  `tests/integration/fleet-asset-unit.test.ts`: Review Focus 1.

### Task A3: `AsBuiltConfig` và `QcTestResult`

- **Files:** `packages/domain/src/fleet-asset/as-built.ts`, `qc.ts`; `supabase/migrations/<ts>_as_built_attachment.sql`; Supabase Storage bucket `as-built` (private).
- **Lệnh:**
  - `AsBuilt.Record`: snapshot băm theo `hashJson`, với `sequence = trước + 1` và `supersedesId`.
  - `Qc.Record`: `templateDigest` phải trùng digest của `qc-template.json` trong gói chế tạo của chiếc đó. Kết quả lần thử mới nhất quyết định.
- **Test:**
  - không sửa được snapshot;
  - QC với template lạ → từ chối;
  - `Release` khi còn mục bắt buộc chưa đạt → từ chối;
  - mục `safety:true` chỉ nhận kết quả do người ghi, kèm `attachmentSha256`.

### Task A4: `ServiceEvent`

- **Files:** `packages/domain/src/fleet-asset/service.ts`.
- **Lệnh:** `Service.Open`; `Service.Close {removed[], installed[], labourMinutes, cost: Money, downtimeTo}` sinh `AsBuiltConfig` mới với `cause:'service:<id>'`.
- **Test:** Review Focus 3; chuỗi cấu hình của một serial đọc được theo thứ tự `sequence`.

### Task A5: Route và màn hình tối thiểu

- **Files:** route `/v1/fleet-assets/...` trong `routes.ts`, `apps/cloud-web/src/server/modules/fleet-asset/*`; màn hình danh sách và chi tiết một chiếc trong cloud-web (song ngữ theo quy ước của app).
- **Test:**
  - `tests/integration/fleet-asset-routes.test.ts`: Review Focus 5;
  - một e2e Playwright: đăng ký, ghi QC, xuất xưởng.

---

## Phần B — R7.3

### Task B1: Hàm nợ dùng chung

- **Files:** tách `liability(paid, applied, returned, forfeited)` từ `packages/domain/src/reservations/deposit.ts` sang `packages/domain/src/shared/liability.ts`; `deposit.ts` gọi lại.
- **Test:** test đặt cọc hiện có (`tests/integration/reservations.test.ts`) giữ nguyên và đạt. Thêm unit test cho hàm mới.

### Task B2: `RentalContract`

- **Files:** `packages/domain/src/rental/contract.ts`.
- **Lệnh:**
  - `Rental.Draft {unitId, customer, startDate, endDate, monthlyRent, depositRequired, slaTerms:{sha256}}`
  - `.Activate` (đòi cọc nhận đủ, đã verify, và unit ở `deployed`)
  - `.End`
  - `.Close` (đòi nợ cọc bằng 0)
- **Test:** Review Focus 2; `End` không phát lệnh nào tới robot hay unit (bất biến không tự chuyển quyền).

### Task B3: `RentalDeposit`

- **Files:** `packages/domain/src/rental/deposit.ts`.
- **Lệnh:**
  - `RentalDeposit.Receive {paymentId}`: payment phải ở trạng thái captured qua `Payment.VerifyManual`.
  - `.Apply`
  - `.Refund {amount, evidenceSha256}`
  - `.Forfeit {amount, reason}`: quyền `rental.deposit.forfeit`, `reason` khác rỗng.
- **Test:** Review Focus 4; nợ = paid − applied − returned − forfeited ở mọi bước; cọc không bao giờ xuất hiện trong báo cáo doanh thu.

### Task B4: Kỳ thu

- **Files:** `packages/domain/src/rental/charge.ts`.
- **Lệnh:** `Rental.Charge {period:'YYYY-MM'}` sinh một khoản phải thu bằng `monthlyRent`. Lệnh idempotent theo `(contractId, period)`. Thanh toán đi qua đường payment sẵn có; hóa đơn điện tử dùng đường e-invoice hiện có, nếu câu hỏi 2 ở spec trả lời "có".
- **Test:** sinh trùng kỳ → cùng kết quả; claim chưa verify không làm giảm khoản phải thu.

### Task B5: Kinh tế theo chiếc

- **Files:** `packages/domain/src/reporting/unit-economics.ts`; route chỉ đọc.
- **Công thức:** đóng góp = tiền thuê đã thanh toán − giá vốn (báo giá của cấu hình thực lắp, `null` nếu thiếu) − Σ `ServiceEvent.cost`. Thời gian dừng lấy từ `downtimeFrom/To`. Không dự báo.
- **Test:**
  - giá vốn thiếu → đóng góp `null`, không phải 0;
  - cọc không vào doanh thu;
  - chỉ tính khoản đã verify.

### Task B6: Đóng

Chạy chuỗi CI đầy đủ có Supabase. Sau đó, theo lệnh người dùng: `supabase db push`, rồi push và deploy. Ghi gate G-UNIT1, G-SVC1, G-RENT1, G-ECON1 trong `docs/implementation/manufacturing/README.md`.
