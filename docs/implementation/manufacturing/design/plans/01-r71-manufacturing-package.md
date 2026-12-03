# R7.1 Hồ sơ chế tạo — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sinh một gói chế tạo có hash (EBOM, MBOM, hướng dẫn lắp, checklist QC, báo giá theo cấu hình, kiểm lệch) từ gói ứng viên phần cứng R5 cộng một cây CAD tham chiếu, bằng CLI `scripts/lab-manufacturing.mjs`.

**Architecture:** Hàm thuần TS trong `packages/lab-runtime/src/engineering/manufacturing/`, không được runtime import. Schema JSON ở `robotics/manufacturing/schemas/`, kiểm bằng Ajv theo mẫu `packages/bench/src/contracts.ts`. Đầu vào đi vào dưới dạng byte, nên `verify` sinh lại được gói từ `inputs/` mà không cần repo. Gói tham chiếu HW-B được commit và một test so từng byte.

**Tech Stack:** TypeScript (Node 24.22.2), Ajv, tsx (`tsImport`), vitest. Không thêm dependency.

**Spec:** [`../01-r71-manufacturing-spec.md`](../01-r71-manufacturing-spec.md) (đã duyệt 03/12/2026). Đọc cùng [`../README.md`](../README.md) §0 và §3.

## Global Constraints

- Làm trong worktree `/Users/hoangpham/source/prv/robot/worktrees/r7-manufacturing`, nhánh `r7/manufacturing`, tách từ `main` của `/Users/hoangpham/source/prv/robot/source`. Không bao giờ sửa, commit hay chạy lệnh ghi trong `/Users/hoangpham/source/prv/robot/source` (chuỗi R6 đang ghi evidence ở đó).
- Trước mọi `pnpm`/`node`: `export PATH="$HOME/.nvm/versions/node/v24.22.2/bin:$PATH"`. Chạy test bằng `nice -n 10 pnpm test:unit -- <file>`. Không chạy suite đầy đủ, `pnpm build`, hay Docker khi chuỗi R6 còn chạy (`pgrep -f run-r6-chain` có kết quả).
- Không thêm dependency. Không sửa `packages/contracts/schemas/**`, `apps/lab/**`, hay bất kỳ file nào được `packages/lab-runtime/src/cli.ts` với tới, trừ đúng một thay đổi: `export` hằng `LIMIT` trong `packages/lab-runtime/src/engineering/electrical/documents.ts` (Task 5).
- Tất định: không `Date.now()`, không `Math.random()`. Ngày tháng lấy từ tham số `date` dạng `YYYY-MM-DD`. Sắp xếp bằng `cmp=(a,b)=>a<b?-1:a>b?1:0`. JSON ghi bằng `JSON.stringify(v,null,2)+'\n'`. CSV theo `csvCell` của `documents.ts` (RFC 4180).
- Mọi tài liệu mới có `schemaVersion:1`, `documentType`, `id`, `revision`, `digest`, với `digest = hashJson(phần còn lại)` (`packages/lab-runtime/src/v2/hash.ts`).
- Văn bản cho người đọc là song ngữ `{vi, en}`. Mọi file Markdown sinh ra mở đầu và kết thúc bằng câu `LIMIT` của R5.
- Không có giá mặc định, không quy đổi tiền tệ, không giới hạn QC nếu không có nguồn. Mục an toàn không bao giờ "đạt" bằng máy.
- Gói luôn có ba hằng `status:"draft"`, `hardwareValidated:false`, `controlAuthority:false`. `manufacturable` là `blockers.length===0`, không bao giờ là tham số.
- Phong cách: TS dày, gọn như `packages/lab-runtime/src/engineering/electrical/*.ts`; import tương đối.
- Commit: tiền tố `feat:`/`test:`/`docs:`/`chore:`, câu mệnh lệnh, **không có `Co-Authored-By` hay dòng attribution nào**.

## Review Focus

1. **Cây CAD hỏng**: nút cha không tồn tại, vòng lặp, `nodeId` trùng, nhiều gốc, `qty<1` → `CAD_TREE_INVALID`, build từ chối. Test ở Task 2.
2. **Đường dẫn file chế tạo thoát ra ngoài** (`../x.step`, `/etc/x`) → `CAD_TREE_INVALID`. Đây là biên tin cậy, vì `--files DIR` đọc theo đường dẫn đó. Test ở Task 2.
3. **MBOM khai một dòng hai lần** (một lần bằng id, một lần bằng tiền tố) → `MBOM_LINE_DUPLICATED`. Test ở Task 4.
4. **Tùy chọn bớt nhiều hơn số đang có, trỏ dòng không tồn tại, hoặc trỏ cụm MBOM không tồn tại** → `OPTION_INVALID`, báo giá từ chối. Test ở Task 7.
5. **Gói bị thêm file lạ, mất `inputs/`, hoặc `manifest.json` bị sửa mà checksum vẫn khớp** → `verify` báo lỗi. Test ở Task 8.

---

### Task 0: Worktree và baseline

**Files:** không có.

- [ ] **Step 1: Tạo worktree ngoài `source/`**

```bash
git -C /Users/hoangpham/source/prv/robot/source worktree add -b r7/manufacturing /Users/hoangpham/source/prv/robot/worktrees/r7-manufacturing main
```

- [ ] **Step 2: Cài dependency một lần**

Run: `cd /Users/hoangpham/source/prv/robot/worktrees/r7-manufacturing && export PATH="$HOME/.nvm/versions/node/v24.22.2/bin:$PATH" && nice -n 10 pnpm install --frozen-lockfile`
Expected: exit 0.

- [ ] **Step 3: Baseline của test R5 sẽ dùng lại**

Run: `nice -n 10 pnpm test:unit -- tests/unit/electrical-package.test.ts`
Expected: PASS. Kiểm thêm `git -C /Users/hoangpham/source/prv/robot/source status --porcelain` vẫn rỗng: worktree không làm bẩn cây chính.

---

### Task 1: Contracts và schema

**Files:**
- Create: `robotics/manufacturing/schemas/{cad-tree-v1,mbom-plan-v1,quote-policy-v1,config-options-v1,qc-template-v1,manufacturing-quote-v1,manufacturing-package-v1}.schema.json`
- Create: `packages/lab-runtime/src/engineering/manufacturing/contracts.ts`
- Test: `tests/unit/manufacturing-contracts.test.ts`

