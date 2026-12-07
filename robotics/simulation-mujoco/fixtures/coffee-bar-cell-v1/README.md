# coffee-bar-cell-v1

Bố trí cell tay máy cho báo cáo khả thi A1 (spec MKQ-ENG-A1-01 §4.2). Sinh bằng `pnpm exec tsx scripts/generate-arm-cell-layout.mts`; `--check` so byte. `accepted:false`, `calibration:not_calibrated`; mọi `basis` là `assumed`, trừ ngưỡng so chu kỳ (`derived`, người dùng chốt 0,15 ngày 06/12/2026 sau năm run `MJ-ARM-PP01`, `chosenAfterData:true`).

| Phần | Lấy từ |
|---|---|
| `arm.baseInMap`, `homeJointsRad` | `armCollisionProfile.baseInMap` của `arm-cell-v1/project.json`; waypoint `home` của `programs.json` |
| Trạm `nozzle-stand` (gắp) | `grasp.pick`, `approachM`, `liftM` của `arm-cell-v1/cell-layout.json`; dung sai ±0.005 m theo mỗi trục, giả định |
| Trạm `handoff` (đặt) | id và digest của `handoff-interface.json`, `mount` của `receiver-standin.json`, `grasp.place` trong hệ trạm |
| Via `high` | FK của waypoint `high` |
| `statics` | `cellSupports` (bệ vòi, khay) cộng các hộp thân của bên nhận giả |
| `motion` | `programs.motion`; chờ kẹp và chờ nhả là `gripSettleTicks` và `releaseSettleTicks` của bộ chương trình MuJoCo |
| `payload` | khối lượng cốc rỗng cộng đồ uống, kích thước cốc |
| `arm-feasibility-policy-v1.json` | bảng giá trị của plan 02 (người dùng giữ 1 rad và 0,02 m), mỗi ngưỡng có lý do; ngưỡng so chu kỳ 0,15 |
