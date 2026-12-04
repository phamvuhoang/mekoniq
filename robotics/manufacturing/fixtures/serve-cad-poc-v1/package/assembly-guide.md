Tài liệu sinh tự động từ dữ liệu thiết kế; không thay thế đo điện hay đánh giá an toàn. / Generated from design data; it does not replace electrical measurement or a safety assessment.

# Hướng dẫn lắp / Assembly guide — serve-mbom-hw-b-poc-v1@1

## SA-10-frame — Khung / Frame

| EBOM | Mã / Part | SL / Qty |
|---|---|---|
| `cad/caster` | MKQ-SRV-CASTER | 2 |
| `cad/chassis` | MKQ-SRV-CHASSIS | 1 |
| `cad/support` | MKQ-SRV-SUPPORT | 2 |

### SA-10/01

Bắt hai gối đỡ vào khung theo vị trí của assembly.

Fasten the two supports to the chassis at the assembly positions.

_20 min (assumed: R7.1 reference labour, not measured)_

### SA-10/02

Gắn hai bánh tự lựa trước và sau.

Fit the front and rear casters.

_15 min (assumed: R7.1 reference labour, not measured)_

## SA-20-drive — Cụm truyền động / Drive

| EBOM | Mã / Part | SL / Qty |
|---|---|---|
| `eld/drive/zltech-zlac8015d:05595687` | ZLAC8015D | 1 |
| `eld/part/zltech-zllg65asm250:96166548` | ZLLG65ASM250-L | 2 |

### SA-20/01

Gắn hai bánh hub vào gối đỡ, kiểm hướng lắp trái/phải.

Mount the two hub wheels on the supports; check left/right orientation.

_25 min (assumed: R7.1 reference labour, not measured)_

### SA-20/02

Gắn driver hai kênh lên tấm khoang điện.

Mount the dual-channel driver on the electrical plate.

_15 min (assumed: R7.1 reference labour, not measured)_

## SA-30-electrical — Khoang điện / Electrical bay

| EBOM | Mã / Part | SL / Qty |
|---|---|---|
| `eld/part/ref-battery-24v-pack:005b0563` | BAT-REF | 1 |
| `eld/part/ref-buzzer-24v:e114b3e8` | BUZ-REF | 1 |
| `eld/part/ref-contactor:35b69295` | CONT-REF | 1 |
| `eld/part/ref-controller-ref:0f558007` | CTRL-REF | 1 |
| `eld/part/ref-estop-button:af99cf79` | ESTOP-REF | 1 |
| `eld/part/ref-fuse-20a:d8d77e1c` | FUSE-20A | 1 |
| `eld/part/ref-fuse-5a:e6582950` | FUSE-5A | 1 |
| `eld/part/ref-io-module-can-ref:9db73067` | IOM-REF | 1 |
| `eld/part/ref-lamp-24v:1d66e96f` | LAMP-REF | 1 |
| `eld/part/ref-safety-relay:7559048e` | SAFRLY-REF | 1 |
| `eld/part/ref-sensor-pnp-24v:81878906` | SNS-REF | 4 |
| `eld/part/ref-switch-dry-contact:5cc95cdd` | SW-REF | 4 |
| `wire/0.25mm2:black` | — | 1 |
| `wire/0.25mm2:green` | — | 1 |
| `wire/0.25mm2:white` | — | 1 |
| `wire/0.25mm2:yellow` | — | 1 |
| `wire/0.5mm2:black` | — | 5 |
| `wire/0.5mm2:red` | — | 5 |
| `wire/2.5mm2:black` | — | 1 |
| `wire/2.5mm2:red` | — | 1 |

### SA-30/01

Lắp các thiết bị điện, cầu chì, contactor và rơ-le an toàn lên tấm.

Mount the electrical devices, fuses, contactor and safety relay on the plate.

_45 min (assumed: R7.1 reference labour, not measured)_

### SA-30/02

Đi dây theo mục Dây bên dưới, từng dây một.

Wire per the Wires section below, one wire at a time.