**Interfaces:**
- Consumes: `hashJson` (`../../v2/hash`); `Problem`, `BomPrice` (`../contracts`); `ElectricalBundleV1`, `ElectricalDesignV1`, `DeviceProfileV1`, `HardwareCandidateV1` (`../electrical/contracts`).
- Produces (mọi task sau dùng):

```ts
export type Text={vi:string;en:string};
export type R7Source={kind:'assumed'|'quoted'|'measured';locator:string};
export type Sourced<T>={value:T;source:R7Source};
export interface CadNode{nodeId:string;parentNodeId:string|null;partNumber:string;revision:string;qty:number;kind:'make'|'buy'|'assembly';componentDigest:string|null;instanceIds:string[];
 file:{path:string;sha256:string;format:string}|null;material:string|null;process:string|null;supplier:string|null}
export interface CadTreeV1{schemaVersion:1;documentType:'cad-tree';id:string;revision:number;
 origin:{kind:'reference_from_assembly'|'cad_export';tool:string;project:{id:string;revision:number};assemblyDigest:string};nodes:CadNode[];digest:string}
export type Consume={ebomLineId:string}|{ebomLinePrefix:string};
export interface Step{id:string;text:Text;labourMinutes:Sourced<number>}
export interface Subassembly{id:string;label:Text;consumes:Consume[];steps:Step[]}
export interface MbomPlanV1{schemaVersion:1;documentType:'mbom-plan';id:string;revision:number;cadTree:{id:string;revision:number};design:{id:string;revision:number};
 subassemblies:Subassembly[];finalAssembly:Subassembly;realisedBy:{cadNodeId:string;ebomLineId:string}[];knownGaps:{ebomLineId:string;text:Text}[];digest:string}
export interface QuotePolicyV1{schemaVersion:1;documentType:'quote-policy';id:string;revision:number;currency:'VND';labourPerHour:Sourced<number>;overheadFraction:Sourced<number>;
 marginFraction:Sourced<number>;roundTo:number;maxQuoteAgeDays:number;validityDays:number;digest:string}
export interface OptionAdd{componentId:string;componentDigest:string;qty:number;mbomSubassembly:string;price:{amount:number;currency:string;quotedOn:string;documentId:string}|null}
export interface ConfigOptionsV1{schemaVersion:1;documentType:'config-options';id:string;revision:number;baseDesign:{id:string;revision:number};
 options:{id:string;label:Text;remove:{ebomLineId:string;qty:number}[];add:OptionAdd[]}[];digest:string}
export interface EbomLine{ebomLineId:string;origin:'cad'|'electrical'|'option';partNumber:string|null;componentId:string|null;componentDigest:string|null;
 kind:'make'|'buy'|'assembly'|'device'|'connector'|'wire';qty:number;price:BomPrice|null;instanceIds:string[];realises:string|null}
export interface QcItem{templateKey:string;templateRevision:1;group:number;text:Text;measure:'pass_fail'|'value';unit:string|null;lowLimit:number|null;highLimit:number|null;
 limitSource:R7Source|'missing';reference:string|null;instrument:string|null;requiresAttachment:boolean;safety:boolean;status:'open'|'blocked_external'}
export interface QcTemplateV1{schemaVersion:1;documentType:'qc-template';id:string;revision:1;candidateManifestSha256:string;items:QcItem[];digest:string}
export type QuoteLineProblem='PRICE_MISSING'|'CURRENCY_MISMATCH'|'QUOTE_STALE';
export interface QuoteV1{schemaVersion:1;documentType:'manufacturing-quote';date:string;currency:'VND';configuration:{candidateManifestSha256:string;options:string[]};
 delta:{added:{ebomLineId:string;qty:number}[];removed:{ebomLineId:string;qty:number}[]};
 lines:{ebomLineId:string;qty:number;unitPrice:BomPrice|null;problem:QuoteLineProblem|null}[];
 materials:number|null;labour:number;cost:number|null;price:number|null;validUntil:string|null;status:'firm'|'incomplete'|'stale';missingLineIds:string[];digest:string}
export const BLOCKER_CODES=['CAD_TREE_REFERENCE','NO_DOCUMENTED_OPTION','FABRICATION_FILE_MISSING','FABRICATION_FILE_UNCHECKED','KNOWN_GAP','CANDIDATE_READINESS_OPEN'] as const;
export interface ManufacturingPackageV1{schemaVersion:1;documentType:'manufacturing-package';status:'draft';hardwareValidated:false;controlAuthority:false;
 manufacturable:boolean;blockers:Problem[];date:string;
 inputs:{candidateManifestSha256:string;bundleDigest:string;designId:string;cadTree:{id:string;revision:number;digest:string};mbom:{id:string;revision:number;digest:string};
  policy:{id:string;revision:number;digest:string};options:{id:string;revision:number;digest:string}|null;fileDigests:Record<string,string>|null};
 files:{path:string;sha256:string;bytes:number}[]}
export const validateCadTree:(d:unknown)=>Problem[];   // và validateMbomPlan, validateQuotePolicy, validateConfigOptions, validateQcTemplate, validateQuote, validateManufacturingPackage
export const sealMfg:<T extends {digest:string}>(doc:Omit<T,'digest'>)=>T;
export const digestOk:(doc:{digest:string})=>boolean;
```

Mỗi `validateX` trả `SCHEMA_INVALID` (theo `schemaProblems` của bench) và thêm `DIGEST_MISMATCH` nếu `digestOk` sai. `ManufacturingPackageV1` không có `digest` (giống `HardwareCandidateV1`; checksum nằm ở `checksums.json`).

- [ ] **Step 1: Viết test hỏng**

`tests/unit/manufacturing-contracts.test.ts`:
- `seal then validate`: một `CadTreeV1` tối thiểu (một nút gốc `assembly`) qua `sealMfg` thì `validateCadTree` trả `[]`.
- `digest drift`: đổi `nodes[0].qty` sau khi seal → có `DIGEST_MISMATCH`.
- `extra property`: thêm `nodes[0].colour` → `SCHEMA_INVALID` với path kết thúc bằng `/colour`.
- `package constants`: một `ManufacturingPackageV1` có `hardwareValidated:true` → `SCHEMA_INVALID`.
- `quote policy currency`: `currency:'USD'` → `SCHEMA_INVALID`.

- [ ] **Step 2: Chạy và thấy hỏng**

Run: `nice -n 10 pnpm test:unit -- tests/unit/manufacturing-contracts.test.ts`
Expected: FAIL (module chưa có).

