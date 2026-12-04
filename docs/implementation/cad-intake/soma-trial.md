# S-CAD — Thử SOMA trên Mac (spec MKQ-ENG-SCAD-01 §8.1)

**Trạng thái: `not_run`.** Chưa tải, chưa cài, chưa chạy SOMA. Bản Mac của SOMA chưa ký, nên cài nó cần lệnh của người dùng: người dùng tự thử, hoặc ra lệnh cho agent.

## Bốn câu hỏi cần trả lời khi thử

| # | Câu hỏi | Trả lời |
|---|---|---|
| 1 | Bản 1.1.0 có mở được trên Mac không? | `not_run` |
| 2 | Nó có xuất STEP và script CadQuery không? | `not_run` |
| 3 | Lệnh dòng nào thật sự tồn tại? | `not_run` |
| 4 | Làm chi tiết P1 (khay) mất bao lâu so với đường 2 (agent viết CadQuery)? | `not_run` |

Đường 2 cũng chưa có số giờ để so: hai script của `serve-cad-poc-v1` được viết trong lúc thực thi plan, không bấm giờ riêng. Muốn so thì bấm giờ cả hai đường trên cùng đề bài P1.

Kết quả chỉ quyết đường soạn CAD nào là mặc định. S-CAD không phụ thuộc vào việc SOMA chạy được.

## Trước khi đưa đầu ra của SOMA vào repo

- SOMA là GPL-3.0 kèm ngoại lệ cho model. Chỉ đầu ra của nó (script CadQuery, file STEP) được vào repo; không vendor, không link, không gọi từ sản phẩm.
- **Người dùng nên đọc `MODEL-EXCEPTION.md` của SOMA trước lần commit đầu tiên của đầu ra SOMA.**
- AI trong SOMA cần thuê bao hoặc API key của bên thứ ba; dùng nó, và gửi gì cho nó, là quyết định của người dùng.
- Đầu ra đi cùng một cửa như mọi đường khác: viết manifest nháp, `seal-manifest` (`tool.authoring` ghi `soma 1.1.0`), `measure`.
