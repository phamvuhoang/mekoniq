Tài liệu sinh tự động từ dữ liệu thiết kế; không thay thế đo điện hay đánh giá an toàn. / Generated from design data; it does not replace electrical measurement or a safety assessment.

# Checklist QC cuối dây chuyền / End-of-line QC — qc-serve-hw-b-v1

| Nhóm / Group | Mục / Item | Đo / Measure | Giới hạn / Limits | Nguồn giới hạn / Limit source | Trạng thái / Status |
|---|---|---|---|---|---|
| 1 | `identity/battery` Ghi serial và firmware của battery / Record the serial number and firmware of battery | pass_fail | — … — | missing | open |
| 1 | `identity/bumper-front-sw` Ghi serial và firmware của bumper-front-sw / Record the serial number and firmware of bumper-front-sw | pass_fail | — … — | missing | open |
| 1 | `identity/bumper-left-sw` Ghi serial và firmware của bumper-left-sw / Record the serial number and firmware of bumper-left-sw | pass_fail | — … — | missing | open |
| 1 | `identity/bumper-right-sw` Ghi serial và firmware của bumper-right-sw / Record the serial number and firmware of bumper-right-sw | pass_fail | — … — | missing | open |
| 1 | `identity/buzzer` Ghi serial và firmware của buzzer / Record the serial number and firmware of buzzer | pass_fail | — … — | missing | open |
| 1 | `identity/charger-sn` Ghi serial và firmware của charger-sn / Record the serial number and firmware of charger-sn | pass_fail | — … — | missing | open |
| 1 | `identity/cliff-left-sn` Ghi serial và firmware của cliff-left-sn / Record the serial number and firmware of cliff-left-sn | pass_fail | — … — | missing | open |
| 1 | `identity/cliff-right-sn` Ghi serial và firmware của cliff-right-sn / Record the serial number and firmware of cliff-right-sn | pass_fail | — … — | missing | open |
| 1 | `identity/contactor` Ghi serial và firmware của contactor / Record the serial number and firmware of contactor | pass_fail | — … — | missing | open |
| 1 | `identity/controller` Ghi serial và firmware của controller / Record the serial number and firmware of controller | pass_fail | — … — | missing | open |
| 1 | `identity/cover-sw` Ghi serial và firmware của cover-sw / Record the serial number and firmware of cover-sw | pass_fail | — … — | missing | open |
| 1 | `identity/dock-sn` Ghi serial và firmware của dock-sn / Record the serial number and firmware of dock-sn | pass_fail | — … — | missing | open |
| 1 | `identity/drive` Ghi serial và firmware của drive / Record the serial number and firmware of drive | pass_fail | — … — | missing | open |
| 1 | `identity/estop-button` Ghi serial và firmware của estop-button / Record the serial number and firmware of estop-button | pass_fail | — … — | missing | open |
| 1 | `identity/fuse-drive` Ghi serial và firmware của fuse-drive / Record the serial number and firmware of fuse-drive | pass_fail | — … — | missing | open |
| 1 | `identity/fuse-logic` Ghi serial và firmware của fuse-logic / Record the serial number and firmware of fuse-logic | pass_fail | — … — | missing | open |
| 1 | `identity/hub-left` Ghi serial và firmware của hub-left / Record the serial number and firmware of hub-left | pass_fail | — … — | missing | open |
| 1 | `identity/hub-right` Ghi serial và firmware của hub-right / Record the serial number and firmware of hub-right | pass_fail | — … — | missing | open |
| 1 | `identity/io-module` Ghi serial và firmware của io-module / Record the serial number and firmware of io-module | pass_fail | — … — | missing | open |
| 1 | `identity/lamp` Ghi serial và firmware của lamp / Record the serial number and firmware of lamp | pass_fail | — … — | missing | open |
| 1 | `identity/safety-relay` Ghi serial và firmware của safety-relay / Record the serial number and firmware of safety-relay | pass_fail | — … — | missing | open |
| 2 | `harness/continuity/bus/can0/CAN_H:controller.CAN/CANH~drive.J5/1` Thông mạch controller.CAN/CANH → drive.J5/1 / Continuity controller.CAN/CANH → drive.J5/1 | pass_fail | — … — | missing | open |
| 2 | `harness/continuity/bus/can0/CAN_H:drive.J5/1~io-module.CAN/CANH` Thông mạch drive.J5/1 → io-module.CAN/CANH / Continuity drive.J5/1 → io-module.CAN/CANH | pass_fail | — … — | missing | open |
| 2 | `harness/continuity/bus/can0/CAN_L:controller.CAN/CANL~drive.J5/3` Thông mạch controller.CAN/CANL → drive.J5/3 / Continuity controller.CAN/CANL → drive.J5/3 | pass_fail | — … — | missing | open |
| 2 | `harness/continuity/bus/can0/CAN_L:drive.J5/3~io-module.CAN/CANL` Thông mạch drive.J5/3 → io-module.CAN/CANL / Continuity drive.J5/3 → io-module.CAN/CANL | pass_fail | — … — | missing | open |
| 2 | `harness/continuity/pwr/rail-24v:battery.OUT/POS~fuse-drive.F/IN` Thông mạch battery.OUT/POS → fuse-drive.F/IN / Continuity battery.OUT/POS → fuse-drive.F/IN | pass_fail | — … — | missing | open |
| 2 | `harness/continuity/pwr/rail-24v:battery.OUT/POS~fuse-logic.F/IN` Thông mạch battery.OUT/POS → fuse-logic.F/IN / Continuity battery.OUT/POS → fuse-logic.F/IN | pass_fail | — … — | missing | open |
| 2 | `harness/continuity/pwr/rail-24v:charger-sn.C/BN~fuse-logic.F/OUT` Thông mạch charger-sn.C/BN → fuse-logic.F/OUT / Continuity charger-sn.C/BN → fuse-logic.F/OUT | pass_fail | — … — | missing | open |
| 2 | `harness/continuity/pwr/rail-24v:cliff-left-sn.C/BN~fuse-logic.F/OUT` Thông mạch cliff-left-sn.C/BN → fuse-logic.F/OUT / Continuity cliff-left-sn.C/BN → fuse-logic.F/OUT | pass_fail | — … — | missing | open |
| 2 | `harness/continuity/pwr/rail-24v:cliff-right-sn.C/BN~fuse-logic.F/OUT` Thông mạch cliff-right-sn.C/BN → fuse-logic.F/OUT / Continuity cliff-right-sn.C/BN → fuse-logic.F/OUT | pass_fail | — … — | missing | open |
| 2 | `harness/continuity/pwr/rail-24v:contactor.C/A1~fuse-logic.F/OUT` Thông mạch contactor.C/A1 → fuse-logic.F/OUT / Continuity contactor.C/A1 → fuse-logic.F/OUT | pass_fail | — … — | missing | open |
| 2 | `harness/continuity/pwr/rail-24v:controller.PWR/VIN~fuse-logic.F/OUT` Thông mạch controller.PWR/VIN → fuse-logic.F/OUT / Continuity controller.PWR/VIN → fuse-logic.F/OUT | pass_fail | — … — | missing | open |
| 2 | `harness/continuity/pwr/rail-24v:dock-sn.C/BN~fuse-logic.F/OUT` Thông mạch dock-sn.C/BN → fuse-logic.F/OUT / Continuity dock-sn.C/BN → fuse-logic.F/OUT | pass_fail | — … — | missing | open |
| 2 | `harness/continuity/pwr/rail-24v:drive.PWR-L/1~fuse-drive.F/OUT` Thông mạch drive.PWR-L/1 → fuse-drive.F/OUT / Continuity drive.PWR-L/1 → fuse-drive.F/OUT | pass_fail | — … — | missing | open |
| 2 | `harness/continuity/pwr/rail-24v:fuse-logic.F/OUT~io-module.PWR/VIN` Thông mạch fuse-logic.F/OUT → io-module.PWR/VIN / Continuity fuse-logic.F/OUT → io-module.PWR/VIN | pass_fail | — … — | missing | open |
| 2 | `harness/continuity/pwr/rail-24v:fuse-logic.F/OUT~safety-relay.C/A1` Thông mạch fuse-logic.F/OUT → safety-relay.C/A1 / Continuity fuse-logic.F/OUT → safety-relay.C/A1 | pass_fail | — … — | missing | open |
| 2 | `harness/continuity/ret/rail-24v:battery.OUT/NEG~charger-sn.C/BU` Thông mạch battery.OUT/NEG → charger-sn.C/BU / Continuity battery.OUT/NEG → charger-sn.C/BU | pass_fail | — … — | missing | open |
| 2 | `harness/continuity/ret/rail-24v:battery.OUT/NEG~cliff-left-sn.C/BU` Thông mạch battery.OUT/NEG → cliff-left-sn.C/BU / Continuity battery.OUT/NEG → cliff-left-sn.C/BU | pass_fail | — … — | missing | open |
| 2 | `harness/continuity/ret/rail-24v:battery.OUT/NEG~cliff-right-sn.C/BU` Thông mạch battery.OUT/NEG → cliff-right-sn.C/BU / Continuity battery.OUT/NEG → cliff-right-sn.C/BU | pass_fail | — … — | missing | open |
| 2 | `harness/continuity/ret/rail-24v:battery.OUT/NEG~contactor.C/A2` Thông mạch battery.OUT/NEG → contactor.C/A2 / Continuity battery.OUT/NEG → contactor.C/A2 | pass_fail | — … — | missing | open |
| 2 | `harness/continuity/ret/rail-24v:battery.OUT/NEG~controller.PWR/GND` Thông mạch battery.OUT/NEG → controller.PWR/GND / Continuity battery.OUT/NEG → controller.PWR/GND | pass_fail | — … — | missing | open |
| 2 | `harness/continuity/ret/rail-24v:battery.OUT/NEG~dock-sn.C/BU` Thông mạch battery.OUT/NEG → dock-sn.C/BU / Continuity battery.OUT/NEG → dock-sn.C/BU | pass_fail | — … — | missing | open |
| 2 | `harness/continuity/ret/rail-24v:battery.OUT/NEG~drive.PWR-L/2` Thông mạch battery.OUT/NEG → drive.PWR-L/2 / Continuity battery.OUT/NEG → drive.PWR-L/2 | pass_fail | — … — | missing | open |
| 2 | `harness/continuity/ret/rail-24v:battery.OUT/NEG~io-module.PWR/GND` Thông mạch battery.OUT/NEG → io-module.PWR/GND / Continuity battery.OUT/NEG → io-module.PWR/GND | pass_fail | — … — | missing | open |
| 2 | `harness/continuity/ret/rail-24v:battery.OUT/NEG~safety-relay.C/A2` Thông mạch battery.OUT/NEG → safety-relay.C/A2 / Continuity battery.OUT/NEG → safety-relay.C/A2 | pass_fail | — … — | missing | open |
| 2 | `harness/continuity/sig/brake-release:drive.J3/3~drive.J3/3` Thông mạch drive.J3/3 → drive.J3/3 / Continuity drive.J3/3 → drive.J3/3 | pass_fail | — … — | missing | open |
| 2 | `harness/continuity/sig/bumper-front:bumper-front-sw.C/1~io-module.IO/DI0` Thông mạch bumper-front-sw.C/1 → io-module.IO/DI0 / Continuity bumper-front-sw.C/1 → io-module.IO/DI0 | pass_fail | — … — | missing | open |
| 2 | `harness/continuity/sig/bumper-left:bumper-left-sw.C/1~io-module.IO/DI1` Thông mạch bumper-left-sw.C/1 → io-module.IO/DI1 / Continuity bumper-left-sw.C/1 → io-module.IO/DI1 | pass_fail | — … — | missing | open |
| 2 | `harness/continuity/sig/bumper-right:bumper-right-sw.C/1~io-module.IO/DI10` Thông mạch bumper-right-sw.C/1 → io-module.IO/DI10 / Continuity bumper-right-sw.C/1 → io-module.IO/DI10 | pass_fail | — … — | missing | open |
| 2 | `harness/continuity/sig/buzzer:buzzer.C/1~io-module.IO/DO0` Thông mạch buzzer.C/1 → io-module.IO/DO0 / Continuity buzzer.C/1 → io-module.IO/DO0 | pass_fail | — … — | missing | open |
| 2 | `harness/continuity/sig/charger-present:charger-sn.C/BK~io-module.IO/DI11` Thông mạch charger-sn.C/BK → io-module.IO/DI11 / Continuity charger-sn.C/BK → io-module.IO/DI11 | pass_fail | — … — | missing | open |
| 2 | `harness/continuity/sig/cliff-left:cliff-left-sn.C/BK~io-module.IO/DI12` Thông mạch cliff-left-sn.C/BK → io-module.IO/DI12 / Continuity cliff-left-sn.C/BK → io-module.IO/DI12 | pass_fail | — … — | missing | open |
| 2 | `harness/continuity/sig/cliff-right:cliff-right-sn.C/BK~io-module.IO/DI13` Thông mạch cliff-right-sn.C/BK → io-module.IO/DI13 / Continuity cliff-right-sn.C/BK → io-module.IO/DI13 | pass_fail | — … — | missing | open |
| 2 | `harness/continuity/sig/cover-switch:cover-sw.C/1~io-module.IO/DI14` Thông mạch cover-sw.C/1 → io-module.IO/DI14 / Continuity cover-sw.C/1 → io-module.IO/DI14 | pass_fail | — … — | missing | open |
| 2 | `harness/continuity/sig/dock-detect:dock-sn.C/BK~io-module.IO/DI15` Thông mạch dock-sn.C/BK → io-module.IO/DI15 / Continuity dock-sn.C/BK → io-module.IO/DI15 | pass_fail | — … — | missing | open |
| 2 | `harness/continuity/sig/estop-status:io-module.IO/DI2~safety-relay.C/S33` Thông mạch io-module.IO/DI2 → safety-relay.C/S33 / Continuity io-module.IO/DI2 → safety-relay.C/S33 | pass_fail | — … — | missing | open |
| 2 | `harness/continuity/sig/lamp-status:io-module.IO/DO1~lamp.C/1` Thông mạch io-module.IO/DO1 → lamp.C/1 / Continuity io-module.IO/DO1 → lamp.C/1 | pass_fail | — … — | missing | open |
| 2 | `harness/continuity/sigret/drive.J3/1:drive.J3/1~drive.J3/1` Thông mạch drive.J3/1 → drive.J3/1 / Continuity drive.J3/1 → drive.J3/1 | pass_fail | — … — | missing | open |
| 2 | `harness/continuity/sigret/io-module.IO/COM:bumper-front-sw.C/2~io-module.IO/COM` Thông mạch bumper-front-sw.C/2 → io-module.IO/COM / Continuity bumper-front-sw.C/2 → io-module.IO/COM | pass_fail | — … — | missing | open |
| 2 | `harness/continuity/sigret/io-module.IO/COM:bumper-left-sw.C/2~io-module.IO/COM` Thông mạch bumper-left-sw.C/2 → io-module.IO/COM / Continuity bumper-left-sw.C/2 → io-module.IO/COM | pass_fail | — … — | missing | open |
| 2 | `harness/continuity/sigret/io-module.IO/COM:bumper-right-sw.C/2~io-module.IO/COM` Thông mạch bumper-right-sw.C/2 → io-module.IO/COM / Continuity bumper-right-sw.C/2 → io-module.IO/COM | pass_fail | — … — | missing | open |
| 2 | `harness/continuity/sigret/io-module.IO/COM:buzzer.C/2~io-module.IO/COM` Thông mạch buzzer.C/2 → io-module.IO/COM / Continuity buzzer.C/2 → io-module.IO/COM | pass_fail | — … — | missing | open |
| 2 | `harness/continuity/sigret/io-module.IO/COM:cover-sw.C/2~io-module.IO/COM` Thông mạch cover-sw.C/2 → io-module.IO/COM / Continuity cover-sw.C/2 → io-module.IO/COM | pass_fail | — … — | missing | open |
| 2 | `harness/continuity/sigret/io-module.IO/COM:io-module.IO/COM~lamp.C/2` Thông mạch io-module.IO/COM → lamp.C/2 / Continuity io-module.IO/COM → lamp.C/2 | pass_fail | — … — | missing | open |
| 2 | `harness/continuity/sigret/io-module.IO/COM:io-module.IO/COM~safety-relay.C/S34` Thông mạch io-module.IO/COM → safety-relay.C/S34 / Continuity io-module.IO/COM → safety-relay.C/S34 | pass_fail | — … — | missing | open |
| 2 | `harness/fuse/fuse-drive` Cầu chì fuse-drive đúng định mức 20 A của thiết kế / Fuse fuse-drive matches the design rating of 20 A | pass_fail | — … — | missing | open |
| 2 | `harness/fuse/fuse-logic` Cầu chì fuse-logic đúng định mức 5 A của thiết kế / Fuse fuse-logic matches the design rating of 5 A | pass_fail | — … — | missing | open |
| 3 | `power/rail-24v/voltage` Điện áp thanh rail-24v khi cấp điện lần đầu / Voltage of rail-24v at first power-on (nominal 24 V; ratings: battery 22–29 V, drive 20–48 V, contactor 18–30 V, controller 9–36 V, io-module 18–30 V, safety-relay 18–30 V, cliff-left-sn 10–30 V, cliff-right-sn 10–30 V, dock-sn 10–30 V, charger-sn 10–30 V) | value [V] | — … — | missing | open |
| 4 | `safety/emergency` Chức năng dừng emergency: do người có chuyên môn thử và ký / Stop function emergency: tested and signed by a qualified person (G-SAFE1) | pass_fail | — … — | missing | blocked_external ⚠ |
| 4 | `safety/normal` Chức năng dừng normal: do người có chuyên môn thử và ký / Stop function normal: tested and signed by a qualified person (G-SAFE1) | pass_fail | — … — | missing | blocked_external ⚠ |
| 4 | `safety/protective` Chức năng dừng protective: do người có chuyên môn thử và ký / Stop function protective: tested and signed by a qualified person (G-SAFE1) | pass_fail | — … — | missing | blocked_external ⚠ |
| 4 | `safety/signal/estop-chain` Tín hiệu an toàn estop-chain: do người có chuyên môn kiểm và ký / Safety signal estop-chain: checked and signed by a qualified person (G-SAFE1) | pass_fail | — … — | missing | blocked_external ⚠ |
| 4 | `safety/signal/sto-left` Tín hiệu an toàn sto-left: do người có chuyên môn kiểm và ký / Safety signal sto-left: checked and signed by a qualified person (G-SAFE1) | pass_fail | — … — | missing | blocked_external ⚠ |
| 4 | `safety/signal/sto-right` Tín hiệu an toàn sto-right: do người có chuyên môn kiểm và ký / Safety signal sto-right: checked and signed by a qualified person (G-SAFE1) | pass_fail | — … — | missing | blocked_external ⚠ |
| 5 | `drive/amr-1/wheel-left/direction` Chiều quay của amr-1/wheel-left đúng với lệnh / amr-1/wheel-left turns in the commanded direction | pass_fail | — … — | missing | open |
| 5 | `drive/amr-1/wheel-left/encoder-sign` Dấu encoder của amr-1/wheel-left đúng chiều quay / amr-1/wheel-left encoder sign matches the rotation | pass_fail | — … — | missing | open |
| 5 | `drive/amr-1/wheel-right/direction` Chiều quay của amr-1/wheel-right đúng với lệnh / amr-1/wheel-right turns in the commanded direction | pass_fail | — … — | missing | open |
| 5 | `drive/amr-1/wheel-right/encoder-sign` Dấu encoder của amr-1/wheel-right đúng chiều quay / amr-1/wheel-right encoder sign matches the rotation | pass_fail | — … — | missing | open |
| 6 | `calibration/track-width` Bề rộng vết bánh đo từ bài quay tại chỗ / Track width from the rotation run | value [m] | — … — | missing | open |
| 6 | `calibration/wheel-radius` Bán kính bánh đo từ bài chạy thẳng / Wheel radius from the straight-line run | value [m] | — … — | missing | open |
| 7 | `sensor/brake-release` Tín hiệu brake-release (brake_release) đổi trạng thái đúng / Signal brake-release (brake_release) changes state correctly | pass_fail | — … — | missing | open |
| 7 | `sensor/bumper-front` Tín hiệu bumper-front (bumper) đổi trạng thái đúng / Signal bumper-front (bumper) changes state correctly | pass_fail | — … — | missing | open |
| 7 | `sensor/bumper-left` Tín hiệu bumper-left (bumper) đổi trạng thái đúng / Signal bumper-left (bumper) changes state correctly | pass_fail | — … — | missing | open |
| 7 | `sensor/bumper-right` Tín hiệu bumper-right (bumper) đổi trạng thái đúng / Signal bumper-right (bumper) changes state correctly | pass_fail | — … — | missing | open |
| 7 | `sensor/buzzer` Tín hiệu buzzer (buzzer) đổi trạng thái đúng / Signal buzzer (buzzer) changes state correctly | pass_fail | — … — | missing | open |
| 7 | `sensor/charger-present` Tín hiệu charger-present (charger_present) đổi trạng thái đúng / Signal charger-present (charger_present) changes state correctly | pass_fail | — … — | missing | open |
| 7 | `sensor/cliff-left` Tín hiệu cliff-left (cliff) đổi trạng thái đúng / Signal cliff-left (cliff) changes state correctly | pass_fail | — … — | missing | open |
| 7 | `sensor/cliff-right` Tín hiệu cliff-right (cliff) đổi trạng thái đúng / Signal cliff-right (cliff) changes state correctly | pass_fail | — … — | missing | open |
| 7 | `sensor/cover-switch` Tín hiệu cover-switch (cover_switch) đổi trạng thái đúng / Signal cover-switch (cover_switch) changes state correctly | pass_fail | — … — | missing | open |
| 7 | `sensor/dock-detect` Tín hiệu dock-detect (dock_detect) đổi trạng thái đúng / Signal dock-detect (dock_detect) changes state correctly | pass_fail | — … — | missing | open |
| 7 | `sensor/estop-status` Tín hiệu estop-status (estop_status) đổi trạng thái đúng / Signal estop-status (estop_status) changes state correctly | pass_fail | — … — | missing | open |
| 7 | `sensor/lamp-status` Tín hiệu lamp-status (lamp) đổi trạng thái đúng / Signal lamp-status (lamp) changes state correctly | pass_fail | — … — | missing | open |
| 8 | `battery/state-of-health` Tình trạng pin / Battery state of health | value [%] | — … — | missing | open |
| 9 | `functional/test-course` Chạy đường thử với tải định mức, có dừng trước vật cản / Test course at rated payload, including an obstacle stop | pass_fail | — … — | missing | open |
| 10 | `burn-in/4h` Chạy tải 4 giờ; ghi nhiệt độ lớn nhất và số lỗi / Four-hour loaded burn-in; log maximum temperatures and fault count | pass_fail | — … — | missing | open |
| 11 | `release/sign-off` Mọi mục bắt buộc đạt, sai khác đã ký, người xuất xưởng ký / Every required item passed, deviations signed, released by a named person | pass_fail | — … — | missing | open |

Tài liệu sinh tự động từ dữ liệu thiết kế; không thay thế đo điện hay đánh giá an toàn. / Generated from design data; it does not replace electrical measurement or a safety assessment.