- [ ] **Step 3: Viết schema và `contracts.ts`**

Schema draft-07, `additionalProperties:false` ở mọi object, `$id` = `mekoniq.<tên>.v1`. Hằng bằng `const`. Ngày theo `pattern ^\d{4}-\d{2}-\d{2}$`, sha256 theo `^[0-9a-f]{64}$`. Ajv `{allErrors:true,strict:true}`; nạp `engineering-component.schema.json` từ `packages/contracts/schemas` nếu tham chiếu `Digest`.

- [ ] **Step 4: Chạy và thấy đạt**

Run: như Step 2. Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add robotics/manufacturing/schemas packages/lab-runtime/src/engineering/manufacturing/contracts.ts tests/unit/manufacturing-contracts.test.ts
git commit -m "feat: R7.1 manufacturing contracts and schemas"
```

---

### Task 2: Cây CAD tham chiếu (MFG01)

**Files:**
- Create: `packages/lab-runtime/src/engineering/manufacturing/cad-tree.ts`
- Create: `scripts/author-serve-cad-ref.mts`
- Create: `robotics/manufacturing/fixtures/serve-cad-ref-v1.json` (sinh bằng script)
- Test: `tests/unit/manufacturing-cad-tree.test.ts`

**Interfaces:**
- Consumes: `resolveAssembly` (`../assembly`); `ResolvedAssembly`, `ComponentRevision` (`../contracts`); Task 1.
- Produces:
  - `cadTreeFromAssembly(input:{project:{id:string;revision:number};resolved:ResolvedAssembly;components:Record<string,ComponentRevision>;kinds:Record<string,'make'|'buy'>}):CadTreeV1`
  - `checkCadTree(tree:CadTreeV1):Problem[]`

Quy tắc của `cadTreeFromAssembly`:
- Một nút gốc `{nodeId:'serve', parentNodeId:null, partNumber:'MKQ-SRV', revision:'A', qty:1, kind:'assembly', componentDigest:null, instanceIds:[]}`.
- Mỗi dòng của `resolved.bom.lines` (dòng cơ khí) thành một nút con của `serve`:
  - `nodeId` = `componentId` bỏ tiền tố `serve-`
  - `partNumber` = `'MKQ-SRV-'+nodeId.toUpperCase()`, `revision:'A'`
  - `qty` lấy từ dòng, `instanceIds` sắp xếp
  - `componentDigest` lấy từ dòng
  - `kind` = `kinds[nodeId] ?? 'make'`
  - `file`, `material`, `process`, `supplier` đều `null`
- `origin = {kind:'reference_from_assembly', tool:'author-serve-cad-ref', project, assemblyDigest:resolved.assemblyDigest}`, `id:'serve-cad-ref-v1'`, `revision:1`. Các nút sắp theo `nodeId`, gốc đứng đầu.

`checkCadTree` trả `CAD_TREE_INVALID` (path `/nodes/<i>`) khi:
- `nodeId` trùng
- số gốc khác 1
- cha không tồn tại
- có vòng lặp
- `qty` không nguyên dương
- `file.path` là đường tuyệt đối, chứa đoạn `..`, hay chứa `\`

Script đọc `robotics/simulation-mujoco/fixtures/serve-tray-v1/serve-3d-{project,components}.json` (đúng đầu vào mà `tests/support/electrical.ts` `shippedContext` dùng). Nó gọi `resolveAssembly(project, parts.components, {models:parts.models})` với `kinds={wheel:'buy', caster:'buy', lidar:'buy'}`, rồi ghi fixture bằng `JSON.stringify(sealMfg(...),null,2)+'\n'`. Cờ `--check` so byte với file đã có, exit 1 nếu khác.

- [ ] **Step 1: Viết test hỏng**
  - `reproduces the committed fixture`: dựng lại như script làm, so với `robotics/manufacturing/fixtures/serve-cad-ref-v1.json` theo byte.
  - `merges identical instances`: nút `tray` có `qty:3` và `instanceIds:['tray-1','tray-2','tray-3']`. Có 7 nút (gốc cộng 6). `origin.assemblyDigest` bằng `resolved.assemblyDigest`.
  - `nulls are never guessed`: mọi nút có `file===null && material===null && supplier===null`.
  - `invalid trees` (Review Focus 1, 2): mỗi trường hợp sau cho ra đúng một `CAD_TREE_INVALID`: cha lạ, vòng lặp A→B→A, `nodeId` trùng, hai gốc, `qty:0`, `file.path:'../x.step'`, `file.path:'/etc/x'`.

- [ ] **Step 2: Chạy và thấy hỏng**

Run: `nice -n 10 pnpm test:unit -- tests/unit/manufacturing-cad-tree.test.ts`. Expected: FAIL.

- [ ] **Step 3: Viết `cad-tree.ts` và script, rồi sinh fixture**

Run: `nice -n 10 pnpm exec tsx scripts/author-serve-cad-ref.mts`, sau đó `nice -n 10 pnpm exec tsx scripts/author-serve-cad-ref.mts --check`.
Expected: lần hai exit 0.

- [ ] **Step 4: Chạy test và thấy đạt.** Expected: PASS.

- [ ] **Step 5: Commit** `feat: R7.1 reference CAD tree generated from the Serve assembly`

---

### Task 3: EBOM và kiểm lệch CAD ↔ assembly

**Files:**
- Create: `packages/lab-runtime/src/engineering/manufacturing/ebom.ts`
- Test: `tests/unit/manufacturing-ebom.test.ts`

**Interfaces:**
- Consumes: Task 1, Task 2 (`checkCadTree`).
- Produces: `buildEbom(tree:CadTreeV1,bundle:ElectricalBundleV1,realisedBy:MbomPlanV1['realisedBy']):{lines:EbomLine[];problems:Problem[]}`

Quy tắc:
- **Dòng cơ khí của R5** là những dòng `bundle.bom.lines` không bắt đầu bằng `eld/`, `mate/` hay `wire/`. Chúng chỉ dùng để so.
- **`CAD_ASSEMBLY_MISMATCH`** khi `tree.origin.assemblyDigest!==bundle.inputs.assemblyDigest`, hoặc khi không có một song ánh giữa các nút không phải gốc mà có `componentDigest`, và các dòng cơ khí. Hai bên khớp nhau khi cùng `componentDigest`, cùng `qty` và cùng tập `instanceIds`. Mỗi nút hoặc dòng lệch là một problem.
- **Dòng EBOM:**
  - Mỗi nút CAD có `ebomLineId:'cad/'+nodeId`, `origin:'cad'`, `kind` theo nút, `price:null`.
  - Mỗi dòng `eld/`, `mate/`, `wire/` của bundle có `origin:'electrical'`, `ebomLineId` = `lineId`, giữ `qty`, `price` và `componentDigest`, `partNumber` = `sku`. `kind` là `device` cho `eld/`, `connector` cho `mate/`, `wire` cho `wire/`.
- **`realisedBy`:**
  - Nút CAD được nêu thì bị loại khỏi EBOM.
  - Dòng điện tương ứng nhận `realises:'cad/'+cadNodeId`.
  - `qty` hai bên khác nhau → `REALISATION_QTY_MISMATCH`.
  - Id lạ → `MBOM_LINE_UNKNOWN`.
- Thứ tự: dòng `cad/` theo `nodeId`, rồi dòng điện theo `ebomLineId`.
- `checkCadTree(tree)` chạy trước; nếu có problem thì trả ngay.

Dữ liệu test: dựng `bundle` HW-B bằng đúng hàm `build('serve-hw-b-v1')` như `tests/unit/electrical-package.test.ts`. Tách hàm đó sang `tests/support/manufacturing.ts` dưới tên `hwbCandidate():Promise<{bundle,files,manifest,context,policy,safety}>`, gọi `compileElectrical` rồi `buildHardwareCandidate`, và dùng chung cho các task sau. Cây CAD lấy từ fixture của Task 2.

- [ ] **Step 1: Viết test hỏng**
  - `hub wheels realise the CAD wheel`: với `realisedBy=[{cadNodeId:'wheel',ebomLineId:'eld/part/zltech-zllg65asm250:96166548'}]`, không có dòng `cad/wheel`, dòng bánh hub có `realises:'cad/wheel'` và `qty:2`, `problems:[]`.
  - `no realisation double counts`: với `realisedBy=[]` thì có cả `cad/wheel` lẫn dòng bánh hub (ca dùng để thấy lý do của `realisedBy`).
  - `drift`: cây có `tray.qty:2` → `CAD_ASSEMBLY_MISMATCH`; cây có `assemblyDigest` khác → `CAD_ASSEMBLY_MISMATCH`; `realisedBy` trỏ `cad/tray` vào dòng bánh hub → `REALISATION_QTY_MISMATCH`.

- [ ] **Step 2: Chạy và thấy hỏng.** `nice -n 10 pnpm test:unit -- tests/unit/manufacturing-ebom.test.ts`
- [ ] **Step 3: Viết `ebom.ts` và `tests/support/manufacturing.ts`**
- [ ] **Step 4: Chạy và thấy đạt**
- [ ] **Step 5: Commit** `feat: R7.1 EBOM from the CAD tree and the electrical bundle, with assembly drift check`

---

### Task 4: MBOM và độ phủ (MFG02)

**Files:**
- Create: `packages/lab-runtime/src/engineering/manufacturing/mbom.ts`
- Create: `robotics/manufacturing/fixtures/serve-mbom-hw-b-ref-v1.json`
- Test: `tests/unit/manufacturing-mbom.test.ts`

**Interfaces:**
- Consumes: Task 1, Task 3.
- Produces: `checkMbom(mbom:MbomPlanV1,tree:CadTreeV1,bundle:ElectricalBundleV1,ebom:EbomLine[]):{assignment:Map<string,string>;problems:Problem[]}` (`ebomLineId` → id cụm, kể cả `FA`)

Quy tắc:
- `MBOM_DESIGN_MISMATCH` khi `mbom.design` khác `bundle.inputs.design` (id và revision), hoặc `mbom.cadTree` khác `tree` (id và revision).
- Mỗi `Consume` mở ra một tập dòng: `{ebomLineId}` là đúng dòng đó; `{ebomLinePrefix}` là mọi dòng có tiền tố đó.
- Id hoặc tiền tố không khớp dòng nào → `MBOM_LINE_UNKNOWN`. Dòng nằm trong hai tập → `MBOM_LINE_DUPLICATED`. Dòng EBOM không thuộc tập nào → `MBOM_LINE_UNCONSUMED`.
- `knownGaps[].ebomLineId` lạ → `MBOM_LINE_UNKNOWN`.
- `id` của cụm và của bước phải duy nhất → `MBOM_INVALID`.

Fixture `serve-mbom-hw-b-ref-v1` có `design:{id:'serve-hw-b-v1',revision:1}` và `cadTree:{id:'serve-cad-ref-v1',revision:1}`. Các cụm (thời gian công đều `source:{kind:'assumed',locator:'R7.1 reference labour, not measured'}`):

| Cụm | Tiêu thụ | Bước (phút) |
|---|---|---|
| `SA-10-frame` | `cad/chassis`, `cad/support`, `cad/caster` | gắn gối đỡ 20, gắn bánh tự lựa 15 |
| `SA-20-drive` | dòng bánh hub, `eld/drive/zltech-zlac8015d:05595687` | gắn bánh hub 25, gắn driver 15 |
| `SA-30-electrical` | 12 dòng `eld/part/` còn lại (liệt kê từng id), `{ebomLinePrefix:'wire/'}` | lắp thiết bị lên tấm 45, đi dây theo hướng dẫn 60 |
| `SA-40-tray` | `cad/tray` | dựng tháp khay 15 |
| `FA` | `cad/serve`, `cad/lidar` | ghép cụm 30, gắn LiDAR 10 |

`realisedBy` chứa bánh hub ↔ `wheel`. `knownGaps` chứa `cad/lidar` với text `{vi:'LiDAR chưa có trong thiết kế điện HW-B: chưa có dây nguồn, dây dữ liệu và mục QC nguồn', en:'LiDAR is not in the HW-B electrical design: no power or data wiring and no power QC item'}`. Văn bản của các bước song ngữ, do người làm soạn. `digest` được seal.

- [ ] **Step 1: Viết test hỏng**
  - `fixture covers every line once`: fixture cùng EBOM HW-B cho `problems:[]`; `assignment.size` bằng số dòng EBOM; `assignment.get('cad/lidar')==='FA'`.
  - `unconsumed`: bỏ `cad/caster` khỏi `SA-10` → `MBOM_LINE_UNCONSUMED`.
  - `duplicated` (Review Focus 3): thêm `{ebomLinePrefix:'eld/part/'}` vào `SA-30` → `MBOM_LINE_DUPLICATED` cho dòng bánh hub.
  - `unknown`: thêm `{ebomLineId:'cad/arm'}` → `MBOM_LINE_UNKNOWN`.
  - `design mismatch`: `design.id:'serve-hw-c-v1'` → `MBOM_DESIGN_MISMATCH`.
- [ ] **Step 2: Chạy và thấy hỏng**
- [ ] **Step 3: Viết `mbom.ts` và fixture**

Id thật của 12 dòng `eld/part/` lấy từ `bundle.bom.lines` của `hwbCandidate()`. Không gõ từ trí nhớ.

- [ ] **Step 4: Chạy và thấy đạt**
- [ ] **Step 5: Commit** `feat: R7.1 MBOM coverage check and the HW-B reference plan`

---

### Task 5: Hướng dẫn lắp (MFG06, phần lắp)

**Files:**
- Modify: `packages/lab-runtime/src/engineering/electrical/documents.ts:6`: `const LIMIT` → `export const LIMIT`, không đổi gì khác.
- Create: `packages/lab-runtime/src/engineering/manufacturing/guide.ts`
- Test: `tests/unit/manufacturing-guide.test.ts`

**Interfaces:**
- Consumes: Task 3, Task 4; `NetlistV1` (`../electrical/contracts`).
- Produces: `renderAssemblyGuide(input:{ebom:EbomLine[];mbom:MbomPlanV1;assignment:Map<string,string>;netlist:NetlistV1}):string`

Cấu trúc file:
- Dòng `LIMIT`, rồi `# Hướng dẫn lắp / Assembly guide`.
- Mỗi cụm theo thứ tự trong MBOM, `FA` sau cùng, có:
  - `## <id> — <label.vi> / <label.en>`
  - bảng vật tư `| EBOM | Mã | SL |`
  - các bước `### <step.id>` (vi rồi en) kèm phút công và nguồn
