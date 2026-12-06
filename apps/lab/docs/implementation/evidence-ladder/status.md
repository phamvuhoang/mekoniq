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
| `pnpm -C apps/lab test:unit` (sau lượt sửa của review cuối) | 103 file, 887/887 đạt |
| `pnpm -C apps/lab test:unit` (sau lượt sửa trước merge) | 104 file, 893/893 đạt |
| `pnpm -C apps/lab typecheck`, `pnpm -C apps/lab build` | exit 0 |
| `playwright test ladder-offline replay-offline arm-sample-offline venue-a11y samples-offline brand-accessibility` | 74/74 đạt |
| `playwright test tests/e2e/ladder-offline.spec.ts` (sau khi thêm tiêu đề ba dải ở trang Triển khai) | 33/33 đạt |
| Bộ offline ở trên cộng `ladder-mock.spec.ts` (bỏ qua khi không có runtime), sau lượt sửa của review cuối | 74/74 đạt, 1 bỏ qua (`ladder-mock` chạy riêng ở dòng mock) |
| `pnpm test:mock-e2e twin-workspace.spec.ts` | 6/6 đạt |
| `pnpm test:mock-e2e ladder-mock.spec.ts twin-workspace.spec.ts` (sau lượt sửa của review cuối) | 7/7 đạt |
| Bộ offline cộng `ladder-mock.spec.ts`, sau lượt sửa trước merge (thêm case bản nháp khôi phục rồi vào Triển khai) | 75/75 đạt, 1 bỏ qua |
| `pnpm test:mock-e2e ladder-mock.spec.ts twin-workspace.spec.ts`, `test:mujoco-e2e -- mujoco-arm-task.spec.ts`, `mujoco-control.spec.ts` (cờ như dưới), sau lượt sửa trước merge | 7/7, 1/1, 1/1 đạt |
| `pnpm test:mujoco-e2e -- mujoco-arm-task.spec.ts` | 1/1 đạt (claim 5, bậc 2 đạt từ mesh; chạy lại sau lượt sửa, thêm bước 3D → 2D → 3D) |
| `pnpm test:mujoco-e2e -- --mujoco-mobile --production-ui --irsim-python <source>/.venv-irsim/bin/python --linkforge-python <source>/.venv-linkforge/bin/python mujoco-control.spec.ts` | 1/1 đạt |

Ghi chú về lệnh control: `--mujoco-mobile` cần thêm hai venv kỹ thuật, nên lệnh dùng `.venv-irsim` và `.venv-linkforge` có sẵn của bản checkout chính, chỉ đọc (launcher kiểm cả hai với lock). Bước quét WEB07 cuối spec cần `--production-ui`; chạy không có cờ này thì spec dừng ở `WEB07_PRODUCTION_EVIDENCE_REQUIRED`, sau khi các khẳng định của dải đã qua. Sau mọi lượt chạy, không có `__pycache__` hay `.pytest_cache` dưới `robotics/`.

## Review cuối (một reviewer đọc toàn nhánh)

Đã sửa, mỗi lỗi có test đỏ trước:
- Gắn lại trình xem 3D (3D → 2D → 3D, mesh đã có trong cache) không vẽ lại trang, nên bậc 2 kẹt ở "Trang này không vẽ model". Đã sửa: trang vẽ lại một lần khi hình tay máy đổi. Test: `ladder-mock.spec.ts`, `mujoco-arm-task.spec.ts`.
- Nhãn nguồn chuyển động bị các ghi chú overlay của khung nhìn che. Đã chuyển vào cột overlay. Test: `ladder-mock.spec.ts`.
- `acceptedAt` đúng hình nhưng không phải thời điểm có thật (`2026-99-99…`, `2026-02-31…`) đã từng làm bậc 7 đạt. Test: `ladder.test.ts`.
- Báo cáo có `identity` thiếu một phần làm trang ném lỗi. Test: `ladder-subjects.test.ts`.
- Báo cáo thiếu `receiver` vẫn đạt bậc 5. Test: `ladder-subjects.test.ts`.

Để lại (minor):
- Trang Mặt bằng chỉ hiện dải khi có báo cáo.

## Lượt sửa trước merge (lệnh của người dùng, 06/12/2026)

Mỗi mục có test đỏ trước. Các chỗ đổi so với quy tắc của plan:

