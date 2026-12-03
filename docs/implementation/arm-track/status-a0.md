# Trạng thái A0 + X0 — tay máy đứng riêng và hợp đồng bàn giao

**Plan:** `robot/docs/2026-12-03-arm-amr-tracks/plans/01-a0-x0-arm-standalone-handoff.md`. Làm trực tiếp trên `main` local theo lệnh người dùng (không worktree, không nhánh). Không push, không deploy, không record phát hành, `accepted:false`.

## Điểm xuất phát (Task 0, 04/12/2026)

- Source SHA `318a5cbfe52ec44a5229008a302c25bde848cf27`, trùng `origin/main` (kiểm bằng `git ls-remote`), cây sạch.
- Node 24.22.2, pnpm 10.32.1, `.venv-mujoco` có `mujoco` 3.17.0; không chuỗi ghi record nào đang chạy.
- Baseline: `arm-cell-scene` 10, `capabilities-mujoco-arm` 8, `world-handoff-policy` 27 test — 45/45 qua.