- Nếu cụm tiêu thụ dòng `wire/`, thêm mục `### Dây / Wires`:
  - mỗi `netlist.wires` (sắp theo `id`) là một bước `W-001`, `W-002`…, cột: `từ thiết bị.chân`, `tới thiết bị.chân`, `tiết diện mm²`, `màu`, `dài` (`lengthM?.value` hoặc `chưa xác định / unknown`);
  - dây có net `kind==='safety'` hoặc `reviewRequired` được thêm `⚠ người có chuyên môn kiểm trước khi cấp điện / checked by a qualified person before power-on`.
- Mục `## Chưa có dữ liệu / No data` liệt kê: mô-men siết, keo khóa ren, dụng cụ.
- Mục `## Khoảng trống đã biết / Known gaps` liệt kê từ `mbom.knownGaps`.
- Dòng `LIMIT` cuối.

- [ ] **Step 1: Viết test hỏng**
  - `one step per wire`: số dòng khớp `/^\| W-\d{3} \|/m` bằng `netlist.wires.length`, và id dây nào cũng xuất hiện đúng một lần.
  - `safety wires are flagged`: mỗi dây thuộc net `safety` có dấu ⚠ trên dòng của nó.
  - `limit lines`: file bắt đầu và kết thúc bằng `LIMIT`.
  - `deterministic`: hai lần gọi ra cùng chuỗi.