_60 min (assumed: R7.1 reference labour, not measured)_

### Dây / Wires

| Bước / Step | Dây / Wire | Từ / From | Tới / To | mm² | Màu / Colour | Dài / Length | |
|---|---|---|---|---|---|---|---|
| W-001 | `bus/can0/CAN_H:controller.CAN/CANH~drive.J5/1` | controller.CAN/CANH | drive.J5/1 | 0.25 | yellow | chưa xác định / unknown |  |
| W-002 | `bus/can0/CAN_H:drive.J5/1~io-module.CAN/CANH` | drive.J5/1 | io-module.CAN/CANH | 0.25 | yellow | chưa xác định / unknown |  |
| W-003 | `bus/can0/CAN_L:controller.CAN/CANL~drive.J5/3` | controller.CAN/CANL | drive.J5/3 | 0.25 | green | chưa xác định / unknown |  |
| W-004 | `bus/can0/CAN_L:drive.J5/3~io-module.CAN/CANL` | drive.J5/3 | io-module.CAN/CANL | 0.25 | green | chưa xác định / unknown |  |
| W-005 | `pwr/rail-24v:battery.OUT/POS~fuse-drive.F/IN` | battery.OUT/POS | fuse-drive.F/IN | 2.5 | red | chưa xác định / unknown |  |
| W-006 | `pwr/rail-24v:battery.OUT/POS~fuse-logic.F/IN` | battery.OUT/POS | fuse-logic.F/IN | 0.5 | red | chưa xác định / unknown |  |
| W-007 | `pwr/rail-24v:charger-sn.C/BN~fuse-logic.F/OUT` | charger-sn.C/BN | fuse-logic.F/OUT | 0.5 | red | 0.8 m |  |
| W-008 | `pwr/rail-24v:cliff-left-sn.C/BN~fuse-logic.F/OUT` | cliff-left-sn.C/BN | fuse-logic.F/OUT | 0.5 | red | 0.8 m |  |
| W-009 | `pwr/rail-24v:cliff-right-sn.C/BN~fuse-logic.F/OUT` | cliff-right-sn.C/BN | fuse-logic.F/OUT | 0.5 | red | 0.8 m |  |
| W-010 | `pwr/rail-24v:contactor.C/A1~fuse-logic.F/OUT` | contactor.C/A1 | fuse-logic.F/OUT | 0.5 | red | 0.4 m |  |
| W-011 | `pwr/rail-24v:controller.PWR/VIN~fuse-logic.F/OUT` | controller.PWR/VIN | fuse-logic.F/OUT | 0.5 | red | 0.4 m |  |
| W-012 | `pwr/rail-24v:dock-sn.C/BN~fuse-logic.F/OUT` | dock-sn.C/BN | fuse-logic.F/OUT | 0.5 | red | 0.8 m |  |
| W-013 | `pwr/rail-24v:drive.PWR-L/1~fuse-drive.F/OUT` | drive.PWR-L/1 | fuse-drive.F/OUT | 2.5 | red | 0.6 m |  |
| W-014 | `pwr/rail-24v:fuse-logic.F/OUT~io-module.PWR/VIN` | fuse-logic.F/OUT | io-module.PWR/VIN | 0.5 | red | 0.4 m |  |
| W-015 | `pwr/rail-24v:fuse-logic.F/OUT~safety-relay.C/A1` | fuse-logic.F/OUT | safety-relay.C/A1 | 0.5 | red | 0.4 m |  |
| W-016 | `ret/rail-24v:battery.OUT/NEG~charger-sn.C/BU` | battery.OUT/NEG | charger-sn.C/BU | 0.5 | black | 0.8 m |  |
| W-017 | `ret/rail-24v:battery.OUT/NEG~cliff-left-sn.C/BU` | battery.OUT/NEG | cliff-left-sn.C/BU | 0.5 | black | 0.8 m |  |
| W-018 | `ret/rail-24v:battery.OUT/NEG~cliff-right-sn.C/BU` | battery.OUT/NEG | cliff-right-sn.C/BU | 0.5 | black | 0.8 m |  |
| W-019 | `ret/rail-24v:battery.OUT/NEG~contactor.C/A2` | battery.OUT/NEG | contactor.C/A2 | 0.5 | black | 0.4 m |  |
| W-020 | `ret/rail-24v:battery.OUT/NEG~controller.PWR/GND` | battery.OUT/NEG | controller.PWR/GND | 0.5 | black | 0.4 m |  |
| W-021 | `ret/rail-24v:battery.OUT/NEG~dock-sn.C/BU` | battery.OUT/NEG | dock-sn.C/BU | 0.5 | black | 0.8 m |  |
| W-022 | `ret/rail-24v:battery.OUT/NEG~drive.PWR-L/2` | battery.OUT/NEG | drive.PWR-L/2 | 2.5 | black | 0.6 m |  |
| W-023 | `ret/rail-24v:battery.OUT/NEG~io-module.PWR/GND` | battery.OUT/NEG | io-module.PWR/GND | 0.5 | black | 0.4 m |  |
| W-024 | `ret/rail-24v:battery.OUT/NEG~safety-relay.C/A2` | battery.OUT/NEG | safety-relay.C/A2 | 0.5 | black | 0.4 m |  |
| W-025 | `sig/brake-release:drive.J3/3~drive.J3/3` | drive.J3/3 | drive.J3/3 | 0.25 | white | chưa xác định / unknown |  |
| W-026 | `sig/bumper-front:bumper-front-sw.C/1~io-module.IO/DI0` | bumper-front-sw.C/1 | io-module.IO/DI0 | 0.25 | white | chưa xác định / unknown |  |
| W-027 | `sig/bumper-left:bumper-left-sw.C/1~io-module.IO/DI1` | bumper-left-sw.C/1 | io-module.IO/DI1 | 0.25 | white | chưa xác định / unknown |  |
| W-028 | `sig/bumper-right:bumper-right-sw.C/1~io-module.IO/DI10` | bumper-right-sw.C/1 | io-module.IO/DI10 | 0.25 | white | chưa xác định / unknown |  |
| W-029 | `sig/buzzer:buzzer.C/1~io-module.IO/DO0` | buzzer.C/1 | io-module.IO/DO0 | 0.25 | white | chưa xác định / unknown |  |
| W-030 | `sig/charger-present:charger-sn.C/BK~io-module.IO/DI11` | charger-sn.C/BK | io-module.IO/DI11 | 0.25 | white | chưa xác định / unknown |  |
| W-031 | `sig/cliff-left:cliff-left-sn.C/BK~io-module.IO/DI12` | cliff-left-sn.C/BK | io-module.IO/DI12 | 0.25 | white | chưa xác định / unknown |  |
| W-032 | `sig/cliff-right:cliff-right-sn.C/BK~io-module.IO/DI13` | cliff-right-sn.C/BK | io-module.IO/DI13 | 0.25 | white | chưa xác định / unknown |  |
| W-033 | `sig/cover-switch:cover-sw.C/1~io-module.IO/DI14` | cover-sw.C/1 | io-module.IO/DI14 | 0.25 | white | chưa xác định / unknown |  |
| W-034 | `sig/dock-detect:dock-sn.C/BK~io-module.IO/DI15` | dock-sn.C/BK | io-module.IO/DI15 | 0.25 | white | chưa xác định / unknown |  |
| W-035 | `sig/estop-status:io-module.IO/DI2~safety-relay.C/S33` | io-module.IO/DI2 | safety-relay.C/S33 | 0.25 | white | chưa xác định / unknown |  |
| W-036 | `sig/lamp-status:io-module.IO/DO1~lamp.C/1` | io-module.IO/DO1 | lamp.C/1 | 0.25 | white | chưa xác định / unknown |  |
| W-037 | `sigret/drive.J3/1:drive.J3/1~drive.J3/1` | drive.J3/1 | drive.J3/1 | 0.25 | black | chưa xác định / unknown |  |
| W-038 | `sigret/io-module.IO/COM:bumper-front-sw.C/2~io-module.IO/COM` | bumper-front-sw.C/2 | io-module.IO/COM | 0.25 | black | chưa xác định / unknown |  |
| W-039 | `sigret/io-module.IO/COM:bumper-left-sw.C/2~io-module.IO/COM` | bumper-left-sw.C/2 | io-module.IO/COM | 0.25 | black | chưa xác định / unknown |  |
| W-040 | `sigret/io-module.IO/COM:bumper-right-sw.C/2~io-module.IO/COM` | bumper-right-sw.C/2 | io-module.IO/COM | 0.25 | black | chưa xác định / unknown |  |
| W-041 | `sigret/io-module.IO/COM:buzzer.C/2~io-module.IO/COM` | buzzer.C/2 | io-module.IO/COM | 0.25 | black | chưa xác định / unknown |  |
| W-042 | `sigret/io-module.IO/COM:cover-sw.C/2~io-module.IO/COM` | cover-sw.C/2 | io-module.IO/COM | 0.25 | black | chưa xác định / unknown |  |
| W-043 | `sigret/io-module.IO/COM:io-module.IO/COM~lamp.C/2` | io-module.IO/COM | lamp.C/2 | 0.25 | black | chưa xác định / unknown |  |
| W-044 | `sigret/io-module.IO/COM:io-module.IO/COM~safety-relay.C/S34` | io-module.IO/COM | safety-relay.C/S34 | 0.25 | black | chưa xác định / unknown |  |

