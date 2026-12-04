# cad-intake — công cụ đo STEP (S-CAD)

Đọc một file STEP và in số đo: số solid, kích thước bao, thể tích, diện tích, trọng tâm, quán tính ở mật độ đơn vị, và các lỗ trụ. Sản phẩm so những số này với lời khai trong manifest (`manufacturing/cad-import.ts`).

Công cụ của kỹ sư: không nằm trong closure portable, không trong image runtime, không chạy script CAD nào.

```sh
node scripts/bootstrap-portable-simulation.mjs cad        # .venv-cad từ requirements.lock (có hash)
node scripts/lab-manufacturing.mjs measure --step <file.step> --out <đo.json>   # đường dùng thật: có trần cỡ file, trần thời gian, thêm hash và seal
(cd robotics/cad-intake && ../../.venv-cad/bin/python -B -E -s -m cad_intake measure --step <đường dẫn tuyệt đối>)   # một dòng JSON, không ghi file
(cd robotics/cad-intake && PYTHONDONTWRITEBYTECODE=1 ../../.venv-cad/bin/python -B -E -s -m pytest -p no:cacheprovider tests -q)
```

Exit 0: số đo. Exit 1: `refused` (`CAD_STEP_UNREADABLE`, `CAD_STEP_NO_SOLID`). Exit 2: `blocked` (`CAD_IMPORT_FAILED`) hoặc sai cách dùng.

## Lỗ

Một lỗ là các mặt trụ **lõm** cùng đường trục và cùng bán kính, ghép lại đủ một vòng. Trụ nổi không được xét. Mặt trụ lõm không đủ vòng (rãnh, góc bo trong) nằm ở `partialCylinders`. Hai đoạn đồng trục có khoảng hở giữa chúng (hai thành của một hộp) là hai lỗ.

## Giới hạn

- Số đo **không** độc lập với nhân hình học: CadQuery ghi STEP bằng OpenCASCADE và công cụ này đọc bằng OpenCASCADE. Một lỗi của nhân có thể lọt qua cả hai; phép kiểm ngoài nhân là gate ngoài `G-CIN-EXT`.
- Độ phủ góc của một mặt trụ lấy từ hộp bao uv của mặt đó: một mặt trụ bị khoét cửa sổ ở giữa vẫn tính là phủ đoạn đó. Góc của các mặt chỉ cộng với nhau ở cùng một độ cao, nhưng khi công cụ vẽ đã **gộp** chúng thành một mặt hình chữ L hoặc bậc thang thì cả mặt tính theo hộp uv: lỗ nông nối tiếp một rãnh có thể báo `lengthMm` bằng cả chiều dài mặt (`lengthMm` không được đem so), và hai nửa vòng lệch độ cao mà bị gộp thành một mặt có thể thành một lỗ.
- `measure` chỉ ghi bản đo khi trình thông dịch đúng cặp `cadquery`, `cadquery-ocp` mà `requirements.lock` ghim (`CAD_TOOL_LOCK_MISMATCH`). Nó không kiểm các gói khác của venv.
- File STEP là dữ liệu không tin cậy. Trần cỡ file và trần thời gian nằm ở lệnh `measure` của Node, không ở công cụ này.

`requirements.lock` sinh bằng `uv pip compile requirements.in --python-version 3.11 --universal --generate-hashes -o requirements.lock`. `cadquery` 2.8.0 đòi `cadquery-ocp<8.0,>=7.9.3.1`.