- [ ] **Step 2: Chạy và thấy hỏng**
- [ ] **Step 3: Viết `guide.ts` và export `LIMIT`**
- [ ] **Step 4: Chạy test này và `tests/unit/electrical-package.test.ts`. Cả hai PASS**
- [ ] **Step 5: Commit** `feat: R7.1 assembly guide with one step per wire`

---

### Task 6: Checklist QC (MFG06, phần thông mạch; MFG07)

**Files:**
- Create: `packages/lab-runtime/src/engineering/manufacturing/qc.ts`
- Test: `tests/unit/manufacturing-qc.test.ts`

**Interfaces:**
- Consumes: Task 1; `ElectricalBundleV1`, `ElectricalDesignV1`, `DeviceProfileV1`.
- Produces:
  - `buildQcTemplate(input:{bundle:ElectricalBundleV1;design:ElectricalDesignV1;profiles:ReadonlyMap<string,DeviceProfileV1>;candidateManifestSha256:string}):QcTemplateV1` (`id:'qc-'+design.id`)
  - `renderQcCsv(t:QcTemplateV1):string`
  - `renderQcMarkdown(t:QcTemplateV1):string`

Mục sinh ra, theo thứ tự nhóm rồi `templateKey`:

| Nhóm | `templateKey` | `measure` | Ghi chú |
|---|---|---|---|
| 1 | `identity/<deviceId>` | pass_fail | "ghi serial và firmware"; `requiresAttachment:true` |
| 2 | `harness/continuity/<wire.id>` | pass_fail | `instrument:'multimeter'` |
| 2 | `harness/fuse/<deviceId>` cho thiết bị có ioPoint `RATED` | pass_fail | text nêu định mức `maxCurrentA.value` A của hồ sơ |
| 3 | `power/<railId>/voltage` cho mỗi `design.power[]` | value, `unit:'V'` | `lowLimit/highLimit:null`, `limitSource:'missing'`, `reference` = `"nominal <nominalV> V; ratings: <deviceId> <a>–<b> V, …"` từ `voltageRangeV` của cổng nguồn và của các feed |
| 4 | `safety/<stopFunction.id>` | pass_fail | `safety:true`, `status:'blocked_external'`, `reference:'G-SAFE1'` |
| 5 | `drive/<axisId>/direction`, `drive/<axisId>/encoder-sign` | pass_fail | |
| 6 | `calibration/wheel-radius` (m), `calibration/track-width` (m) | value | giới hạn `missing` |
| 7 | `sensor/<signalId>` cho mỗi `design.signals[]` | pass_fail | |
| 8 | `battery/state-of-health` (%) | value | giới hạn `missing` |
| 9 | `functional/test-course` | pass_fail | |
| 10 | `burn-in/4h` | pass_fail | |
| 11 | `release/sign-off` | pass_fail | `requiresAttachment:true` |

CSV có các cột `templateKey,group,measure,unit,lowLimit,highLimit,limitSource,instrument,safety,status,reference,text_vi,text_en`.

