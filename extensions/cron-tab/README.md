# Crontab

Explain a five-field cron expression and see its next five runs in Raycast. Compare the same run across time zones, edit schedules field by field, or start with a preset. Crontab runs locally and requires no API key. It previews schedules and leaves scheduling and execution to your cron service.

To get started, open **Crontab** and paste `0 9 * * 1-5`. Set the schedule time zone in the top-right dropdown or append a zone such as `UTC`, `SGT`, or `America/New_York` to the expression. Open **Compare Time Zones…** to choose additional time zones.

## Privacy & Security

- Cron expressions and time-zone conversions are processed on your Mac. The extension makes no network requests and includes no analytics or API credentials.
- Crontab reads clipboard text when you open **Paste from Clipboard History…**. It checks the current clipboard and up to five recent entries, displays only expressions it can parse, and does not save clipboard contents or expressions to disk.
- Comparison time-zone preferences are stored locally by Raycast. Crontab previews schedules and never installs or runs cron jobs.

To check the release locally, install the locked dependencies with `npm ci --ignore-scripts`, then run `npm run check`, `npm test`, and `npm run build -- --environment dist`. Run `npm audit` against the lockfile for known dependency advisories.

## Hướng dẫn tiếng Việt

Mở Raycast, tìm **Crontab**, paste `0 9 * * 1-5`. Dòng đầu hiện **At 09:00, Monday through Friday**. Bên dưới là 5 lần chạy sắp tới, kèm ngày và UTC offset. Kết quả tự cập nhật khi sửa expression hoặc đổi timezone.

## Chạy trên Mac

Cài và mở Raycast. Dùng Node.js 22.22.2 trở lên cùng npm. Giải nén ZIP vào thư mục muốn giữ extension. Trong Terminal, mở thư mục chứa package.json rồi chạy:

```sh
npm ci
npm run dev
```

Giữ Terminal mở trong lúc phát triển. Mở Raycast và tìm **Crontab**. Project đã có manifest và command để dùng trực tiếp. npm ci cần mạng lần đầu để lấy dependencies. Extension xử lý đầu vào ngay trên máy. Project không có backend, telemetry hoặc chức năng đăng lịch chạy thật.

## Dùng bằng bàn phím

- Paste expression vào search bar để xem mô tả ngay. Enter trên kết quả để copy mô tả. Mở Actions bằng ⌘K rồi chọn **Copy Cron Expression** để copy cron.
- Muốn lấy cron đã copy gần đây, chọn **Paste from Clipboard History…** ngay trong Crontab. Khi đã nhập cron, action này nằm trong **⌘K**. Chọn một mục rồi nhấn Enter để đưa cron vào ô nhập hiện tại. Dùng **⌘V** nếu chỉ cần nội dung clipboard hiện tại.
- Dropdown góc trên bên phải tìm và chọn múi giờ dùng để tính lịch, mặc định theo máy. Giờ theo lịch đứng đầu dòng. Giờ quy đổi sang UTC, giờ Việt Nam hoặc các múi giờ đã chọn nằm trong từng nhãn riêng, kèm ngày nếu khác ngày của lịch. Ví dụ 23:00 UTC là 06:00 ngày hôm sau ở Việt Nam.
- Có thể ghi múi giờ ngay sau năm trường, ví dụ `0 12 * * 7 SGT`, `0 12 * * 7 UTC` hoặc `0 9 * * 1-5 America/New_York`. Múi giờ ghi trong biểu thức được ưu tiên. Khi bỏ hậu tố, Crontab dùng múi giờ trong dropdown. **Copy Cron Expression** sao chép năm trường chuẩn. **Copy Schedule with Time Zone** giữ cả hậu tố để dán lại vào Crontab.
- Mở **Compare Time Zones…** ngay dưới mô tả cron. Tìm múi giờ, nhấn **Enter** để thêm hoặc bỏ và lưu ngay, rồi nhấn **Esc** hoặc bấm mũi tên quay lại. Khi có hơn hai múi giờ so sánh, chọn một lần chạy để xem tất cả giờ tương ứng ở khung bên phải. Crontab khôi phục lựa chọn khi mở lại, kể cả khi bạn bỏ chọn tất cả.
- Xóa search bar để chọn một trong 6 preset. Enter đưa preset lên search bar để chỉnh tiếp.
- **Build Schedule** mở trình soạn cron từ biểu thức hiện tại, hoặc bắt đầu với `0 9 * * *`. Sửa trực tiếp trong ô nhập để xem mô tả và lần chạy kế tiếp. Chọn một trong năm trường để sửa riêng hoặc dùng ví dụ. Nhấn **Enter** trên dòng xem trước để áp dụng vào Crontab.
- **Quick Schedule…** trong **⌘K** dành cho lịch hằng ngày, thứ Hai–thứ Sáu hoặc một thứ trong tuần. Chọn ngày, nhập giờ HH:mm rồi dùng **⌘Enter** để xem kết quả.
- Input lỗi sẽ hiện thông báo và ẩn toàn bộ kết quả cũ.
- Nếu cả ngày trong tháng và thứ đều được giới hạn, chọn **Keep Day-of-Month Schedule** hoặc **Keep Weekday Schedule** trong **⌘K** để thay trường còn lại bằng `*`.

