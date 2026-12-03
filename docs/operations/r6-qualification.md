# Qualification R6 (Venue Readiness): bảng case, cách ghi, phần cloud

R6 trả lời bốn câu hỏi cho một mặt bằng và một robot: bàn nào tới được từ bếp (Q1), chỗ hẹp ở đâu và do phần tử nào (Q2), chỗ nào cần đo lại (Q3), 1 robot so với 2 robot trên cùng kịch bản và seed (Q4). Bảng case và gate ở [`scripts/sim-extension-r6.mjs`](../../scripts/sim-extension-r6.mjs): 22 case trong bảy gate; hai gate ngoài `G-SITE1` (khảo sát hiện trường có người ký) và `G-HW-VEN` (robot thật đi trong mặt bằng thật) luôn `blocked_external`. Mọi record `accepted:false`. Chấp nhận chỉ là sidecar `acceptance.json` do người viết.

| Gate | Case | Bằng chứng |
|---|---|---|
| G-VEN1 | VEN01–03 schema, admission, phép chiếu, giới hạn; VEN04 FD01 trên mặt bằng (IR-SIM thật) | `ven-unit`, `ven-irsim` + `venue-mission.json` |
| G-CLR1 | CLR01–04 bề rộng giải tích, năm kết quả, cửa đóng, truy nguồn và cơ sở yếu | `clr-unit` |
| G-RDY1 | RDY01 nội dung báo cáo ba ngôn ngữ; RDY02 in và PDF; RDY03 1 vs 2 robot, lặp lại trùng | `rdy-unit`, `web-unit`, `e2e-print` (PDF), `ven-irsim` + `fleet-comparison.json`, `readiness-report.json` |
| G-IMP1 | IMP01–03 IFC (id, đơn vị, lỗi, nhập lại trùng digest); IMP04 vẽ trên ảnh | `imp-py` (`.venv-spatial`), `imp-source`, `web-unit`, `e2e-sample` |
| G-WEB4 | WEB14 hành trình trên runtime thật; WEB15 3 ngôn ngữ × 390/1024/1440 × axe; WEB16 mẫu offline | `e2e-journey` (launcher IR-SIM, cổng 42455/42456), `e2e-a11y`, `e2e-sample` |
| G-REG7 | REG07 record R5 **cùng tuple** đọc lại sạch; mọi gate R5 `tested` trừ hai gate đã cắt khi đóng R5 (`G-VIO1`, `G-CLOUD3`) | `inputs/r5` qua `scripts/r5-readback.mjs` |
| G-CLOUD4 | CLD07 image x86-64 chấm cùng kết quả với Mac; CLD08 Cloud Run phục vụ đánh giá; CLD09 image không có tool IFC, thân IFC bị từ chối | `not_run` trong record cho tới khi có bằng chứng x86-64 thật và lệnh deploy |

CLD06 (từ R5) không phải case R6. Nó được theo dõi riêng trong status R6, không mở hay đóng G-CLOUD4.

## Ghi record

Tiền điều kiện: cây source và Lab sạch, Lab pin = source commit (`chore: pin source runtime …`), `.venv-irsim`, `.venv-spatial` (`node scripts/bootstrap-portable-simulation.mjs spatial`), không có `__pycache__` dưới các tool root, cổng 4175/4176 và 42455/42456 trống, màn hình mở khóa, `caffeinate -dims`.

```sh
export PATH="$HOME/.nvm/versions/node/v24.22.2/bin:$PATH"
node scripts/record-sim-extension-r6.mjs --plan                                   # bảng suite/gate, không ghi gì
node scripts/record-sim-extension-r6.mjs --out $OUT/r6 --candidate-id r6-candidate-01 --r5-record $OUT/r5   # sau chuỗi R5 cùng tuple
node scripts/r6-readback.mjs $OUT/r6                                               # đọc lại toàn thư mục
LAB_SIMEXT_EVIDENCE_DIR=$OUT/r6 pnpm test:acceptance -- sim-extension              # guard
```

REG07 cần chuỗi đầy đủ ở **một tuple**: Lab regression → IR-SIM → r1 → r1.1 → r2a → r2b → r4 → r5 → r6, mỗi bước exit 0 (driver mẫu: `robot/evidence-archive/r5-handover-e4dadcab/run-final-chain-v10.sh`, thêm bước r6 cuối). Bước `owned-source-ci` dừng stack Supabase `mekoniq-w00-w04` rồi bật lại. Chuỗi R5 cần khoảng 12 GB và vài giờ; đo đĩa trước. Archive thô để ngoài Git (`robot/evidence-archive/r6-chain-<source>/`); trong cây chỉ JSON cấp đầu và `index.json`.

