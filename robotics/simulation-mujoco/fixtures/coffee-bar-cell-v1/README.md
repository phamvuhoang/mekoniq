# coffee-bar-cell-v1

Bố trí cell tay máy cho báo cáo khả thi A1 (spec MKQ-ENG-A1-01 §4.2). Sinh bằng `pnpm exec tsx scripts/generate-arm-cell-layout.mts`; `--check` so byte. `accepted:false`, `calibration:not_calibrated`; mọi `basis` là `assumed`.

| Phần | Lấy từ |
|---|---|
| `arm.baseInMap`, `homeJointsRad` | `armCollisionProfile.baseInMap` của `arm-cell-v1/project.json`; waypoint `home` của `programs.json` |
| Trạm `nozzle-stand` (gắp) | `grasp.pick`, `approachM`, `liftM` của `arm-cell-v1/cell-layout.json`; dung sai ±0.005 m theo mỗi trục, giả định |
| Trạm `handoff` (đặt) | id và digest của `handoff-interface.json`, `mount` của `receiver-standin.json`, `grasp.place` trong hệ trạm |
| Via `high` | FK của waypoint `high` |
| `statics` | `cellSupports` (bệ vòi, khay) cộng các hộp thân của bên nhận giả |
| `motion` | `programs.motion`; chờ kẹp và chờ nhả là `gripSettleTicks` và `releaseSettleTicks` của bộ chương trình MuJoCo |
| `payload` | khối lượng cốc rỗng cộng đồ uống, kích thước cốc |
| `arm-feasibility-policy-v1.json` | bảng giá trị đề xuất của plan 02, mỗi ngưỡng có lý do; chờ người dùng chốt |
