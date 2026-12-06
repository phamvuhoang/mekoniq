# S-LADDER (MKQ-ENG-LAD-01): trạng thái thực thi

Plan: `robot/docs/2026-12-04-fidelity-and-workcells/plans/01-s-ladder-verification-ladder.md`, Task 0–7. Spec: `07-verification-ladder-spec.md`.

- Nhánh `lab/evidence-ladder`, worktree `robot/worktrees/ladder`, tách từ `main` local `beeb4e43f9eb576198594dcdea21acb16b56121d` (ngày 06/12/2026). SHA cuối của nhánh nằm ở commit chứa file này và ở báo cáo gửi người dùng.
- Chỉ sửa `apps/lab/`. Pin giữ nguyên: `config/source-runtime.lock.json` vẫn ở source `1386e5c5`, artifact `d27ae468…`. Runtime cài vào worktree bằng export từ một worktree tạm ở đúng commit đã ghim; `pnpm check:source` exit 0.
- **D1: phương án A** (người dùng chọn ngày 06/12). Bậc 2 "Đã hiển thị" cũng chặn mức khẳng định như mọi bậc khác.
- **Chưa merge, chưa push, chưa deploy, chưa ai accepted.** Không có recorder, record hay sidecar nào được ghi.

## Case

| Case | Trạng thái | Chứng bằng |
|---|---|---|
| LAD01 bảng ánh xạ ba đối tượng, dữ liệu mẫu tĩnh thật | tested | `tests/unit/ladder-subjects.test.ts` |
| LAD02 Scene2Sim: claim 3, khoảng hở có tên, không boolean | tested | `tests/unit/ladder.test.ts` |
| LAD03 bậc đạt trên khoảng hở: `floating`, không nâng mức | tested | `tests/unit/ladder.test.ts` |
| LAD04 bậc 7 chỉ qua sidecar (không có, lệch sha256, hợp lệ, gần đúng) | tested (chỉ dữ liệu test; v1 không trang nào nạp sidecar) | `tests/unit/ladder.test.ts` |
| LAD05 bậc 6 không đạt từ `protocol_double`, `synthetic`, `simulated` | tested (chỉ dữ liệu test) | `tests/unit/ladder.test.ts`, `ladder-subjects.test.ts` |
| LAD06 tách revision | tested | `tests/unit/ladder.test.ts`, `ladder-subjects.test.ts` |
| LAD07 `not_applicable` ngoài bảng bị từ chối | tested | `tests/unit/ladder.test.ts` |
| WEB38 dải trên bốn trang, ba ngôn ngữ, ba bề rộng, a11y | tested | `tests/unit/ladder-view.test.ts`, `ladder-pages.test.ts`, `engineering-report.test.ts`; `tests/e2e/ladder-offline.spec.ts`; `mujoco-arm-task.spec.ts`, `mujoco-control.spec.ts` |
| WEB39 nhãn nguồn chuyển động: `live`, `replay`, `kinematic` | `live`, `replay` tested trên runtime và offline; `kinematic` chỉ unit test (chưa trang nào dùng) | `tests/unit/motion-source.test.ts`; `replay-offline.spec.ts`; `twin-workspace.spec.ts` |

`G-LAD1` và `G-WEB12`: các case đã chạy trên Mac này; chưa đóng, chưa accepted.

## Lệnh đã chạy (06/12/2026, Mac, Node 24.22.2)

| Lệnh | Kết quả |
|---|---|
| `pnpm -C apps/lab test:unit` | 103 file, 883/883 đạt |
| `pnpm -C apps/lab typecheck`, `pnpm -C apps/lab build` | exit 0 |
| `playwright test ladder-offline replay-offline arm-sample-offline venue-a11y samples-offline brand-accessibility` | 74/74 đạt |
| `playwright test tests/e2e/ladder-offline.spec.ts` (sau khi thêm tiêu đề ba dải ở trang Triển khai) | 33/33 đạt |
| `pnpm test:mock-e2e twin-workspace.spec.ts` | 6/6 đạt |
| `pnpm test:mujoco-e2e -- mujoco-arm-task.spec.ts` | 1/1 đạt (claim 5, bậc 2 đạt từ mesh) |
| `pnpm test:mujoco-e2e -- --mujoco-mobile --production-ui --irsim-python <source>/.venv-irsim/bin/python --linkforge-python <source>/.venv-linkforge/bin/python mujoco-control.spec.ts` | 1/1 đạt |

Ghi chú về lệnh control: `--mujoco-mobile` cần thêm hai venv kỹ thuật, nên lệnh dùng `.venv-irsim` và `.venv-linkforge` có sẵn của bản checkout chính, chỉ đọc (launcher kiểm cả hai với lock). Bước quét WEB07 cuối spec cần `--production-ui`; chạy không có cờ này thì spec dừng ở `WEB07_PRODUCTION_EVIDENCE_REQUIRED`, sau khi các khẳng định của dải đã qua. Sau mọi lượt chạy, không có `__pycache__` hay `.pytest_cache` dưới `robotics/`.

## v1 không làm

- Không trang nào nạp sidecar chấp nhận hay bản ghi đo (P4): bậc 7 luôn `not_run` (`NO_SIDECAR`), bậc 6 theo bảng cố định.
- Bậc 4 và 5 của mặt bằng là `not_run` (`LAB_NOT_LOADED`) vì trang Mặt bằng chưa giữ run IR-SIM nào (P10).
- Trạng thái `kinematic` của nhãn nguồn chuyển động chưa có trang nào dùng.
- Bản in của báo cáo mặt bằng không có dải.
- Lab không so revision của mesh với run: bậc 2 của việc tay máy chỉ nói trình xem của trang đã vẽ mesh mà không lỗi (P7).
- Không thay bảng sẵn sàng của trang Triển khai; ba dải đứng bên dưới nó, mỗi dải có tên.
