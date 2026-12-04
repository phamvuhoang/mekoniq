Tài liệu sinh tự động từ dữ liệu thiết kế; không thay thế đo điện hay đánh giá an toàn. / Generated from design data; it does not replace electrical measurement or a safety assessment.

# Kiểm lệch / Drift checks

| Kiểm / Check | Kết quả / Result |
|---|---|
| CAD_TREE_INVALID | đạt / pass |
| CAD_ASSEMBLY_MISMATCH | đạt / pass |
| REALISATION_QTY_MISMATCH | đạt / pass |
| MBOM_DESIGN_MISMATCH | đạt / pass |
| MBOM_INVALID | đạt / pass |
| MBOM_LINE_UNCONSUMED | đạt / pass |
| MBOM_LINE_DUPLICATED | đạt / pass |
| MBOM_LINE_UNKNOWN | đạt / pass |
| FABRICATION_FILE_MISMATCH | đạt / pass |
| CAD_MEASURE_MISMATCH | đạt / pass |

## Blocker

| Mã / Code | Đường dẫn / Path | Chi tiết / Detail |
|---|---|---|
| CAD_TREE_REFERENCE | `/cadTree/origin` | serve-cad-poc-v1 is generated from the Lab assembly, not exported from CAD |
| NO_DOCUMENTED_OPTION | `/profiles/battery-24v-pack-v1` | battery-24v-pack-v1: ORDER_CODE_MISSING,DATASHEET_MISSING,MANUAL_MISSING,ASSUMED_SOURCE |
| NO_DOCUMENTED_OPTION | `/profiles/buzzer-24v-v1` | buzzer-24v-v1: ORDER_CODE_MISSING,DATASHEET_MISSING,MANUAL_MISSING,ASSUMED_SOURCE |
| NO_DOCUMENTED_OPTION | `/profiles/contactor-v1` | contactor-v1: ORDER_CODE_MISSING,DATASHEET_MISSING,MANUAL_MISSING,ASSUMED_SOURCE |
| NO_DOCUMENTED_OPTION | `/profiles/controller-ref-v1` | controller-ref-v1: ORDER_CODE_MISSING,DATASHEET_MISSING,MANUAL_MISSING,ASSUMED_SOURCE |
| NO_DOCUMENTED_OPTION | `/profiles/estop-button-v1` | estop-button-v1: ORDER_CODE_MISSING,DATASHEET_MISSING,MANUAL_MISSING,ASSUMED_SOURCE |
| NO_DOCUMENTED_OPTION | `/profiles/fuse-20a-v1` | fuse-20a-v1: ORDER_CODE_MISSING,DATASHEET_MISSING,MANUAL_MISSING,ASSUMED_SOURCE |
| NO_DOCUMENTED_OPTION | `/profiles/fuse-5a-v1` | fuse-5a-v1: ORDER_CODE_MISSING,DATASHEET_MISSING,MANUAL_MISSING,ASSUMED_SOURCE |
| NO_DOCUMENTED_OPTION | `/profiles/io-module-can-ref-v1` | io-module-can-ref-v1: ORDER_CODE_MISSING,DATASHEET_MISSING,MANUAL_MISSING,ASSUMED_SOURCE,DESCRIPTION_FILE_MISSING |
| NO_DOCUMENTED_OPTION | `/profiles/lamp-24v-v1` | lamp-24v-v1: ORDER_CODE_MISSING,DATASHEET_MISSING,MANUAL_MISSING,ASSUMED_SOURCE |
| NO_DOCUMENTED_OPTION | `/profiles/safety-relay-v1` | safety-relay-v1: ORDER_CODE_MISSING,DATASHEET_MISSING,MANUAL_MISSING,ASSUMED_SOURCE |
| NO_DOCUMENTED_OPTION | `/profiles/sensor-pnp-24v-v1` | sensor-pnp-24v-v1: ORDER_CODE_MISSING,DATASHEET_MISSING,MANUAL_MISSING,ASSUMED_SOURCE |
| NO_DOCUMENTED_OPTION | `/profiles/switch-dry-contact-v1` | switch-dry-contact-v1: ORDER_CODE_MISSING,DATASHEET_MISSING,MANUAL_MISSING,ASSUMED_SOURCE |
| NO_DOCUMENTED_OPTION | `/profiles/zlac8015d-v1` | zlac8015d-v1: ASSUMED_SOURCE,DESCRIPTION_FILE_MISSING |
| NO_DOCUMENTED_OPTION | `/profiles/zllg65asm250-v1` | zllg65asm250-v1: MANUAL_MISSING |
| FABRICATION_FILE_MISSING | `/cadTree/nodes/2` | chassis: no fabrication file |
| FABRICATION_FILE_MISSING | `/cadTree/nodes/4` | support: no fabrication file |
| CAD_PARAMETER_ASSUMED | `/cadTree/nodes/5/parameters/cornerRadiusMm` | tray: cornerRadiusMm is assumed |
| CAD_PARAMETER_ASSUMED | `/cadTree/nodes/5/parameters/mountHoleDiameterMm` | tray: mountHoleDiameterMm is assumed |
| CAD_PARAMETER_ASSUMED | `/cadTree/nodes/5/parameters/mountHoleOffsetXMm` | tray: mountHoleOffsetXMm is assumed |
| CAD_PARAMETER_ASSUMED | `/cadTree/nodes/5/parameters/mountHoleOffsetYMm` | tray: mountHoleOffsetYMm is assumed |
| CAD_PARAMETER_ASSUMED | `/cadTree/nodes/5/parameters/sizeXMm` | tray: sizeXMm is assumed |
| CAD_PARAMETER_ASSUMED | `/cadTree/nodes/5/parameters/sizeYMm` | tray: sizeYMm is assumed |
| CAD_PARAMETER_ASSUMED | `/cadTree/nodes/5/parameters/thicknessMm` | tray: thicknessMm is assumed |
| CAD_PARAMETER_ASSUMED | `/cadTree/nodes/7/parameters/ld19HoleDiameterMm` | lidar-bracket: ld19HoleDiameterMm is assumed |
| CAD_PARAMETER_ASSUMED | `/cadTree/nodes/7/parameters/ld19HoleSpacingMm` | lidar-bracket: ld19HoleSpacingMm is assumed |
| CAD_PARAMETER_ASSUMED | `/cadTree/nodes/7/parameters/mountHoleDiameterMm` | lidar-bracket: mountHoleDiameterMm is assumed |
| CAD_PARAMETER_ASSUMED | `/cadTree/nodes/7/parameters/mountHoleOffsetXMm` | lidar-bracket: mountHoleOffsetXMm is assumed |
| CAD_PARAMETER_ASSUMED | `/cadTree/nodes/7/parameters/sizeXMm` | lidar-bracket: sizeXMm is assumed |
| CAD_PARAMETER_ASSUMED | `/cadTree/nodes/7/parameters/sizeYMm` | lidar-bracket: sizeYMm is assumed |
| CAD_PARAMETER_ASSUMED | `/cadTree/nodes/7/parameters/thicknessMm` | lidar-bracket: thicknessMm is assumed |
| KNOWN_GAP | `/mbom/knownGaps/0` | cad/lidar: LiDAR is not in the HW-B electrical design: no power or data wiring and no power QC item |
| CANDIDATE_READINESS_OPEN | `/candidate/readiness/0` | bench-devices blocked_external: G-BENCH1: no device of this configuration has been measured on a bench |
| CANDIDATE_READINESS_OPEN | `/candidate/readiness/1` | safety-assessment blocked_external: G-SAFE1: risk assessment, design and testing of the safety functions are done by a qualified person and signed; nothing here replaces that |
| CANDIDATE_READINESS_OPEN | `/candidate/readiness/2` | unverified:UNVERIFIED_ASSUMED_SOURCE pending: 26 item(s); see documents/bench-checklist.md |
| CANDIDATE_READINESS_OPEN | `/candidate/readiness/3` | unverified:UNVERIFIED_BUS_EXPOSURE pending: 11 item(s); see documents/bench-checklist.md |
| CANDIDATE_READINESS_OPEN | `/candidate/readiness/4` | unverified:UNVERIFIED_FIRMWARE pending: 3 item(s); see documents/bench-checklist.md |
| CANDIDATE_READINESS_OPEN | `/candidate/readiness/5` | unverified:UNVERIFIED_PRICE pending: 28 item(s); see documents/bench-checklist.md |

manufacturable: false

Tài liệu sinh tự động từ dữ liệu thiết kế; không thay thế đo điện hay đánh giá an toàn. / Generated from design data; it does not replace electrical measurement or a safety assessment.
