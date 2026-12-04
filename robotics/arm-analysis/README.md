# arm-analysis — oracle động học và động lực học (A1)

So ba phía trên cell tay máy của `xarm6-g2-v1`: MuJoCo (đúng MJCF mà `robotics/simulation-mujoco/mujoco_worker/compile.py` sinh ra), Pinocchio (model dựng từ `component.json` và `physics.json`, không dùng chung dòng nào với `compile.py`), và TypeScript của runtime (FK theo chuỗi của hãng, FK theo bảng D-H, mô-men trọng lực tĩnh). Đầu ra có 18 hàng. Mọi đại lượng so ở 1e-9, trừ bảng D-H, vì nó không phải chuỗi khớp của hãng: vị trí ở 1e-5 m (`fkTolM`), hướng của flange (`flangeRotationDh`, rad) ở 2e-5 vì file của hãng ghi bốn góc vuông là 1,5708 thay vì π/2. TCP cùng hướng với flange nên không có hàng riêng.

Công cụ của kỹ sư: không nằm trong closure portable, không trong image runtime.

```sh
node scripts/bootstrap-portable-simulation.mjs armkin      # .venv-armkin từ requirements.lock (có hash)
node scripts/lab-arm.mjs oracle --out <thư mục>            # 0 đạt, 1 lệch, 2 blocked
node scripts/lab-arm.mjs oracle --out <thư mục> --mutate armature|axis|payload   # phép thử âm: làm hỏng phía Pinocchio, luôn exit 1
node scripts/lab-arm.mjs verify --oracle <thư mục>         # 0 chỉ khi đầu ra đạt và còn khớp byte hiện tại (cần .venv-mujoco để biên dịch lại)
(cd robotics/arm-analysis && PYTHONDONTWRITEBYTECODE=1 ../../.venv-armkin/bin/python -B -E -s -m pytest -p no:cacheprovider tests -q)
```

Giới hạn: cả ba phía đọc khối lượng và quán tính từ cùng một fixture. Oracle bắt được lỗi tính; nó **không** bắt được khối lượng sai.

`verify` so `component.json`, `physics.json`, scene dựng lại, MJCF biên dịch lại, `requirements.lock`, và đúng những gì đã đem so (`compared`: mọi cấu hình cùng số của phía TypeScript, tải, tool, gia tốc trọng trường; cùng `dhToleranceM` và `dhToleranceRad`). Nó **không** so mã Python của công cụ: sau khi sửa `arm_analysis/`, phải chạy lại `oracle`.

Không để `__pycache__` hay `.pytest_cache` dưới `robotics/`: công cụ import `mujoco_worker` từ một gốc portable.

`requirements.lock` sinh bằng `uv pip compile requirements.in --python-version 3.11 --generate-hashes -o requirements.lock`.