- [ ] **Step 1: Viết test hỏng**
  - `one continuity item per wire` (MFG06): tập `harness/continuity/*` bằng tập `netlist.wires[].id`.
  - `no limit without a source` (MFG07): mọi mục có `lowLimit!==null||highLimit!==null` đều có `limitSource!=='missing'`. Mọi mục `power/*/voltage` có `limitSource==='missing'`.
  - `safety never passes` (MFG07): mọi mục `safety:true` có `status:'blocked_external'`. Có đủ một mục cho mỗi `design.stopFunctions`.
  - `sealed`: `validateQcTemplate(t)` trả `[]`.
- [ ] **Step 2–4: hỏng → viết → đạt**
- [ ] **Step 5: Commit** `feat: R7.1 end-of-line QC template generated from the design`

---

### Task 7: Tùy chọn và báo giá (MFG08)

**Files:**
- Create: `packages/lab-runtime/src/engineering/manufacturing/quote.ts`
- Create: `robotics/manufacturing/fixtures/quote-policy-ref-v1.json`, `robotics/manufacturing/fixtures/serve-options-ref-v1.json`
- Test: `tests/unit/manufacturing-quote.test.ts`

**Interfaces:**
- Consumes: Task 1, Task 3, Task 4.
- Produces:
  - `configureEbom(base:EbomLine[],options:ConfigOptionsV1|null,selected:readonly string[],mbom:MbomPlanV1):{lines:EbomLine[];added:OptionAdd[];delta:QuoteV1['delta'];problems:Problem[]}`
  - `priceQuote(input:{lines:EbomLine[];added:OptionAdd[];delta:QuoteV1['delta'];mbom:MbomPlanV1;policy:QuotePolicyV1;date:string;candidateManifestSha256:string;options:readonly string[]}):QuoteV1`
  - `renderQuoteMarkdown(q:QuoteV1):string`

**`configureEbom`:**
- Lỗi `OPTION_INVALID`, khi đó không trả dòng nào:
  - `selected` có id không có trong `options`;
  - `remove` trỏ dòng lạ hoặc bớt quá `qty` hiện có;
  - `add.mbomSubassembly` không phải id cụm nào.
- Dòng bị bớt về 0 thì biến mất.
- Dòng thêm có `ebomLineId:'opt/'+optionId+'/'+componentId`, `origin:'option'`, `kind:'buy'`, `price` lấy từ `add.price` (bỏ `documentId`) hoặc `null`.
- `delta` so `base` với kết quả: tăng `qty` hoặc dòng mới vào `added`, giảm vào `removed`. Cả hai sắp theo id.

**`priceQuote`** (VND, số nguyên):

```
line problem: price null → PRICE_MISSING; price.currency≠policy.currency → CURRENCY_MISMATCH;
              addDays(price.quotedOn, maxQuoteAgeDays) < date → QUOTE_STALE
missingLineIds = dòng có PRICE_MISSING hoặc CURRENCY_MISMATCH
labour = Math.round(Σ phút của mọi step trong mbom × labourPerHour / 60)      (luôn là số)
nếu missingLineIds rỗng: materials = Σ amount×qty ; cost = materials+labour+Math.round(overheadFraction×(materials+labour))
                         price = Math.ceil(cost×(1+marginFraction)/roundTo)×roundTo
                         validUntil = min(addDays(quotedOn cũ nhất, maxQuoteAgeDays), addDays(date, validityDays))
ngược lại: materials = cost = price = validUntil = null
status = missing? 'incomplete' : có QUOTE_STALE? 'stale' : 'firm'
```

- Một `amount` không nguyên khi `currency==='VND'` → `CURRENCY_MISMATCH` trên dòng đó.
- `addDays` dùng `Date.UTC` trên chuỗi ISO và trả ISO.
- `QuoteV1` được `sealMfg`.
- `// ponytail: chỉ VND (0 chữ số lẻ); thêm bảng chữ số lẻ ISO 4217 khi có báo giá ngoại tệ thật.`

**Fixture:**
- `quote-policy-ref-v1`: `currency:'VND'`, `labourPerHour:60000`, `overheadFraction:0.15`, `marginFraction:0.25` (ba số này `source:{kind:'assumed',locator:'R7.1 reference quote policy, not a commercial decision'}`), `roundTo:10000`, `maxQuoteAgeDays:90`, `validityDays:30`.
- `serve-options-ref-v1`: `baseDesign:{id:'serve-hw-b-v1',revision:1}`; option `tray-2` có `remove:[{ebomLineId:'cad/tray',qty:1}]`; option `lidar-none` có `remove:[{ebomLineId:'cad/lidar',qty:1}]`; `add:[]` cho cả hai.

- [ ] **Step 1: Viết test hỏng**
  - `tray-2 delta` (MFG08): `delta.removed` bằng `[{ebomLineId:'cad/tray',qty:1}]` và dòng `cad/tray` còn `qty:2`.
  - `lidar-none removes the line` (MFG08): không còn dòng `cad/lidar`.
  - `reference quote is incomplete` (MFG08): với EBOM HW-B thật, `status:'incomplete'`, `materials/cost/price/validUntil` đều `null`, `missingLineIds.length` bằng số dòng, `labour` bằng `Math.round(235×60000/60)` = 235000 (235 = tổng phút của fixture: 35+40+105+15+40).
  - `firm arithmetic`: hai dòng giả `{qty:2, price:{amount:1_000_000,currency:'VND',quotedOn:'2026-11-01'}}` và `{qty:1, price:{amount:500_000,…,quotedOn:'2026-11-20'}}`, MBOM một bước 60 phút, `date:'2026-12-03'`. Kỳ vọng:
    - `materials` 2 500 000
    - `labour` 60 000
    - `cost` 2 560 000 + round(0,15×2 560 000) = 2 944 000
    - `price` ceil(3 680 000/10 000)×10 000 = 3 680 000
    - `validUntil` min(2027-01-30, 2027-01-02) = `'2027-01-02'`
    - `status:'firm'`
  - `stale`: `quotedOn:'2026-08-01'` → dòng `QUOTE_STALE`, `status:'stale'`, `price` khác `null`.
  - `currency mismatch`: một dòng USD → `CURRENCY_MISMATCH`, `status:'incomplete'`.
  - `invalid options` (Review Focus 4): mỗi trường hợp `OPTION_INVALID`: option lạ; bớt `qty:5` khỏi `cad/tray`; `remove` trỏ `cad/arm`; `add.mbomSubassembly:'SA-99'`.
- [ ] **Step 2–4: hỏng → viết → đạt**
- [ ] **Step 5: Commit** `feat: R7.1 configured quote with BOM delta, dated prices, labour and margin rules`

---

### Task 8: Gói chế tạo, blocker, verify (MFG03, MFG05)