## Dialect

Lịch gồm 5 trường phút, giờ, ngày trong tháng, tháng, thứ. Crontab có thể nhận thêm hậu tố múi giờ `UTC`, `GMT`, `SGT`, `ICT`, `JST`, `KST`, `HKT` hoặc tên IANA như `America/New_York`. Lịch hỗ trợ số, dấu sao, list, range, step và tên tiếng Anh 3 chữ của tháng hoặc thứ. Chủ nhật là 0 hoặc 7. Bản này giới hạn một trong hai trường ngày trong tháng hoặc thứ phải là dấu sao để tránh mô tả mơ hồ cho điều kiện ngày kết hợp. Không hỗ trợ macro, giây, Quartz, biến môi trường hay phần shell command của dòng crontab. Các mốc dự kiến dùng quy tắc timezone/DST của cron-parser. Với giờ bị lặp hoặc bỏ qua khi đổi giờ mùa hè, hành vi của scheduler thực tế có thể khác.

## Source và kiểm tra

- src/schedule.ts chứa validation cho dialect, chuyển cron sang tiếng Anh bằng cronstrue, tính lần chạy bằng cron-parser và tạo cron từ form.
- src/cron-tab.tsx chứa màn hình chính, quy đổi múi giờ và clipboard actions. src/schedule-builder.tsx chứa trình soạn cron và form tạo lịch nhanh.
- test/schedule.test.ts kiểm tra output bằng các mốc thời gian cố định. package-lock.json khóa phiên bản đã build.

```sh
npm run check
npm test
npm run build
```

**Smoke test trên Raycast macOS**. Paste `*/5 * * * *` rồi kiểm tra “Every 5 minutes” và 5 mốc cách nhau 5 phút. Dùng cả hai action copy rồi paste vào TextEdit. Thay đầu vào bằng `60 * * * *` để xác nhận danh sách cũ biến mất. Trong **Build Schedule**, sửa cron thành `5 4 * * *`, kiểm tra mô tả và lần chạy kế tiếp rồi nhấn Enter. Trong **Quick Schedule…**, chọn **Every weekday** và `08:30`, kiểm tra biểu thức `30 8 * * 1-5`. Chuyển giữa UTC và Asia/Ho_Chi_Minh rồi kiểm tra offset. Sau khi cài, có thể ngắt mạng và lặp lại các bước trên.

Tham khảo [Raycast List](https://developers.raycast.com/api-reference/user-interface/list), [Raycast Actions](https://developers.raycast.com/api-reference/user-interface/actions), [cron-parser](https://github.com/harrisiirak/cron-parser) và [cRonstrue](https://github.com/bradymholt/cRonstrue).
