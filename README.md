# READ+ – Không gian đọc số

Ứng dụng React/Vite với Express và PostgreSQL (Neon). Firebase chỉ phục vụ đăng nhập; Firestore chỉ được mở khi quản trị viên chủ động nhập dữ liệu cũ.

## Chạy ứng dụng

Yêu cầu Node.js 22 trở lên. Cài dependencies bằng `pnpm install --frozen-lockfile` hoặc `npm install`.

Tạo `.env` từ `.env.example` nếu chưa có. Cấu hình phía server:

- `DATABASE_URL`: URL PostgreSQL Neon có SSL. Không đặt tên biến với tiền tố `VITE_`.
- `AUTH_TOKEN_SECRET`: chuỗi bí mật cố định để phiên đăng nhập tồn tại qua các lần khởi động server.
- `GEMINI_API_KEY`: cần cho các chức năng AI/OCR.
- `APP_URL`: địa chỉ triển khai ứng dụng.

Không commit `.env`. Khi triển khai, đặt các biến này trong phần secrets/environment của dịch vụ hosting. Các biến `SQL_HOST`, `SQL_PORT`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME` cũ không còn được dùng.

```sh
npm run db:migrate
npm run dev
```

## Build production

```sh
npm run lint
npm run test:reading
npm run build
npm start
```

Đặt `NODE_ENV=production` trên hosting. `/api/health` chỉ kiểm tra server đang phản hồi và trả `database: "not_checked"`; endpoint này và bước khởi động server không truy vấn PostgreSQL, để health check không đánh thức Neon. Dùng `pnpm exec tsx scripts/test_health.ts` để kiểm tra điều này mà không kết nối database. Kiểm tra kết nối/schema database bằng migration và các kiểm tra tích hợp chủ động bên dưới; không đặt các kiểm tra này trong lịch uptime định kỳ.

## Dữ liệu

Các bảng nghiệp vụ và `app_documents` đều nằm trong PostgreSQL. `app_documents` thay thế các file JSON từng lưu tài khoản đăng nhập nội bộ, catalog, thông báo, cộng đồng và các kho tương thích cũ. File PDF/ảnh vẫn là tài liệu trong thư mục lưu file, không phải database.

Dữ liệu JSON local được nhập một lần khi kho tương ứng chưa tồn tại. Có thể chủ động nhập đăng ký/sách local bằng `npx tsx scripts/import_local_data.ts`. Không có thao tác tự xóa database hoặc file cũ.

Chuyển cấu hình kết nối không tự di chuyển dữ liệu từ Cloud SQL cũ. Để mang lịch sử cũ sang Neon, cần backup/export từ nguồn cũ rồi nhập; công cụ nhập Firestore cũ vẫn dành riêng cho quản trị viên.

## Kiểm tra tích hợp

`npx tsx scripts/test_database.ts` kiểm tra bằng tài khoản test có ID riêng trên database đã cấu hình rồi dọn bản ghi test. Khi server đang chạy, `npx tsx scripts/test_http.ts` kiểm tra đăng ký, xác thực, API sách và ghi phiên đọc. Đặt `READPLUS_TEST_URL` nếu server dùng cổng khác 3000.

## Quy tắc thời gian đọc và kiểm tra trước triển khai

Đồng hồ chờ thao tác Bắt đầu/Tiếp tục. Khi rời tab, khóa màn hình, trình duyệt ngủ hoặc không tương tác 5 phút, phiên tự tạm dừng; mở lại không cộng bù thời gian chờ. Chỉ phút đủ 60 giây được ghi nhận. Sách số và link ngoài gửi checkpoint mỗi phút; trang phân tích admin tải một lần khi mở, sau đó chỉ tải lại khi bấm Làm mới hoặc sau thao tác sửa dữ liệu.

Phiên sách giấy dùng số giây làm nguồn tính phút, cùng mã phiên cho lịch sử và tổng hồ sơ. Các lần gửi lại cùng mã phiên chỉ ghi phần tăng thêm. Hàng đợi cục bộ được giữ khi mất mạng và gửi lại khi tải dữ liệu tài khoản hoặc có mạng trở lại.

Chạy `pnpm exec tsx scripts/audit_database.ts` để kiểm tra chỉ đọc các số lượng bất thường trong database đang cấu hình. Kết quả không tự sửa lịch sử: số giây cũ có thể đã chứa thời gian chờ, nên không thể suy ra thời gian đọc thật chỉ bằng cách chia cho 60. Redeploy mã nguồn không tự sửa các bản ghi đã sai. Cần đối chiếu lịch sử/backup trước khi chạy công cụ khôi phục quản trị.