**Files:**
- Create: `packages/lab-runtime/src/engineering/manufacturing/package.ts`
- Test: `tests/unit/manufacturing-package.test.ts`

**Interfaces:**
- Consumes: Tasks 1–7; `verifyHardwareCandidate`, `HardwareCandidateV1` (`../electrical/package`, `../electrical/contracts`); `deviceEvidenceLevel` (`../electrical/profiles`).
- Produces:

```ts
export interface ManufacturingInputs{candidate:{path:string;bytes:Uint8Array}[];cadTree:Uint8Array;mbom:Uint8Array;policy:Uint8Array;options:Uint8Array|null;
 date:string;fileDigests:Record<string,string>|null}
export type BuildResult={ok:true;files:{path:string;bytes:Uint8Array}[];manifest:ManufacturingPackageV1;quote:QuoteV1}|{ok:false;problems:Problem[]};
export async function buildManufacturingPackage(i:ManufacturingInputs,selectedOptions?:readonly string[]):Promise<BuildResult>;
export async function verifyManufacturingPackage(read:(p:string)=>Promise<Uint8Array|null>,list:()=>Promise<string[]>):Promise<string[]>;
```

**Thứ tự trong `buildManufacturingPackage`:**
1. `verifyHardwareCandidate` trên `candidate`. Có lỗi → `{ok:false}` với `CANDIDATE_INVALID`.
2. Parse và validate cây, MBOM, chính sách, tùy chọn. Lỗi → `{ok:false}`.
3. `buildEbom`.
4. `checkMbom`.
5. Kiểm file. Với mỗi nút `make` có `file`, `fileDigests` khác `null` và có `path` mà sha khác → `FABRICATION_FILE_MISMATCH`.
6. Mọi problem từ bước 3–5 → `{ok:false}`.
7. Tính blocker, theo thứ tự này, mỗi cái là một `Problem` với path:
   - `CAD_TREE_REFERENCE` nếu `origin.kind==='reference_from_assembly'`;
   - `NO_DOCUMENTED_OPTION`, mỗi thiết bị một cái, cho `profiles/*.json` có `deviceEvidenceLevel(p).level!=='documented'`, `detail` = `missing.join(',')`;
   - với nút `make`: `FABRICATION_FILE_MISSING` nếu `file===null`, `FABRICATION_FILE_UNCHECKED` nếu có `file` mà `fileDigests` không có path đó;
   - `KNOWN_GAP` cho mỗi `mbom.knownGaps`;
   - `CANDIDATE_READINESS_OPEN` cho mỗi `readiness[]` của manifest ứng viên.
8. Render tất cả các file:
   - `ebom.csv` với cột `ebomLineId,origin,kind,partNumber,componentId,qty,price,currency,quotedOn,realises,instanceIds`
   - `mbom.csv` với cột `subassembly,ebomLineId,qty`, theo thứ tự cụm
   - `assembly-guide.md`
   - `qc-template.json`, `qc-checklist.csv`, `qc-checklist.md`
   - `quote.json`, `quote.md` (cấu hình nền, không tùy chọn)
   - `drift.md`: mọi mã kiểm đã chạy, đều "đạt", cộng bảng blocker
   - `inputs/cad-tree.json`, `inputs/mbom.json`, `inputs/quote-policy.json`, `inputs/config-options.json` nếu có
   - `inputs/candidate/<path>` nguyên byte
9. Viết `manifest.json` (`ManufacturingPackageV1`, `files` sắp theo path, không chứa chính nó và `checksums.json`) và `checksums.json` (`{path:sha256}` của mọi file trừ chính nó), theo đúng cách gói R5 làm.

`selectedOptions` chỉ ảnh hưởng `quote` trong kết quả trả về. Gói ghi trên đĩa luôn là cấu hình nền.

**`verifyManufacturingPackage`:**
- `FILE_MISSING` / `FILE_EXTRA` / `CHECKSUM_MISMATCH` so với `checksums.json` và `manifest.files`.
- `MANIFEST_INVALID` khi `validateManufacturingPackage` lỗi.
- Rồi dựng lại `ManufacturingInputs` từ `inputs/`, với `manifest.date` và `manifest.inputs.fileDigests`, gọi `buildManufacturingPackage`, và so từng file: khác → `REGENERATION_MISMATCH <path>`.

- [ ] **Step 1: Viết test hỏng**

Dữ liệu: `hwbCandidate().files` cộng các fixture của Task 2/4/7, `date:'2026-12-03'`.
  - `reference package is not manufacturable`: `ok:true`, `manufacturable:false`. Tập mã blocker chứa `CAD_TREE_REFERENCE`, `NO_DOCUMENTED_OPTION`, `FABRICATION_FILE_MISSING`, `KNOWN_GAP` và `CANDIDATE_READINESS_OPEN`. Ba hằng đúng.
  - `deterministic` (MFG04, phần đơn vị): hai lần build ra cùng danh sách file và cùng byte.
  - `refusals` (MFG03): cây có `tray.qty:2` → `ok:false` với `CAD_ASSEMBLY_MISMATCH`; MBOM thiếu `cad/caster` → `MBOM_LINE_UNCONSUMED`; `fileDigests:{'cad/chassis.step':'0'.repeat(64)}` trên một cây có `chassis.file={path:'cad/chassis.step',sha256:'1'.repeat(64),format:'step'}` → `FABRICATION_FILE_MISMATCH`; một byte của `inputs/candidate/electrical-bundle.json` bị đổi → `CANDIDATE_INVALID`.
  - `file checked`: cùng cây đó với `fileDigests` khớp → không có `FABRICATION_FILE_*` cho `chassis`.
  - `verify` (MFG05, Review Focus 5):
    - gói vừa build → `[]`;
    - sửa một byte của `assembly-guide.md` → `CHECKSUM_MISMATCH`;
    - sửa `assembly-guide.md` và cập nhật `checksums.json` cùng `manifest.files` cho khớp → `REGENERATION_MISMATCH assembly-guide.md`;
    - thêm `extra.txt` → `FILE_EXTRA`;
    - xóa `inputs/mbom.json` → `FILE_MISSING`.
- [ ] **Step 2–4: hỏng → viết → đạt**
- [ ] **Step 5: Commit** `feat: R7.1 manufacturing package with computed blockers and regenerating verify`

---

### Task 9: CLI, gói tham chiếu commit, ranh giới import, tài liệu (MFG04)

