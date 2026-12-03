# R7.1 — Gói chế tạo (manufacturing package)

R7.1 biến một gói ứng viên phần cứng R5 (`scripts/lab-hardware.mjs package`) cộng một cây CAD, một kế hoạch MBOM, một chính sách báo giá và các tùy chọn cấu hình thành một gói chế tạo: EBOM, MBOM, hướng dẫn lắp (mỗi dây một bước), checklist QC cuối dây chuyền, báo giá theo cấu hình và báo cáo kiểm lệch. Gói luôn có `status:'draft'`, `hardwareValidated:false`, `controlAuthority:false`; `manufacturable` chỉ `true` khi không còn blocker nào. Spec: `design/01-r71-manufacturing-spec.md` (bản sao từ `robot/docs/2026-12-03-R7/`).

Kiểm lệch thì **từ chối** (exit 2, không ghi gói): cây CAD khác assembly (`CAD_ASSEMBLY_MISMATCH`), MBOM thiếu/thừa/trùng dòng, file chế tạo sai sha. Thứ chỉ "chưa sẵn sàng sản xuất" thì thành **blocker**: gói vẫn được ghi với `manufacturable:false`.

Code: `packages/lab-runtime/src/engineering/manufacturing/` (runtime không import thư mục này; `tests/unit/manufacturing-boundary.test.ts` giữ ranh giới, nên R7.1 không đổi schema hash hay artifact của runtime). Schema: `robotics/manufacturing/schemas/`. Fixture: `robotics/manufacturing/fixtures/`.

## Lệnh

```sh
F=robotics/manufacturing/fixtures
node scripts/lab-hardware.mjs package --design robotics/catalog/electrical/serve-hw-b-v1.json --out /tmp/cand
A="--candidate /tmp/cand --cad $F/serve-cad-ref-v1.json --mbom $F/serve-mbom-hw-b-ref-v1.json --policy $F/quote-policy-ref-v1.json --options $F/serve-options-ref-v1.json --date 2026-12-03"
node scripts/lab-manufacturing.mjs check  $A [--files DIR]                # 0 sản xuất được, 1 còn blocker, 2 từ chối / sai cách gọi
node scripts/lab-manufacturing.mjs build  $A --out DIR [--files DIR] [--update]   # DIR không rỗng cần --update (xóa rồi ghi lại)
node scripts/lab-manufacturing.mjs quote  $A [--option tray-2]...         # in quote.md ra stdout
node scripts/lab-manufacturing.mjs verify --package DIR                   # đọc lại, kiểm checksum, sinh lại từ inputs/ và so từng byte
```

`--files DIR`: với mỗi nút có `file`, đọc `DIR/<file.path>` (đường dẫn phải nằm trong `DIR`) và lấy sha256. Không có `--files` thì mọi file chế tạo là `FABRICATION_FILE_UNCHECKED`.

Giá chỉ lấy từ BOM đã đóng băng trong gói ứng viên hoặc từ file tùy chọn; không có giá mặc định, không quy đổi tiền tệ. Chỉ VND. Một dòng thiếu giá thì mọi tổng là `null` và báo giá `incomplete`.

## Gói tham chiếu

`robotics/manufacturing/fixtures/serve-hw-b-ref-package/` là gói của HW-B trên đầu vào tham chiếu, ngày 2026-12-03. `tests/unit/manufacturing-cli.test.ts` dựng lại nó từ `lab-hardware.mjs package` và so từng byte. Phải dựng lại (lệnh `build` ở trên với `--out` là thư mục đó và `--update`) khi:

- BOM điện hay thiết kế HW-B của R5 đổi (catalog, profile, policy);
- schema trong `packages/contracts/schemas` đổi (schema hash nằm trong bundle R5);
- một fixture R7.1 đổi (cây CAD: `pnpm exec tsx scripts/author-serve-cad-ref.mts`; MBOM, chính sách, tùy chọn).

## Blocker hôm nay (25)

| Mã | Số | Nghĩa |
|---|---|---|
| `CAD_TREE_REFERENCE` | 1 | cây CAD sinh từ assembly của Lab, Serve chưa có CAD |
| `NO_DOCUMENTED_OPTION` | 14 | không profile nào của HW-B đạt `documented` (thiếu mã đặt hàng, datasheet, manual, nguồn `assumed`) |
| `FABRICATION_FILE_MISSING` | 3 | chassis, support, tray chưa có file chế tạo |
| `KNOWN_GAP` | 1 | LiDAR chưa có trong thiết kế điện HW-B |
| `CANDIDATE_READINESS_OPEN` | 6 | G-BENCH1, G-SAFE1 và bốn nhóm `unverified:*` của gói R5 |

Báo giá tham chiếu `incomplete`: mọi giá trong BOM R5 đều `null`.

## Gate

| Gate | Nội dung | Trạng thái |
|---|---|---|
| G-MFG1 | gói chế tạo xác định, kiểm lệch từ chối, blocker tính đúng, verify sinh lại (test đơn vị, Mac + CI Linux) | tested tại `c38fbd6d`, CI run 47130166563 (lần 2; lần 1 trượt test thời gian `lab-v2-bv01-sil` và runner macOS bị hủy), 2026-12-03 |
| G-MFG2 | báo giá theo cấu hình: chênh lệch BOM, giá có ngày, không giá mặc định (test đơn vị, Mac + CI Linux) | tested tại `c38fbd6d`, CI run 47130166563, 2026-12-03 |
| G-MFG-CAD | cây CAD xuất từ CAD thật của Serve | blocked_external: chưa có CAD thật của Serve, gói dùng cây tham chiếu sinh từ assembly |
| G-MFG-DOC | ít nhất một phương án R5 đạt `documented` | blocked_external: chưa phương án nào có tài liệu nhà sản xuất (14 NO_DOCUMENTED_OPTION) |

Không gate nào được ghi `accepted`; chấp nhận chỉ do người duyệt ký.

## Nối một bộ xuất CAD thật

Bộ xuất ghi một `CadTreeV1` (`robotics/manufacturing/schemas/cad-tree-v1.schema.json`) với `origin.kind:'cad_export'`, `origin.tool` là tên công cụ, `origin.assemblyDigest` là assembly mà cây tương ứng. Mỗi nút mang `componentDigest` của component trong assembly (hoặc `null` cho chi tiết chỉ có trong CAD), `qty`, `instanceIds`, và với nút `make` một `file:{path,sha256,format}` tương đối so với thư mục `--files`. Khi đó `CAD_TREE_REFERENCE` biến mất, và `FABRICATION_FILE_*` biến mất cho file nào đọc được với sha khớp. Một nút có `componentDigest` khác assembly thì gói bị từ chối.
