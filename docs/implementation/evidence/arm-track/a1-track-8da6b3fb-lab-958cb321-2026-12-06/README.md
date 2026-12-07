# Record tuyến A1: source `8da6b3fb`, Lab `958cb321` (06/12/2026)

Record tuyến `--track arm --stage a1` của fixture `coffee-bar-cell-v1` và chính sách `coffee-bar-cell-policy` (khoảng hở 20 mm, ngưỡng IK 1 rad, ngưỡng chu kỳ 0,15). Record được ghi theo lệnh của người dùng, làm **mốc trước khi đo** khay, pose bàn giao và đường bao link 6. `accepted:false`. Record tuyến không bao giờ được ký. Trạng thái và danh sách số đo cần lấy: [status-a1.md](../../../arm-track/status-a1.md).

Record nằm ngoài Git. Thư mục này chỉ là chỉ mục.

| Mục | Giá trị |
|---|---|
| Archive (4,0 GB) | `robot/evidence-archive/arm-a1-track-8da6b3fb/` |
| `qualification.json` | SHA-256 `e6e93e266975549066367311edd956774fdf95d49642f33c50265f38957ca3ab` |
| `sentinels.json` | SHA-256 `7a9d2333cfe0ab29c9d42970a182d18b5d6611c1c1b1b929f59b38e094ff73c3`, nền tảng `darwin-arm64` |
| Log recorder | `robot/evidence-archive/arm-a1-track-8da6b3fb.log`, SHA-256 `6cafc646a3f5e919fc58f7977e6bc33fb449caf8c733310df5b6b7d294966a1d` |
| Log reader | `robot/evidence-archive/arm-a1-track-8da6b3fb.verify.log` (`{"problems":[]}`), SHA-256 `6f13b514531ecb546633079c271bdb3ef893ae3c0063b14e6e27e8288a229dc3` |
| Baseline | `a0-candidate-01` từ `robot/evidence-archive/a0-chain-1386e5c5/a0-candidate-01`. Bản chép trong record là `inputs/release/qualification.json`, SHA-256 `df1121389f18348ec79bf839f1ae9b628b829f4611373d0bdc88e2c8cfa322a9`. Record A0 không đổi trước và sau lần ghi. |

## Tuple đã chạy

- Source `8da6b3fbf9a56c6db940ecb2957d113f14c4d18e`, không dirty.
- Lab `958cb321dc3079ed19be4f7a7ac962f7e7a33fde`, không dirty. Pin trỏ về source `8da6b3fb`, artifact `ada08302…`, schema `7a8e6f9b…`.
- Portable tools `842b2f4b…`, native tools `e2d672e8…`, Node v24.22.2, darwin-arm64.
- `identityStable: true`.

Lệnh ghi:

```sh
node scripts/track-record.mjs record --track arm --stage a1 --release-record <a0-candidate-01> --out <archive> \
  --suites kin-unit,kin-oracle,kin-py,fea-unit,fea-gateway,web-unit-a1,e2e-arm-cell-journey,e2e-arm-cell-i18n,e2e-arm-cell-sample
node scripts/track-record.mjs verify <archive>
```

Cả hai lệnh exit 0, không có vấn đề nào.

## 14 suite (đều exit 0, 0 hỏng, 0 bỏ qua)

| Suite | Kết quả | Vai trò trong record |
|---|---|---|
| `kin-unit` | 34/34 | Bảng A1 (KIN02, KIN04) |
| `kin-oracle` | 32/32 | Bảng A1 (KIN01–KIN04) |
| `kin-py` | 3/3 | Bảng A1 (KIN01) |
| `fea-unit` | 64/64 | Bảng A1 (FEA01–FEA05) |
| `fea-gateway` | 11/11 | Bảng A1 (FEA03) |
| `web-unit-a1` | 28/28 | Bảng A1 (FEA05) |
| `e2e-arm-cell-journey` | 1/1 | Bảng A1 (WEB20), MuJoCo thật, có so với run |
| `e2e-arm-cell-i18n` | 10/10 | Bảng A1 (WEB21) |
| `e2e-arm-cell-sample` | 4/4 | Bảng A1 (FEA05, WEB22) |
| `cell-contracts` | 49/49 | G-JOINT1 (JNT01) |
| `cell-runtime` | 19/19 | G-JOINT1 (JNT01), MuJoCo |
| `joint` | 3/3 | G-JOINT1 (JNT02), MuJoCo; sinh artifact của ba canh `joint.*` |
| `hif-unit` | 87/87 | G-JOINT1 (JNT03, JNT04) |
| `ars-gateway` | 7/7 | **Không thuộc case hay gate nào.** Chỉ sinh `serve-mock.json`, artifact của hai canh tuyến serve `serve.mock.fd01Served` và `serve.mock.fd01EndTick` |

## Năm canh được so (record tuyến tay máy chỉ so canh của tuyến khác)

| Canh | Baseline | Record | Luật |
|---|---|---|---|
| `serve.mock.fd01Served` | 1 | 1 | bằng |
| `serve.mock.fd01EndTick` | 1695 | 1695 | bằng |
| `joint.served` | 2 | 2 | bằng |
| `joint.handoffsPassed` | 2 | 2 | bằng |
| `joint.endTick` | 10844 | 10844 | ±1 tick |

Không có hàng lệch. Listing là `scripts/track-sentinels.json`, SHA-256 `75105743…`. Bốn canh `arm.*` của chính tuyến này không được so.

## Gate và case

| Gate | Trạng thái | Case |
|---|---|---|
| G-KIN1 | `tested` | KIN01–KIN04 `tested` |
| G-FEA1 | **`failed`** | FEA01, FEA02, FEA04, FEA05 `tested`; **FEA03 `failed`** |
| G-WEB6 | `tested` | WEB20–WEB22 `tested` |
| G-CLOUD6 | `not_run` | CLD12 chờ lệnh push, CLD13 chờ lệnh deploy |
| G-JOINT1 | `tested` | JNT01–JNT04 `tested` |

`accepted: false`, `acceptedBy: null`, `acceptedAt: null`.

Bằng chứng A1 trong record (`a1/`):
- Oracle động học: đạt (KIN01, KIN02).
- **FEA03 `failed`** với `A1_STATION_NOT_REACHABLE:handoff:needs_measurement`. Lý do duy nhất là `CLEARANCE_LOW` trên đoạn `3/handoff/approach → 3/handoff`, cặp `link-6:tray`, 0,013703 m so với ngưỡng 0,02 m.
- Trạm `nozzle-stand`: `reachable`.
- **FEA04 `tested`**: báo cáo tái sinh trùng byte, đầu vào là fixture đã commit, trạm giao đủ 8/8 góc.
- Run MuJoCo thật `dc51cb82-0b0d-4704-b84a-c46612e29b67`:
  - source `8da6b3fb` sạch, `mujoco_arm`, `completed`, 4/4 việc;
  - chu kỳ 645/645 tick so với 553 dự đoán, chênh −14,26 %, trong ngưỡng 0,15.
