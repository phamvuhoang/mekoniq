# Spec R7.1 — Hồ sơ chế tạo (Manufacturing Package)

**Mã:** MKQ-ENG-R7-01 · **Trạng thái:** đề xuất ngày 03/12/2026, chờ người dùng duyệt. Đây là phần duy nhất của R7 được implement ([README §0](README.md#0-hướng-đã-chốt-với-người-dùng)).

Đọc cùng [roadmap R5~ §3.4](../2026-11-25-R5~/02-roadmap.md#34-r7--hồ-sơ-chế-tạo-và-vòng-đời), [nghiên cứu R5~ §4.4](../2026-11-25-R5~/01-research.md#44-chế-tạo-vòng-đời-và-cho-thuê) và [báo cáo thô về chế tạo](../2026-11-25-R5~/research/manufacturing-raas-hmi.md) (§2 dựng hay dùng sẵn, §5 entity theo AAS, §6 khung QC cuối dây chuyền).

## 1. Ý định

Gói ứng viên phần cứng của R5 trả lời câu "**mua gì và đấu thế nào**" cho một cấu hình Serve. R7.1 trả lời câu tiếp theo: "**từ cấu hình này, chế tạo một chiếc thì cần những gì, lắp theo thứ tự nào, kiểm gì trước khi xuất xưởng, và giá bao nhiêu**". Đầu ra là một **gói chế tạo**: một thư mục có hash, mà hai người ở hai thành phố (người dùng và Hoàng Anh) dùng để bàn về việc chế tạo chiếc đầu tiên.

Bài học lấy từ Vetaion và Asimov: giá trị nằm ở đường ống dữ liệu đi từ file thiết kế tới hướng dẫn chế tạo và biên bản thử. Manifest được **sinh ra**, không ai sửa tay, và CI phát hiện khi nó lệch.

### 1.1 Hai điều kiện mở chưa có, và cách spec này xử lý

Roadmap chỉ mở R7.1 khi có (a) cây CAD của Serve và (b) ít nhất một phương án R5 ở mức `documented`. Ngày 03/12 chưa có điều kiện nào:

- Repo không có file CAD nào. Cái gần nhất là assembly của project `serve-serve-3d`: 11 instance trỏ vào linh kiện fixture (`serve-chassis`, `serve-wheel`, `serve-support`…, nhà sản xuất `fixture`) trong `serve-3d-components.json`, không phải các linh kiện `*-ref` của `robotics/catalog`. Compile của R5 đọc `serve-tray-v1`, có project và components trùng byte với `serve-3d-v1`.
- Trong ba phương án R5, HW-A compile ra `blocked`. HW-B và HW-C compile được, nhưng mọi thiết bị ở mức `candidate` và mọi số là `assumed` hoặc `candidate`.

Người dùng chọn làm trên **đầu vào tham chiếu** (03/12). Hệ quả:

1. Công cụ chạy đầy đủ trên một cây CAD tham chiếu **sinh từ assembly của Lab**, theo phương án A ([§3](#3-các-hướng-đã-cân)).
2. Gói luôn tính ra `manufacturable:false`, kèm danh sách lý do **tính bằng máy**. Không có trường nào để gõ tay vào. Hai lý do luôn có mặt hôm nay là `CAD_TREE_REFERENCE` và `NO_DOCUMENTED_OPTION`.
3. Khi có CAD thật, chỉ viết thêm một bộ xuất từ công cụ CAD sang `CadTreeV1` ([§4.1](#41-cadtreev1--cây-cad-trung-lập)). Generator, quy tắc và định dạng gói giữ nguyên.

## 2. Mục tiêu, không làm, phản mục tiêu

**Mục tiêu**

| # | Người dùng nhận được |
|---|---|
| R7-01 | `CadTreeV1`, một định dạng cây CAD trung lập với công cụ, kèm fixture tham chiếu `serve-cad-ref-v1` sinh từ assembly bằng script |
| R7-02 | EBOM (theo thiết kế) và MBOM (theo kế hoạch chế tạo) dùng chung một cấu trúc nút; MBOM phải tiêu thụ **mỗi dòng EBOM đúng một lần** |
| R7-03 | Kiểm lệch: cây CAD so với assembly mà Lab mô phỏng; gói so với đầu vào sinh ra nó; CI so bản đã commit với bản sinh lại |
| R7-04 | Hướng dẫn lắp sinh từ MBOM và netlist, mỗi dây là một bước có id |
| R7-05 | Mẫu checklist QC cuối dây chuyền, sinh từ thiết kế. Mỗi mục có giới hạn, đơn vị, dụng cụ đo và nguồn của giới hạn; mục nào chưa có giới hạn thì ghi rõ |
| R7-06 | Báo giá theo cấu hình: danh sách tùy chọn → chênh lệch BOM → cộng giá từ báo giá có ngày → công → quy tắc biên → hạn hiệu lực |
| R7-07 | CLI `scripts/lab-manufacturing.mjs check|build|quote|verify` và gói tham chiếu đã commit cho HW-B |

**Không làm trong R7.1:** đọc STEP, IFC hay file gốc của bất kỳ công cụ CAD nào. Không có route runtime, không giao diện Lab, không mẫu trên web, không deploy. Không có sổ serial, biên bản thử theo từng chiếc hay hợp đồng thuê (thuộc R7.2/R7.3, [spec 02](02-r72-r73-lifecycle-spec.md)). Không InvenTree. Không đặt hàng, không tạo đơn mua. Không xuất AAS (tên trường đã theo AAS để việc xuất về sau là cơ học). Không bố trí 3D khoang điện. Không định mức thời gian từ dữ liệu thật.

**Phản mục tiêu.** Có những kết quả chạy đúng kỹ thuật mà vẫn là thất bại:
- Gói trông như **sẵn sàng chế tạo** trong khi đầu vào là tham chiếu.
- Báo giá ra một **tổng tiền** trong khi còn dòng chưa có giá. Không có giá mặc định và không quy đổi tiền tệ, đúng luật của `tco.ts` R5.
- Một mục QC có giới hạn **bịa**.
- Một mục an toàn được đánh dấu "đạt" bằng máy.
- Manifest sửa tay mà không ai phát hiện.

## 3. Các hướng đã cân

| Hướng | Đánh đổi | Kết quả |
|---|---|---|
| **A. Cây CAD tham chiếu sinh từ assembly của Lab** | Cây thô, vì assembly là model mô phỏng chứ không phải bản vẽ chế tạo. Bù lại, nó không lệch khỏi thứ Lab mô phỏng, và đường tới CAD thật chỉ là một bộ xuất sang cùng định dạng | **Người dùng chọn 03/12** |
| B. BOM CSV gõ tay | Rẻ nhất, nhưng tách khỏi assembly; kiểm lệch chỉ so CSV với manifest; khi có CAD vẫn phải làm lại phần nhập | Không chọn |
| C. Đọc STEP hoặc file CAD thật ngay | Chưa có file nào để đọc; cần thêm bộ công cụ CAD (OCC) vào môi trường | Loại |

Hai lựa chọn kèm theo do tôi đề xuất (người dùng chưa phản đối, vẫn sửa được):
- **Chỉ CLI và gói file.** Không route, không UI. Schema đặt ở `robotics/manufacturing/schemas/`, ngoài `packages/contracts/schemas`, để schema hash không đổi. Đây là cùng tiền lệ với `robotics/bench/schemas`.
- **Đầu vào điện là gói ứng viên R5 đã có**, không compile lại thiết kế. Đó là artifact mà hai người đã trao đổi, và `verifyHardwareCandidate` đã đọc lại được nó.

## 4. Dữ liệu

Mọi tài liệu mới có `schemaVersion: 1`, `documentType`, `id`, `revision` và `digest` (`hashJson` của phần còn lại, cùng quy ước với `tco-assumptions-v1`). Kiểu TS viết tay trong `packages/lab-runtime/src/engineering/manufacturing/contracts.ts`, kiểm bằng Ajv nạp schema từ `robotics/manufacturing/schemas/`, theo mẫu `packages/bench/src/contracts.ts`.

### 4.1 `CadTreeV1` — cây CAD trung lập

```jsonc
{ "schemaVersion":1, "documentType":"cad-tree", "id":"serve-cad-ref-v1", "revision":1,
  "origin": { "kind":"reference_from_assembly" | "cad_export",
              "tool": "author-serve-cad-ref" | "<tên công cụ CAD + phiên bản>",
              "project": {"id":"serve-serve-3d","revision":1}, "assemblyDigest":"<sha256>" },
  "nodes": [ { "nodeId":"chassis", "parentNodeId":null,
               "partNumber":"MKQ-SRV-CHS", "revision":"A", "qty":1,
               "kind":"make" | "buy" | "assembly",
               "componentDigest":"<sha256 linh kiện catalog>" | null,
               "instanceIds":["chassis"],
               "file": {"path":"cad/chassis.step","sha256":"…","format":"step"} | null,
               "material":null, "process":null, "supplier":null } ],
  "digest":"…" }
```

- `instanceIds` nối nút với instance của assembly. Đó là cơ sở của phép kiểm lệch CAD ↔ assembly.
- Mọi trường chưa biết là `null` và **không bao giờ được đoán**. Fixture tham chiếu có `file`, `material`, `process` và `supplier` đều `null`.
- `partNumber` của fixture theo mẫu `MKQ-SRV-<viết tắt>` và **do script sinh ra**. Đây là mã của MEKONIQ, không phải mã hãng.
- Gộp instance giống nhau: một nút cho mỗi `componentDigest` dưới cùng một nút cha, `qty` bằng số instance. Ví dụ 3 khay thành 1 nút với `qty:3`.
- `componentDigest` là digest của linh kiện trong file components của project (fixture), vì đó là thứ assembly thật sự trỏ tới.

`scripts/author-serve-cad-ref.mts` (chạy bằng `pnpm exec tsx`, cùng kiểu với `author-device-catalog.mts`) đọc project và catalog rồi ghi `robotics/manufacturing/fixtures/serve-cad-ref-v1.json`. Chạy lại phải ra đúng các byte đó, và có test kiểm điều này.

### 4.2 `MbomPlanV1` — kế hoạch chế tạo

File soạn tay, vì cách chia cụm lắp là quyết định của người chế tạo:

```jsonc
{ "documentType":"mbom-plan", "id":"serve-mbom-hw-b-ref-v1", "revision":1, "cadTree":{"id":"serve-cad-ref-v1","revision":1},
  "subassemblies":[ { "id":"SA-10-frame", "label":{"vi":"Khung","en":"Frame"},
     "consumes":[ {"ebomLineId":"cad/chassis"}, {"ebomLineId":"cad/caster-ref"} ],
     "steps":[ {"id":"SA-10/01","text":{"vi":"…","en":"…"},"labourMinutes":{"value":20,"source":"assumed"}} ] } ],
  "finalAssembly":{ "id":"FA", "consumes":[…], "steps":[…] } }
```

- `ebomLineId` theo không gian id của EBOM ([§5.1](#51-ebom)): `cad/<nodeId>` cho cơ khí; `eld/…`, `mate/…`, `wire/…` giữ nguyên id của BOM điện R5.
- Dòng dây (`wire/…`) và giắc (`mate/…`) được tiêu thụ theo **cụm khai** (ví dụ `SA-30-harness` khai `{"ebomLinePrefix":"wire/"}`), không liệt kê từng dòng. Mỗi dòng vẫn phải rơi vào đúng một cụm.
- **Nút CAD được thiết bị điện thực hiện.** HW-B dùng bánh hub (`hub-left`, `hub-right`, `zllg65asm250-v1`), nên nút `cad/wheel` và dòng `eld/part/…` của bánh hub là cùng hai chiếc bánh. Thiết kế điện R5 để `assemblyInstanceId:null`, và sửa nó sẽ đổi digest thiết kế cùng các record R5. Vì vậy MBOM khai `realisedBy:[{cadNodeId, ebomLineId}]`: nút CAD rời EBOM, dòng điện thay chỗ, và máy kiểm số lượng hai bên bằng nhau (`REALISATION_QTY_MISMATCH`, chặn). MBOM vì thế theo từng thiết kế điện; fixture là `serve-mbom-hw-b-ref-v1`.
- **Khoảng trống đã biết.** LiDAR có trong assembly nhưng không phải thiết bị của HW-B, nên không có dây, bước nối điện hay mục QC nguồn. MBOM khai `knownGaps:[{ebomLineId, text}]`. Mỗi khoảng trống được in vào `drift.md` và vào `blockers[]` với mã `KNOWN_GAP`, loại chặn chế tạo. Máy không tự phát hiện thiết bị điện còn thiếu.
- Fixture `serve-mbom-hw-b-ref-v1` chia năm cụm: `SA-10-frame` (khung, gối đỡ, bánh tự lựa), `SA-20-drive` (bánh chủ động hoặc motor, driver), `SA-30-electrical` (thiết bị điện, cầu chì, contactor, dây, giắc), `SA-40-tray` (tháp khay) và `FA` (LiDAR, ghép cụm, nối harness). Thời gian công đều là `assumed`.

### 4.3 `QuotePolicyV1` và `ConfigOptionsV1`

- **`QuotePolicyV1`** có các trường `currency`, `labourPerHour`, `overheadFraction`, `marginFraction`, `roundTo` (ví dụ 10 000 cho VND), `maxQuoteAgeDays` và `validityDays`. Mỗi số mang một `SourceRef` (`assumed` kèm locator), như `tco-assumptions-v1`. Fixture dùng VND.
- **`ConfigOptionsV1`** là danh sách tùy chọn. Mỗi tùy chọn có `id`, `label`, `remove:[{ebomLineId, qty}]` và `add:[{componentId, componentDigest, qty, mbomSubassembly, price:{amount,currency,quotedOn,documentId}|null}]`. Bớt theo số lượng, nên `tray-2` là `{cad/tray, qty:1}`. Giá của dòng thêm nằm ngay trong file tùy chọn, kèm tài liệu nguồn, hoặc là `null`; công cụ không đọc giá từ catalog sống. Fixture có hai tùy chọn: `tray-2` (bỏ một khay) và `lidar-none` (bỏ LiDAR; dùng để kiểm chênh lệch, không phải cấu hình bán). Cấu hình nền là gói ứng viên được chọn.

## 5. Gói chế tạo

`build --candidate DIR --cad FILE --mbom FILE --policy FILE [--options FILE] --out DIR` ghi một thư mục:

| File | Nội dung |
|---|---|
| `manifest.json` | `ManufacturingPackageV1`. Ba hằng `status:"draft"`, `hardwareValidated:false`, `controlAuthority:false` như gói R5. `manufacturable` cùng `blockers[]` tính bằng máy. Digest của từng đầu vào (gói ứng viên, cây CAD, MBOM, chính sách). Danh sách file kèm sha256 và số byte |
| `checksums.json` | Như gói R5 |
| `inputs/` | Bản sao nguyên byte của cây CAD, MBOM, chính sách và tùy chọn, và **toàn bộ gói ứng viên R5** dưới `inputs/candidate/`. Manifest ghi thêm `date` và digest của các file `--files` nếu có. Nhờ vậy `verify` sinh lại được gói mà không cần repo |
| `ebom.csv`, `mbom.csv` | Hai góc nhìn trên cùng id nút |
| `assembly-guide.md` | [§5.3](#53-hướng-dẫn-lắp) |
| `qc-checklist.csv`, `qc-checklist.md`, `qc-template.json` | [§5.4](#54-checklist-qc-cuối-dây-chuyền); file JSON là mẫu mà `QcTestResult` của R7.2 sẽ trỏ tới |
| `quote.json`, `quote.md` | Báo giá cấu hình nền ([§5.5](#55-báo-giá-theo-cấu-hình)) |
| `drift.md` | Kết quả mọi phép kiểm lệch, kể cả phép đạt |

Gói ứng viên R5 bị `verifyHardwareCandidate` báo lỗi thì `build` từ chối (exit 2). Gói `blocked` không bao giờ tới R7.1, vì R5 đã từ chối đóng gói nó.

### 5.1 EBOM

EBOM là hợp của hai nguồn: **nút cơ khí** lấy từ cây CAD, có id `cad/<nodeId>`, và **dòng điện** lấy từ `electrical-bundle.json` của gói ứng viên (các dòng `eld/`, `mate/`, `wire/`). Các dòng cơ khí của BOM R5 (sinh từ assembly) không vào EBOM. Chúng chỉ dùng để kiểm lệch.

### 5.2 Kiểm lệch và `manufacturable`

| Mã | Mức | Khi nào |
|---|---|---|
| `CAD_ASSEMBLY_MISMATCH` | chặn | Assembly digest của cây khác `bundle.assemblyDigest` của gói ứng viên, hoặc tập instance mà cây phủ khác tập instance của các dòng cơ khí trong BOM R5, hoặc số lượng theo `componentDigest` khác nhau |
| `MBOM_LINE_UNCONSUMED` / `MBOM_LINE_DUPLICATED` / `MBOM_LINE_UNKNOWN` | chặn | Có dòng EBOM không cụm nào tiêu thụ, bị tiêu thụ hai lần, hoặc MBOM trỏ vào id không tồn tại |
| `CAD_TREE_REFERENCE` | chặn chế tạo | `origin.kind` là `reference_from_assembly` |
| `NO_DOCUMENTED_OPTION` | chặn chế tạo | Có thiết bị trong gói ứng viên mà `deviceEvidenceLevel` khác `documented` (hàm của R5, tính lại trên `profiles/*.json` trong gói) |
| `FABRICATION_FILE_MISSING` | chặn chế tạo | Nút `make` có `file:null`; mỗi nút một dòng |
| `FABRICATION_FILE_UNCHECKED` | chặn chế tạo | Nút `make` có `file` nhưng build không được đưa `--files` chứa file đó, nên sha256 chưa được kiểm (thêm khi viết plan) |
| `FABRICATION_FILE_MISMATCH` | chặn | `--files DIR` được đưa vào mà sha256 của file khác giá trị trong cây |
| `PRICE_MISSING`, `QUOTE_STALE` | không chặn chế tạo, chặn báo giá chắc | [§5.5](#55-báo-giá-theo-cấu-hình) |
| `CANDIDATE_READINESS_OPEN` | chặn chế tạo | Mỗi mục `readiness` của gói R5 chưa `done` (G-BENCH1, G-SAFE1, `unverified:*`) được chép sang |

Một phép kiểm "chặn" làm `build` từ chối ghi gói (exit 1) và in danh sách lỗi. Các mã "chặn chế tạo" vẫn cho ra gói, nhưng ghi vào `blockers[]` và làm `manufacturable:false`. Hôm nay gói tham chiếu HW-B có ít nhất `CAD_TREE_REFERENCE`, `NO_DOCUMENTED_OPTION`, `FABRICATION_FILE_MISSING` và `CANDIDATE_READINESS_OPEN`.

### 5.3 Hướng dẫn lắp

Hướng dẫn sinh theo thứ tự cụm của MBOM. Mỗi cụm có:
- danh sách vật tư, lấy từ các dòng EBOM mà cụm tiêu thụ;
- các bước soạn tay trong MBOM;
- với cụm tiêu thụ dây: **mỗi dây một bước** lấy từ netlist (`W-xxx`: từ thiết bị/chân → tới thiết bị/chân, tiết diện, màu, chiều dài hoặc "chưa xác định"), xếp theo thứ tự ổn định;
- tín hiệu thuộc chuỗi an toàn (`kind:'safety'` hoặc `reviewRequired`) được đánh dấu "người có chuyên môn kiểm trước khi cấp điện".

Mô-men siết, keo khóa ren và dụng cụ chưa có nguồn thì ghi "chưa có dữ liệu", không bỏ trống im lặng. Câu giới hạn hai thứ tiếng của R5 (`LIMIT`) đứng đầu và cuối file.

### 5.4 Checklist QC cuối dây chuyền

Theo khung 11 nhóm của [báo cáo thô §6](../2026-11-25-R5~/research/manufacturing-raas-hmi.md#6-end-of-line-qc-skeleton-proposal). Mục được **sinh từ thiết kế**, không phải danh sách tĩnh:
- Nhóm 1, định danh: mỗi thiết bị điện có `serialRequired`; firmware được ghi lại.
- Nhóm 2, harness chưa cấp điện: mỗi dây một mục thông mạch, kiểu `pass_fail`; mỗi cầu chì một mục định mức, kiểu `pass_fail` so với định mức ghi trong thiết kế.
- Nhóm 3, cấp điện lần đầu: mỗi thanh nguồn một mục điện áp. **Giới hạn là `missing`.** Dải định mức (`voltageRangeV`) của cổng nguồn và của các tải được in kèm để tham khảo. Đó là dải chịu được của thiết bị, không phải tiêu chí nghiệm thu, và biến nó thành giới hạn là đúng loại "giới hạn bịa" mà phản mục tiêu cấm.
- Nhóm 4, chuỗi an toàn: luôn ghi `blocked_external` kèm "G-SAFE1"; máy không bao giờ cho "đạt".
- Nhóm 5–11: các mục theo trục và theo cảm biến. Giới hạn chưa có nguồn thì `limits:null` và `limitSource:"missing"`.

Mỗi mục có các trường:
- `templateKey` và `templateRevision`
- `group`, `text` (vi, en)
- `measure` (`pass_fail` hoặc `value`), `unit`, `lowLimit`, `highLimit`, `limitSource` (`SourceRef` hoặc `"missing"`)
- `instrument` (loại dụng cụ hoặc `null`), `requiresAttachment`
- `safety: boolean`

`qc-template.json` chứa đúng danh sách này, có digest.

### 5.5 Báo giá theo cấu hình

```
cấu hình = gói ứng viên nền + [tùy chọn]
→ EBOM của cấu hình (áp remove/add)       → chênh lệch so với nền (dòng thêm, dòng bớt, số lượng đổi)
→ giá vật tư = Σ giá × qty      (dòng điện: giá đóng băng trong BOM của gói ứng viên; dòng cơ khí: chưa có nguồn giá nên null; dòng tùy chọn: giá trong file tùy chọn)
→ công = Σ labourMinutes của MBOM × labourPerHour
→ giá vốn = vật tư + công + overheadFraction × (vật tư + công)
→ giá chào = làm tròn lên (giá vốn × (1 + marginFraction), roundTo)
→ hiệu lực tới = min(ngày báo giá cũ nhất + maxQuoteAgeDays, ngày lập + validityDays)
```

- `status` có ba giá trị. `firm` khi mọi dòng có báo giá cùng tiền tệ với chính sách và chưa quá hạn. `incomplete` khi còn dòng thiếu giá: khi đó **mọi tổng là `null`** và các dòng thiếu được liệt kê. `stale` khi đủ giá nhưng có báo giá quá `maxQuoteAgeDays`.
- Báo giá khác tiền tệ thì dòng đó coi như thiếu giá và ghi `CURRENCY_MISMATCH`.
- VND tính bằng số nguyên. Một số tiền không nguyên trong VND bị từ chối.
- Ngày lập lấy từ `--date YYYY-MM-DD` (bắt buộc), để kết quả tất định.
- Không đọc báo giá catalog sống: gói phải tự chứa, và test byte-for-byte không được đỏ chỉ vì ai đó thêm một báo giá. Muốn giá mới thì đóng gói lại ứng viên R5. BOM của R5 không giữ `documentId` của báo giá, nên `quote.md` trích nguồn theo `componentDigest` và `quotedOn`.
- Catalog hôm nay có 0 báo giá, nên báo giá tham chiếu là `incomplete` với toàn bộ dòng thiếu giá. Đó là kết quả đúng.

`quote --candidate DIR … --option tray-2 --date …` in chênh lệch và báo giá của cấu hình đó, và không ghi gói.

## 6. CLI

```
node scripts/lab-manufacturing.mjs check  --candidate DIR --cad FILE --mbom FILE --policy FILE        exit 0 không lỗi chặn, 1 có lỗi chặn, 2 từ chối hoặc sai cách gọi
node scripts/lab-manufacturing.mjs build  … --out DIR --date YYYY-MM-DD [--options FILE] [--files DIR]
node scripts/lab-manufacturing.mjs quote  … --date YYYY-MM-DD [--options FILE --option ID …]
node scripts/lab-manufacturing.mjs verify --package DIR                                                exit 0 khi checksum khớp VÀ sinh lại từ inputs/ ra đúng từng byte
```

Phép kiểm lệch của CI là test `tests/unit/manufacturing-package.test.ts`:
1. Dựng gói ứng viên HW-B vào thư mục tạm bằng đường của `lab-hardware package`.
2. `build` gói chế tạo với các fixture, ngày cố định `2026-12-03`.
3. So từng byte với `robotics/manufacturing/fixtures/serve-hw-b-ref-package/`.

Sửa tay một file đã commit, sửa cây CAD hay MBOM mà không sinh lại, hoặc đổi BOM điện của R5, đều làm test đỏ. Chạy lại `build --out <fixture>` có cờ `--update` riêng trong script là cách duy nhất để cập nhật.

## 7. Vị trí code

| Path | Nội dung |
|---|---|
| `packages/lab-runtime/src/engineering/manufacturing/{contracts,cad-tree,ebom,mbom,drift,guide,qc,quote,package}.ts` | Hàm thuần. Một test đồ thị import kiểm rằng `cli.ts` và `gateway.ts` không với tới `manufacturing/`. Bundle runtime vẫn đổi byte ở mỗi commit vì `__LAB_SOURCE_COMMIT__` được biên dịch vào, xem [§9](#9-ràng-buộc-thực-thi) |
| `robotics/manufacturing/schemas/*.schema.json` | `cad-tree-v1`, `mbom-plan-v1`, `quote-policy-v1`, `config-options-v1`, `manufacturing-package-v1`, `qc-template-v1` |
| `robotics/manufacturing/fixtures/` | `serve-cad-ref-v1.json`, `serve-mbom-hw-b-ref-v1.json`, `quote-policy-ref-v1.json`, `serve-options-ref-v1.json`, `serve-hw-b-ref-package/` |
| `scripts/lab-manufacturing.mjs`, `scripts/author-serve-cad-ref.mts` | CLI, chạy TS qua `tsImport` như `lab-hardware.mjs` |
| `tests/unit/manufacturing-*.test.ts` | Mỗi phép kiểm lệch có ít nhất một ca đỏ; báo giá có ca `firm`, `incomplete`, `stale`, tiền tệ lệch, làm tròn; MBOM có ca thiếu, trùng, lạ; tất định (hai lần build ra trùng byte); `verify` bắt được file bị sửa |
| `docs/implementation/manufacturing/README.md` | Hướng dẫn dùng. Bộ spec này được chép vào `source/docs/` khi R7.1 đóng, như R5 đã làm |

Phong cách code là kiểu TS dày, gọn của các file `electrical/*.ts` bên cạnh. Package import nhau bằng đường dẫn tương đối.

## 8. Case và gate

| Gate | Case | Điều kiện `tested` |
|---|---|---|
| **G-MFG1** — gói tất định và tự kiểm | MFG01 sinh cây tham chiếu tái lập trùng byte; MFG02 EBOM/MBOM phủ đúng một lần; MFG03 mọi mã kiểm lệch có ca đỏ; MFG04 gói tham chiếu khớp bản commit; MFG05 `verify` bắt file sửa tay và đầu vào bị đổi | Các test unit tương ứng đạt trên Mac và trên CI Linux |
| **G-MFG2** — hướng dẫn, QC, báo giá | MFG06 mỗi dây có đúng một bước lắp và một mục thông mạch; MFG07 không mục QC nào có giới hạn mà không có nguồn, và mục an toàn không bao giờ "đạt"; MFG08 báo giá tính đúng chênh lệch của `tray-2` và `lidar-none`, và có tổng `null` khi thiếu giá | Như trên |
| G-MFG-CAD | Cây CAD thật của Serve được xuất sang `CadTreeV1`, gói build không còn `CAD_TREE_REFERENCE` | `blocked_external`: chưa có CAD |
| G-MFG-DOC | Gói build từ một phương án mà mọi thiết bị `documented` | `blocked_external`: chờ tài liệu thiết bị (R5 E03/E05) |

R7.1 **không có recorder hay record qualification riêng**. Lý do: nó không chạy mô phỏng nào, không đổi runtime, và gói tham chiếu đã commit cùng test byte-for-byte đóng vai evidence. Trạng thái gate ghi trong `docs/implementation/manufacturing/README.md`, kèm commit đã chạy test. Không bản ghi nào ghi `accepted`.

## 9. Ràng buộc thực thi

- **Worktree riêng** ở `robot/worktrees/r7-manufacturing`, nhánh `r7/manufacturing` tách từ `main` (`dee62ef1` ngày 03/12). Worktree nằm ngoài `source/` vì `.gitignore` không bỏ qua nó, và một thư mục lạ trong cây sẽ làm recorder R6 từ chối.
- Trong lúc chuỗi R6 còn chạy trên máy: chỉ chạy test tập trung (`vitest run tests/unit/manufacturing-*`) với `nice`, không chạy suite đầy đủ, không build image. `pnpm install --frozen-lockfile` trong worktree được chạy một lần.
- Nhận `main` mới bằng `git merge main`, không rebase.
- **Push nhánh `r7/manufacturing` được phép** khi R7.1 xong, để CI Linux chạy (người dùng cho phép ngày 03/12, giống tiền lệ `r6/cld-native`). Gate ghi số run CI. Push nhánh có thể tạo bản preview trên Vercel; production không đổi.
- **Đưa về `main` không thuộc phạm vi này.** Mọi commit phía source đổi `sourceCommit` được biên dịch vào bundle runtime, nên theo luật repo việc về `main` kéo theo pin lại, deploy Cloud Run theo lệnh, rồi push. Việc đó chờ lệnh của người dùng sau khi R6 đã đóng.
- Commit theo luật repo: tiền tố `feat:`/`test:`/`docs:`, không thêm dòng attribution nào.

## 10. Để lại cho người làm

- Tên hàm nội bộ; bố cục chính xác của CSV và Markdown (theo kiểu `documents.ts` của R5); câu chữ các bước MBOM tham chiếu.
- Gộp nút trong cây tham chiếu khi nhiều instance cùng một linh kiện nhưng khác nút cha.
- Có thêm một gói tham chiếu cho HW-C hay không. Ít nhất phải có HW-B.