**Files:**
- Create: `scripts/lab-manufacturing.mjs`
- Create: `robotics/manufacturing/fixtures/serve-hw-b-ref-package/` (sinh bằng CLI)
- Create: `docs/implementation/manufacturing/README.md`
- Test: `tests/unit/manufacturing-cli.test.ts`, `tests/unit/manufacturing-boundary.test.ts`

**Interfaces:**
- Consumes: Task 8 qua `tsImport` (như `scripts/lab-hardware.mjs`).
- Produces (CLI; exit 0 ok, 1 có problem hoặc khác byte, 2 sai cách gọi hoặc từ chối):

```
lab-manufacturing.mjs check  --candidate DIR --cad FILE --mbom FILE --policy FILE [--options FILE] --date D
lab-manufacturing.mjs build  … --out DIR [--files DIR] [--update]     (DIR không rỗng mà không có --update → 2)
lab-manufacturing.mjs quote  … [--option ID]…                         (in quote.md ra stdout)
lab-manufacturing.mjs verify --package DIR
```

`--files DIR` → `fileDigests` = sha256 của `DIR/<file.path>` cho mỗi nút có `file` mà file tồn tại. Đường dẫn được resolve và phải nằm trong `DIR`. `--update` xóa nội dung `DIR` rồi ghi lại.

- [ ] **Step 1: Viết test hỏng**

`manufacturing-cli.test.ts` dùng `spawnSync(process.execPath, …)` và thư mục tạm trong `os.tmpdir()`.

Test `committed reference package matches a fresh build` (MFG04), theo ba bước:
1. `node scripts/lab-hardware.mjs package --design robotics/catalog/electrical/serve-hw-b-v1.json --out <tmp>/cand` cho exit 0, và mọi file của `<tmp>/cand` trùng byte với `robotics/manufacturing/fixtures/serve-hw-b-ref-package/inputs/candidate/`.
2. `build --candidate <tmp>/cand --cad … --mbom … --policy … --options … --date 2026-12-03 --out <tmp>/pkg` cho exit 0.
3. Danh sách file và từng byte của `<tmp>/pkg` bằng thư mục fixture.

Các test khác:
  - `verify accepts the committed package`: `verify --package robotics/manufacturing/fixtures/serve-hw-b-ref-package` cho exit 0.
  - `build refuses a non-empty out dir without --update`: exit 2.
  - `quote with tray-2`: stdout chứa `cad/tray` và `incomplete`.

`manufacturing-boundary.test.ts`: duyệt mọi `.ts` dưới `packages/lab-runtime/src` ngoài `engineering/manufacturing/`. Không file nào có `from '…manufacturing/…'` hay `import('…manufacturing/…')`. Thêm vào đó, `scripts/export-lab-runtime.mjs` không nhắc tới `manufacturing`.

- [ ] **Step 2: Chạy và thấy hỏng**
- [ ] **Step 3: Viết CLI, sinh gói tham chiếu**

Run:
```bash
node scripts/lab-hardware.mjs package --design robotics/catalog/electrical/serve-hw-b-v1.json --out /tmp/r7-cand && \
node scripts/lab-manufacturing.mjs build --candidate /tmp/r7-cand --cad robotics/manufacturing/fixtures/serve-cad-ref-v1.json \
 --mbom robotics/manufacturing/fixtures/serve-mbom-hw-b-ref-v1.json --policy robotics/manufacturing/fixtures/quote-policy-ref-v1.json \
 --options robotics/manufacturing/fixtures/serve-options-ref-v1.json --date 2026-12-03 --out robotics/manufacturing/fixtures/serve-hw-b-ref-package
```
Expected: exit 0, in `manufacturable=false` và danh sách blocker.

- [ ] **Step 4: Viết `docs/implementation/manufacturing/README.md`**

Tiếng Việt, gồm:
- R7.1 là gì;
- bốn lệnh CLI;
- cách cập nhật gói tham chiếu (`--update`) và khi nào phải làm: đổi BOM điện R5, đổi schema của `packages/contracts` (vì schema hash nằm trong bundle), đổi fixture;
- danh sách blocker hôm nay;
- bảng gate G-MFG1/G-MFG2/G-MFG-CAD/G-MFG-DOC, hai gate đầu để `pending` cho tới Task 10;
- cách một bộ xuất CAD thật nối vào (`origin.kind:'cad_export'`).

- [ ] **Step 5: Chạy toàn bộ test R7.1 cộng test R5 lân cận**

Run: `nice -n 10 pnpm test:unit -- tests/unit/manufacturing- tests/unit/electrical-package.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit** `feat: R7.1 lab-manufacturing CLI and the committed HW-B reference package`

---

### Task 10: Kiểm toàn nhánh, push nhánh, đóng

**Files:**
- Modify: `docs/implementation/manufacturing/README.md` (bảng gate)
- Create: `docs/implementation/manufacturing/design/` (chép `README.md`, `01-r71-manufacturing-spec.md`, `02-r72-r73-lifecycle-spec.md`, `plans/*.md` từ `robot/docs/2026-12-03-R7/`)

- [ ] **Step 1: Đợi chuỗi R6 xong** (`pgrep -f run-r6-chain` rỗng), rồi chạy các kiểm của CI có liên quan trong worktree:

Run: `pnpm contracts:check && pnpm typecheck && pnpm lint && pnpm test:unit`
Expected: tất cả exit 0. Nếu chuỗi R6 vẫn chạy thì dừng ở đây và báo người dùng; không chạy song song.

- [ ] **Step 2: Chép bộ spec vào `docs/implementation/manufacturing/design/`, commit** `docs: R7 spec set and plans`

- [ ] **Step 3: Push nhánh** (được phép ngày 03/12; chỉ nhánh này, không `main`)

Run: `git push -u origin r7/manufacturing`, rồi `gh run list --branch r7/manufacturing --limit 3` và `gh run watch <id>`.
Expected: CI xanh.

- [ ] **Step 4: Ghi gate**

Trong README, đặt G-MFG1 và G-MFG2 thành `tested`, kèm commit, số run CI và ngày. G-MFG-CAD và G-MFG-DOC để `blocked_external` kèm lý do. Không ghi `accepted` ở đâu.

Commit `docs: record R7.1 gates at <sha> (CI run <id>)`, rồi push nhánh.

- [ ] **Step 5: Báo người dùng.** Về `main` cần pin lại, deploy Cloud Run theo lệnh, rồi push; việc này chờ lệnh riêng sau khi R6 đóng.
