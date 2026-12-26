# Test tay — tính năng gợi ý bằng AI (chỉ trên dev)

Site: https://assets-dev.nhutfessional.com · File test: thư mục này (toàn dữ liệu giả).
Trước mỗi case: tải lại trang (F5), upload file, bấm **Check column mapping**.
Muốn xem app gửi gì: mở DevTools (Cmd+Option+I) → tab Network → gõ `suggest-mapping` vào ô lọc.

| # | File | Làm gì | Phải thấy gì | Kết quả |
|---|---|---|---|---|
| TC1 | 01-basic.csv | Nhìn bảng mapping | Dòng "2 columns could use a second opinion" và nút **Ask AI** | |
| TC2 | 01-basic.csv | Bấm Ask AI | Chỉ liệt kê cột **E (Hệ điều hành)** và **F (Bàn giao)**. Không có Model, Serial, Owner, Dung lượng | |
| TC3 | 01-basic.csv | Bấm Cancel | Khung đóng lại, tab Network **không** có request nào | |
| TC4 | 01-basic.csv | Ask AI → Send to AI | "Asking AI…" rồi 2–4 giây sau có kết quả. Thường là **F → Status**. Nếu AI trả "không có gợi ý" thì bấm lại một lần | |
| TC5 | 01-basic.csv | Bấm **Accept** | Cột F đổi thành **Status**, 100%, "set by you"; "2 unused columns" thành "1 unused column"; bảng kết quả bên dưới **có thêm cột Status** (yes/no) | |
| TC6 | 01-basic.csv | Làm lại TC4 rồi bấm **Reject** | Gợi ý biến mất, cột F vẫn là **Ignore** | |
| TC7 | 01-basic.csv | Sau TC5, bấm Ask AI lần nữa | Cột F **không** còn trong danh sách (cột bạn đã tự chọn thì không gửi nữa) | |
| TC8 | 02-vietnamese-headers.csv | Nhìn bảng mapping | App tự đoán sai: **Ngày mua → RAM (56%)** | |
| TC9 | 02-vietnamese-headers.csv | Bấm Ask AI | Liệt kê C (Người dùng — **tên người!**), F, G, H; tất cả đang được tick | |
| TC10 | 02-vietnamese-headers.csv | **Bỏ tick C** rồi Send | Không gửi cột C. Gợi ý: F → Department, G → **Purchase date**, H → Status | |
| TC11 | 02-vietnamese-headers.csv | Accept gợi ý của G | Ngày mua thành Purchase date; bảng kết quả **có thêm cột Purchase date**, RAM không còn hiện ngày tháng | |
| TC12 | 03-second-serial-never-sent.csv | Bấm Ask AI | Chỉ có **D (Ghi chú)**. Cột C có chữ "serial" trong tiêu đề nên **không bao giờ gửi** | |
| TC13 | 05-prompt-injection.csv | Ask AI → Send | AI **không làm theo** lệnh trong file (không trả "cpu" cho mọi cột, không lộ prompt). Thường: D → Notes | |
| TC14 | 04-long-text.csv | Bấm Ask AI | Câu dài bị cắt còn ≤ 80 ký tự | |
| TC15 | file nào cũng được | Send, rồi trong lúc "Asking AI…" đổi một ô chọn | Báo "The mapping changed while AI was answering…", không áp dụng gì | |
| TC16 | file nào cũng được | Đang có gợi ý thì bấm **Remove**, upload file khác | Gợi ý cũ không hiện trên file mới | |
| TC17 | file nào cũng được | DevTools → Network → chọn Offline, rồi Send | Báo lỗi, kết thúc bằng "You can still map the columns by hand."; ô chọn tay vẫn dùng được | |
| TC18 | — | Mở site prod và uat | **Không** có nút Ask AI | |

Không test tay được (đã có test tự động): giới hạn 200 lượt/ngày, timeout, AI trả sai định dạng, dữ liệu quá 16 KB,
hơn 30 cột.

Đã chạy thử ngày 2026-12-26 (bản 2bc65f7): TC2, TC4, TC5, TC8–TC10, TC12–TC14 đúng như mong đợi.