| Mục | Quy tắc cũ của plan | Quy tắc mới | Test |
|---|---|---|---|
| Bậc 5 tay máy | Thiếu `disallowedContacts` được tính là 0; điều khoản gộp chung mọi lần bàn giao, nên một lần bàn giao không có điều khoản nào vẫn qua; thiếu bằng chứng được xét trước vi phạm | Có bằng chứng vi phạm (việc không xong, điều khoản `fail`, số tiếp xúc > 0) thì `failed`. Ngoài ra, thiếu số tiếp xúc, không có lần bàn giao nào, hoặc một lần bàn giao không có điều khoản thì `not_run` `NO_EVIDENCE` | `ladder-subjects.test.ts` |
| Bậc 5 truyền động | Mọi báo cáo dừng đã nạp đều tính; `not_evidenced` bị bỏ qua nên vẫn đạt | Chỉ báo cáo dừng chạy trên đúng drive model đang hiển thị mới tính; không khớp thì `not_run` `STOP_NOT_MATCHED`. `violated` thì `failed`, `not_evidenced` thì `not_run` `STOP_NOT_EVIDENCED`, chỉ có bất biến `not_applicable` thì `not_run` `NO_EVIDENCE` | `ladder-subjects.test.ts`, `mujoco-control.spec.ts` |
| Bậc 1 truyền động | `controlProfile` là profile gốc của bench (`base`) | Là profile bench đã chạy thật (`request.bench.controlProfile`, bản nháp đã seal, cùng digest mà kết quả tuning ghi) | `ladder-session.test.ts`, `mujoco-control.spec.ts` |
| Bậc 2 mặt bằng ở Triển khai | Bản nháp đang giữ (kể cả bản khôi phục từ localStorage) được coi là đã vẽ | Chỉ đạt sau khi trang Mặt bằng đã vẽ đúng digest đó trong phiên | `ladder-session.test.ts`, `ladder-offline.spec.ts` |
| Câu tổng kết | Bậc 7 có sidecar hợp lệ nhưng còn khoảng hở bên dưới vẫn in "Chưa có người chấp nhận." | In rằng có sidecar hợp lệ (người, lúc) nhưng còn khoảng hở bên dưới nên không tính; mức khẳng định giữ nguyên | `ladder-view.test.ts` |
| Câu Nhật | Mức 0: 下から合格した段はまだありません。 Mức 4: シミュレーションで動力学シミュレーション済み(…)。 | Mức 0: 1段目から連続して合格した段はまだありません。 Mức 4: 動力学シミュレーション済み（…）。 Mức 5: シミュレーション上でコントローラーが作業を完了（…）。 Ngoặc nhãn dùng ngoặc toàn khổ | `ladder-view.test.ts` |

Chốt câu chữ (lệnh của người dùng, 06/12/2026): câu tổng kết mức 4 là "Đã mô phỏng động lực học" / "Simulated with dynamics" (giữ nhãn trong ngoặc khi có, câu mức 5 và bản Nhật giữ nguyên); lý do `STOP_NOT_MATCHED` là "Chưa xác nhận được báo cáo dừng thuộc drive đang hiển thị." / 「停止レポートが表示中の駆動のものか確認できていません。」 / "Not confirmed that the stop report belongs to the drive shown.", đúng cả khi thiếu digest lẫn khi digest khác. Test: `ladder-view.test.ts`.

Giới hạn còn lại: `StopReportV1` và mục `drive` của báo cáo run không ghi drive model digest, nên trong Lab hiện tại bậc 5 truyền động luôn là `not_run` `STOP_NOT_MATCHED` và mức khẳng định của truyền động dừng ở 4. Muốn bậc 5 đạt, runtime phải ghi drive model digest vào báo cáo dừng; đó là thay đổi ở source (schema và re-pin), ngoài phạm vi của nhánh này.

## v1 không làm

- Không trang nào nạp sidecar chấp nhận hay bản ghi đo (P4): bậc 7 luôn `not_run` (`NO_SIDECAR`), bậc 6 theo bảng cố định.
- Bậc 4 và 5 của mặt bằng là `not_run` (`LAB_NOT_LOADED`) vì trang Mặt bằng chưa giữ run IR-SIM nào (P10).
- Trạng thái `kinematic` của nhãn nguồn chuyển động chưa có trang nào dùng.
- Bản in của báo cáo mặt bằng không có dải.
- Lab không so revision của mesh với run: bậc 2 của việc tay máy chỉ nói trình xem của trang đã vẽ mesh mà không lỗi (P7).
- Không thay bảng sẵn sàng của trang Triển khai; ba dải đứng bên dưới nó, mỗi dải có tên.