Recorder đặt `LAB_R6_ARTIFACT_DIR` cạnh kết quả từng suite: `suites/ven-irsim/artifacts/{venue-mission,fleet-comparison,readiness-report}.json` và `suites/e2e-print/artifacts/venue-report-{vi,ja,en}.pdf`. Reader niêm phong lại hai tài liệu, kiểm schema báo cáo và ràng buộc với so sánh đội, đọc PDF và đọc lại record R5 lồng. Artifact thiếu thì case là `not_run`. Seal hỏng, tuple khác hoặc `accepted:true` thì case là `failed`.

## Phần cloud (G-CLOUD4)

Từ R6, image runtime có worker IR-SIM 2D (`/opt/venv-irsim` cài theo hash từ `robotics/navigation-2d/requirements.lock`, `MEKONIQ_LAB_IRSIM=1`) để Lab trên web biên dịch và đánh giá mặt bằng trên Cloud Run. Tool nhập IFC (`robotics/venue-import`) không vào image: IFC được nhập trên máy kỹ sư, chỉ JSON mô hình đi lên runtime.

- **CLD07 + CLD09:** workflow [`.github/workflows/r6-cld-native.yml`](../../.github/workflows/r6-cld-native.yml) chạy khi push **nhánh** `r6/cld-native` ở đúng source commit (không phải commit pin Lab). [`scripts/r6-cld-native.sh`](../../scripts/r6-cld-native.sh) dựng image amd64, rồi chạy [`tests/integration/r6-container.test.ts`](../../tests/integration/r6-container.test.ts) với image đó. Test kiểm image không chứa `venue-import` hay `ifcopenshell`, kiểm thân IFC bị từ chối, rồi admit mẫu, compile Serve + mặt bằng và lấy báo cáo. Kết quả ghi vào `container/cld07.json`. Runner không có `.venv-irsim`, nên phép so với Mac làm trên Mac khi nhập artifact: `clearance.digest` trùng, và báo cáo Mac dựng từ cùng clearance với `bundleDigest` của image phải trùng `digest` báo cáo của image. Bản thân `bundleDigest` được phép khác, chỉ ở `robots/*.urdf`: `quat_to_rpy` cho pitch `0.12000000000000001` với libm macOS và `0.12` với glibc. Cặp URDF này đã được ghi nhận trong `robotics/simulation/tests/test_engineering_native_parity.py` (thử arm64 ngày 02/12: mọi file bundle khác trùng byte). Trên Mac, test chạy với image arm64 và tự so ba digest vì có `.venv-irsim`. Nhập artifact (sau khi tải về bằng `gh run download`):

  ```sh
  node scripts/record-r6-cloud.mjs native --candidate $OUT/r6 --artifact <artifact dir> --out <supplement mới>
  LAB_SIMEXT_EVIDENCE_DIR=$OUT/r6 LAB_CLOUD_EVIDENCE_DIR=<supplement> pnpm test:acceptance -- cloud-run
  ```

  Reader [`scripts/r6-cloud.mjs`](../../scripts/r6-cloud.mjs) kiểm checksum theo bảng kê độc lập, tuple, run, image và exit từng bước. Sau đó nó tự biên dịch lại trên Mac để so. Push nhánh có thể tạo bản preview Vercel; chưa kiểm.
- **CLD08:** cần lệnh deploy Cloud Run riêng của người dùng, theo đúng quy trình image CI của [r5-qualification.md](r5-qualification.md#cld06-quy-trình-phát-hành-hiện-hành) (không dựng lại image; ghi đường lùi trước). Từ `r6-candidate-02`, cùng run workflow lưu luôn image đã test vào artifact `r6-image-<sha>-<run>-<attempt>` (`image.tar` + `handoff.json`, `scripts/save-r4-native-image.sh`). `imageId` trong handoff phải bằng `image.json` của artifact bằng chứng. Run của `r6-candidate-01` (`46995328470`) không có artifact này, nên image của nó không deploy được. Sau deploy: `MEKONIQ_LAB_ACCESS_KEY=… node scripts/record-r6-cloud.mjs execute --candidate $OUT/r6 --native <supplement native> --endpoint https://mekoniq-lab-runtime-ojykcqdkja-as.a.run.app --origin https://lab.mekoniq.app --release-approved --out <supplement mới>`. Producer đọc lại deployment bằng gcloud/docker, rồi chạy health (phải có `venue_readiness_v1` và `irsim_2d`), admit, compile và report mẫu. Báo cáo cloud phải trùng `digest` báo cáo của image CI. Guard: thêm `LAB_R6_EXPECT_CLD08=1`.

Thử cục bộ (Docker arm64):

```sh
deploy/lab-runtime/build.sh mekoniq-lab-runtime:r6-local --platform linux/arm64
LAB_CONTAINER_IMAGE=mekoniq-lab-runtime:r6-local pnpm test:integration -- tests/integration/r6-container.test.ts
```