## SA-40-tray — Tháp khay / Tray stack

| EBOM | Mã / Part | SL / Qty |
|---|---|---|
| `cad/tray` | MKQ-SRV-TRAY | 3 |

### SA-40/01

Dựng tháp ba khay.

Assemble the three-tray stack.

_15 min (assumed: R7.1 reference labour, not measured)_

## FA — Lắp hoàn chỉnh / Final assembly

| EBOM | Mã / Part | SL / Qty |
|---|---|---|
| `cad/lidar` | MKQ-SRV-LIDAR | 1 |
| `cad/lidar-bracket` | MKQ-SRV-LIDAR-BRACKET | 1 |
| `cad/serve` | MKQ-SRV | 1 |

### FA/01

Ghép khung, cụm truyền động, khoang điện và tháp khay; nối harness.

Join frame, drive, electrical bay and tray stack; connect the harness.

_30 min (assumed: R7.1 reference labour, not measured)_

### FA/01A

Gắn giá đỡ LiDAR LD19 vào khung.

Fix the LD19 LiDAR bracket to the frame.

_5 min (assumed: S-CAD PoC trial part, not measured)_

### FA/02

Gắn LiDAR lên giá.

Mount the LiDAR on its bracket.

_10 min (assumed: R7.1 reference labour, not measured)_

### Chuỗi an toàn / Safety chain

Công cụ không phân bổ hay tự đấu chuỗi an toàn; đấu theo thiết kế an toàn đã được người có chuyên môn duyệt. / The tool never allocates or wires the safety chain; wire it from a safety design reviewed by a qualified person.

- `safety/req-estop-contactor`: contactor.C/1L1, contactor.C/2T1, contactor.C/A1, contactor.C/A2, estop-button.C/S1, estop-button.C/S2 ⚠ người có chuyên môn kiểm trước khi cấp điện / checked by a qualified person before power-on

## Chưa có dữ liệu / No data

- Mô-men siết / Tightening torque
- Keo khóa ren / Thread locker
- Dụng cụ / Tools

## Khoảng trống đã biết / Known gaps

- `cad/lidar`: LiDAR chưa có trong thiết kế điện HW-B: chưa có dây nguồn, dây dữ liệu và mục QC nguồn / LiDAR is not in the HW-B electrical design: no power or data wiring and no power QC item

Tài liệu sinh tự động từ dữ liệu thiết kế; không thay thế đo điện hay đánh giá an toàn. / Generated from design data; it does not replace electrical measurement or a safety assessment.
