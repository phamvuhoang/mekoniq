# coffee-bar-cell-b-v1 (bố trí B)

Revision bảo thủ của `coffee-bar-cell-v1` cho báo cáo khả thi A1. Sinh cùng `scripts/generate-arm-cell-layout.mts` (`--check` so byte). `accepted:false`, `calibration:not_calibrated`, mọi `basis` là `assumed`.

- Chỉ khác `coffee-bar-cell-v1` ở `id` và `/stations/1/tcp/position`: pose nhả dời dọc trục dụng cụ (nằm ngang) về phía tay máy, tới 25 mm kể từ tâm khay (v1: 22 mm về phía xa tay máy). Độ cao, hướng, khay, bên nhận giả và chính sách giữ nguyên.
- Dời khay không giúp: TCP và trục dụng cụ khai trong hệ trạm, nên khoảng cách link 6 tới khay không đổi khi dời mount.
- Chính sách là `coffee-bar-cell-v1/arm-feasibility-policy-v1.json`; ngưỡng 20 mm không đổi.
- Nằm ngoài gốc portable, nên không đổi pin runtime. `arm-cell-v1`, `coffee-bar-cell-v1` và giao diện `coffee-bar-handoff-v1` không đổi. Muốn chạy bố trí này trong MuJoCo hay trên cell thật thì `giver.placeInStation` của giao diện phải có revision mới; việc đó chờ chủ dự án.
