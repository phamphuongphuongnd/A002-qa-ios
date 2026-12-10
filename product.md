# A002-henna — Henna Trace: AR Mehndi Drawing · product.md

> Tài liệu sản phẩm đầy đủ: tính năng, luật nghiệp vụ, luồng, **từng màn / nút / trạng thái / lỗi / rỗng**, dữ liệu, định
> hướng thiết kế. Dùng cho Claude Design vẽ Hi-Fi mockup và cho Claude làm app. Chữ trên giao diện viết **tiếng Anh** trong
> ngoặc kép (đúng chữ sẽ hiện trong app). Giao diện: mockup thắng; nghiệp vụ / dữ liệu: tài liệu này thắng.
> Quyết định gốc: `APP.md`. Ý tưởng: `y-tuong.md`. Ngày: 2026-12-08.

## 1. Tóm tắt sản phẩm
- **Một câu:** chọn một mẫu henna → đặt điện thoại trên cốc / giá đỡ phía trên bàn tay hoặc tờ giấy → camera hiện mẫu mờ đè lên
  hình thật → nhìn màn hình và tô theo nét. Định vị: *"Pick a design, prop your phone, trace it — salon-pretty henna at home."*
- **Người dùng:** phụ nữ trẻ Nam Á / Trung Đông / Bắc Phi (cả di cư Mỹ, Anh, Canada) vẽ cho mình / bạn / người nhà dịp cưới,
  Eid, Diwali, Karva Chauth; người mới tập henna trên giấy trước khi vẽ lên da.
- **Việc cần làm (JTBD):** sắp tới lễ, muốn có mẫu henna đẹp trên tay mà không thuê thợ và không vẽ tay không rồi hỏng.
- **Nguyên tắc sản phẩm (từ 760 đánh giá Artrace, 8/12/2026):**
  1. **Không quảng cáo, không thanh toán, không mạng** — chê số 1 của đối thủ là quảng cáo bật lên giữa lúc vẽ (≈ 53 % đánh giá 1–3★).
  2. **Không gì che mẫu lúc vẽ** — chê "nút Complete che nét", "15 cái nút vô dụng" → màn vẽ tối giản, ẩn được hết nút.
  3. **Chạm nhầm không làm mẫu trôi** — chê "chạm vào là hình chạy", "camera cứ lấy nét lại" → khoá vị trí mẫu, khoá màn, khoá lấy nét.
  4. **Không xin quyền thừa** — chê "đòi quyền thư viện ảnh" → dùng bộ chọn ảnh hệ thống (không cần quyền).
  5. Mẫu henna **gốc, có ghi nguồn**; không tải ảnh mạng; không AI tạo mẫu.
- **Ngoài phạm vi 1.0:** tài khoản, đồng bộ, cộng đồng, bán / quảng cáo henna, tư vấn da liễu, ARCore/ARKit bám mặt phẳng,
  ngôn ngữ khác tiếng Anh (khoá i18n sẵn), máy tính bảng xoay ngang (app chỉ dọc).

## 2. Danh sách tính năng
| Mã | Tính năng | Màn |
|---|---|---|
| F-01 | Onboarding 3 trang: cách đặt máy, quyền camera (xin ở lần vẽ đầu), lưu ý an toàn henna | S-01 |
| F-02 | Thư viện mẫu: lưới mẫu, tìm theo tên/thẻ, sắp xếp | S-02 |
| F-03 | Lọc: vị trí (palm, back of hand, finger, wrist, foot), độ khó, phong cách, dịp | S-02, S-03 |
| F-04 | Bộ sưu tập theo dịp lễ (Wedding, Eid, Diwali, Karva Chauth) — dịp sắp tới lên đầu | S-02, S-02a |
| F-05 | Chi tiết mẫu: xem trước, các bước, thông tin, yêu thích, 3 cách vẽ | S-04 |
| F-06 | **Vẽ theo bằng camera (Trace)**: mẫu đè cố định, độ mờ, kéo / zoom / xoay / lật, màu nét, đặt lại | S-05 |
| F-07 | Hai chế độ vẽ: **On hand** / **On paper** (mặc định khác nhau, đổi ngay trên màn vẽ) | S-05 |
| F-08 | **Tách bước**: hiện mẫu theo bước (khung → hoa lớn → chi tiết), bước trước / sau / hiện hết | S-05, S-06 |
| F-09 | **Lưới đối xứng + lật gương** (vẽ tay kia) | S-05, S-06 |
| F-10 | **Khoá vị trí mẫu** và **khoá màn** (ẩn nút, chặn chạm, giữ 2 s để mở) | S-05, S-06 |
| F-11 | Camera: đèn, zoom camera 1×/2× (0.5× nếu máy có góc rộng), chạm để lấy nét, giữ để khoá lấy nét | S-05 |
| F-12 | Chụp ảnh kết quả → lưu vào My henna (cho ai, dịp nào, ghi chú) | S-05, S-08 |
| F-13 | **Quay timelapse** lúc vẽ (không tiếng), tạm dừng / tiếp, xem lại, lưu / chia sẻ | S-05, S-09 |
| F-14 | **Hộp đèn (Lightbox)**: không camera, màn trắng sáng tối đa hiện mẫu, đặt giấy mỏng lên màn để đồ | S-06 |
| F-15 | **Nhập ảnh của mình**: chọn từ thư viện / chụp → cắt → chuyển thành nét (độ chi tiết, đảo màu) → lưu vào My designs | S-07 |
| F-16 | Yêu thích + My designs (mẫu đã nhập): xem, đổi tên, xoá | S-10 |
| F-17 | My henna: bộ sưu tập ảnh / video kết quả, lọc theo dịp / người, chi tiết, sửa, chia sẻ, lưu vào Ảnh, xoá | S-11, S-12 |
| F-18 | Cài đặt: mặc định vẽ, timelapse, ảnh, giữ màn sáng, âm chụp | S-13 |
| F-19 | Sao lưu / khôi phục (file `.hennabackup`, tuỳ chọn mật khẩu, tuỳ chọn kèm video) | S-14 |
| F-20 | Hướng dẫn dùng (How to trace), Mẹo an toàn henna, Nguồn mẫu & giấy phép, Quyền riêng tư & giới thiệu | S-15, S-16, S-17, S-18 |
| F-21 | Xoá toàn bộ dữ liệu | S-19 |

## 3. Luật nghiệp vụ
### 3.1 Kho mẫu (catalog, đóng gói trong app, chỉ đọc)
- Mỗi mẫu: `id` (vd `palm-lotus-01`), `name` (≤ 28 ký tự), `placement` (1 giá trị), `difficulty` (`easy` / `medium` / `hard`),
  `styles` (1–2: `arabic`, `indian`, `pakistani`, `moroccan`, `minimal`), `occasions` (0–3: `wedding`, `eid`, `diwali`,
  `karva_chauth`, `everyday`), `tags` (vd lotus, paisley, mandala, vine, peacock, dots, jaal, fingertips, bracelet), `steps`
  (2–6) = danh sách tên bước tiếng Anh ≤ 18 ký tự (vd "Outline", "Big flowers", "Dots & veins"), `estMinutes` (thời gian vẽ ước tính), `source` = "Henna Trace original", `licence` = "Free to use for personal henna",
  `addedIn` (phiên bản, vd `1.0.0`), `featuredRank` (số, nhỏ lên trước).
- **Số lượng 1.0: 48 mẫu.** Vị trí: palm 11 · back of hand 11 · finger 9 · wrist 8 · foot 9. Độ khó: easy 20 · medium 16 · hard 12.
  Mỗi vị trí có ≥ 3 mẫu easy. Mỗi phong cách ≥ 6 mẫu. Mỗi dịp (trừ everyday) ≥ 8 mẫu.
- Mỗi mẫu là SVG nét (stroke, không tô đặc lớn), nền trong suốt, khung `viewBox` dọc 3:4 (bàn tay/chân) hoặc vuông (cổ tay / ngón).
  **Bước luỹ tiến:** bước N chứa mọi nét của bước 1…N; bước 1 = khung / đường chính, bước cuối = chi tiết chấm, gân lá.
- Giới hạn hiệu năng: ≤ 4.000 đoạn path / mẫu; vẽ ≥ 55 fps trên Galaxy A13 khi đè camera.
- Độ khó → thời gian ước tính: easy 5–15 phút, medium 15–30, hard 30–60.

### 3.2 Tìm, lọc, sắp xếp
- Lọc: **AND giữa các nhóm, OR trong một nhóm** (vd palm + wrist, easy → mẫu (palm HOẶC wrist) VÀ easy).
- Tìm: không phân biệt hoa thường, khớp tiền tố từ trong `name` hoặc `tags` (gõ "lot" ra lotus). Tìm + lọc dùng cùng lúc.
- Sắp xếp: "Featured" (mặc định, `featuredRank`) · "Easiest first" (difficulty rồi `estMinutes`) · "Quickest" (`estMinutes`).
- Bộ lọc **giữ** khi rời tab và mở lại app (lưu settings). Nút "Clear all" xoá lọc + tìm.
- Số kết quả hiện trên nút sheet lọc: "Show 14 designs"; 0 kết quả → nút vẫn bấm được, ra trạng thái rỗng.

### 3.3 Bộ sưu tập theo dịp
- Bảng dịp trong app (ngày gần đúng, làn 2C kiểm lại nguồn trước khi khoá): Eid al-Fitr 2027 ≈ 10/3 · Eid al-Adha 2027 ≈ 17/5 ·
  Karva Chauth 2027 ≈ 18/10 · Diwali 2027 ≈ 29/10 · Eid al-Fitr 2028 ≈ 27/2 · Eid al-Adha 2028 ≈ 5/5 · Karva Chauth 2028 ≈ 6/10 ·
  Diwali 2028 ≈ 17/10 · Wedding season: 1/11 – 28/2 hằng năm.
- Dịp có ngày trong **30 ngày tới** (hoặc đang trong mùa cưới) → thẻ to "Coming up: Diwali · in 12 days" ở đầu Library.
  Thứ tự ưu tiên: dịp có ngày gần nhất trong 30 ngày → đang mùa cưới ("Wedding season is here") → "Wedding" (luôn có). Hết bảng ngày (sau 2028) → không ghi "in N days", chỉ tên dịp.

### 3.4 Biến đổi mẫu đè (overlay)
- Trạng thái: `x, y` (tâm, theo dp màn), `scale` 0.2–5.0, `rotation` (độ, tự do), `flipH` (lật ngang), `opacity` 10–100 %,
  `lineColor`, `showGrid`, `stepIndex` / `showAll`, `positionLocked`.
- Mặc định khi mở mẫu lần đầu: vừa khít 80 % chiều rộng khung xem, ở giữa, xoay 0, không lật.
- Cử chỉ (khi **chưa** khoá vị trí): một ngón kéo; hai ngón zoom + xoay đồng thời; **hít** xoay về 0/90/180/270 khi lệch ≤ 4°
  (rung nhẹ); chạm đúp = đặt lại vừa khít. Khi `positionLocked` → mọi cử chỉ lên mẫu bị bỏ qua (chạm vẫn lấy nét camera).
- **Nhớ theo mẫu + chế độ:** lần sau mở cùng mẫu cùng chế độ → khôi phục đúng biến đổi, độ mờ, màu nét, bước đang vẽ.
- Mặc định theo chế độ — **On hand:** opacity 55 %, màu nét White, lật theo "Drawing on" (Left hand → lật, Right hand → không;
  mẫu vẽ chuẩn cho tay phải). **On paper:** opacity 75 %, màu nét Black, không lật. **Lightbox:** 100 %, Black, nền trắng.
- Màu nét: Black `#1A1A1A`, White `#FFFFFF`, Henna `#7A3B12`, Red `#C62828`. Nét bước hiện tại = độ mờ đã chọn; nét các bước
  trước = 50 % độ mờ đó (phân biệt cái đang vẽ).
- Lưới đối xứng: 1 trục dọc + 1 trục ngang qua tâm mẫu + lưới 6×8 mảnh, xoay / co theo mẫu, màu theo màu nét, 35 % độ mờ.

### 3.5 Khoá
- **Khoá vị trí** (icon ghim): chỉ chặn cử chỉ lên mẫu; nút vẫn dùng được. Tự bật khi bắt đầu quay timelapse.
- **Khoá màn** (icon ổ khoá): ẩn mọi nút trừ ổ khoá mờ ở góc; chặn mọi chạm; giữ màn sáng. Mở: **giữ ổ khoá 2 giây** (vòng tiến
  độ chạy quanh). Chạm chỗ khác → nhắc "Hold the lock to unlock" 1,5 s. Nút Back Android khi đang khoá → cùng lời nhắc, không thoát.
- Rời app (Home, cuộc gọi) khi khoá → quay lại vẫn khoá, mẫu đúng chỗ.

### 3.6 Camera
- Camera sau, chỉ chân dung (portrait). Xem trước lấp đầy màn (cắt mép, không méo).
- Chạm vào màn = lấy nét + đo sáng tại điểm (vòng vàng 0,8 s). **Giữ 1 s = khoá lấy nét + phơi sáng** (nhãn "AE/AF LOCK"; chạm lần
  nữa để mở). Không có hỗ trợ → bỏ qua im lặng.
- Zoom camera: nút 1× / 2× (thêm 0.5× nếu máy có ống góc rộng) — khác zoom mẫu.
- Đèn: bật / tắt; máy không có đèn → ẩn nút. Đèn tự tắt khi rời màn.
- Giữ màn sáng (keep awake) suốt màn Trace và Lightbox (tắt được trong Settings).

### 3.7 Chụp ảnh kết quả
- Nút chụp → ảnh khung camera (mặc định **không kèm mẫu đè**; Settings "Include design in photos" bật thì ghép mẫu đè vào ảnh).
- Có âm chụp + loé trắng 150 ms (tắt âm trong Settings; nơi luật bắt buộc âm thì theo máy).
- Sau chụp mở sheet S-08 lưu; huỷ sheet = **bỏ ảnh** (hỏi lại nếu đã gõ gì).
- Ảnh lưu JPEG chất lượng 0,9, cạnh dài ≤ 2.560 px, trong thư mục app. Thêm bản sao vào Ảnh của máy chỉ khi người dùng bấm
  "Save to Photos" (hoặc bật Settings "Auto-save to Photos").

### 3.8 Timelapse
- Bấm quay → mẫu tự khoá vị trí → mỗi **1 giây** chụp 1 khung (Settings: 0,5 / 1 / 2 s) — khung chụp nhanh nhất có thể (ảnh nhỏ cỡ video, không chụp ảnh đầy đủ) để nhịp 0,5 s chạy được cả trên máy yếu như A13; máy vẫn không kịp thì tự dùng nhịp nhanh nhất đạt được và ghi chú nhỏ "Capturing every 0.7 s on this phone" (Phương 9/12) → khi dừng ghép thành MP4 H.264
  **30 fps**, cạnh dài 1.280 px, **không tiếng** (không xin micro). 10 phút vẽ ≈ 20 giây video.
- Đồng hồ đỏ "● 03:24" (thời gian thật). Tạm dừng / tiếp tục. Giới hạn **60 phút** thời gian quay → tự dừng, báo.
- Khung có kèm mẫu đè hay không: Settings "Include design in timelapse" (mặc định **tắt**).
- Trước khi quay kiểm bộ nhớ trống ≥ 300 MB; thiếu → hộp báo "Not enough storage" (không bắt đầu).
- App ra nền / khoá máy khi đang quay → **tự tạm dừng**; quay lại → banner "Recording paused" + nút "Resume".
- Dừng → màn chờ "Making your timelapse… 42 % · about 3 min left" (ước tính theo số khung; A13 ~0,14 s/khung) (không huỷ được nửa chừng trừ nút "Cancel" = bỏ cả video, hỏi lại) → S-09.
- Ghép lỗi → "Couldn't make the video. Your frames are kept — try again." + nút "Try again" (khung tạm giữ tới khi thành công
  hoặc bỏ). Khung tạm của lần quay bị bỏ → xoá ngay; khung tạm mồ côi (app bị giết) → dọn khi mở app lần sau.

### 3.9 Nhập ảnh → nét (My designs)
- Nguồn: bộ chọn ảnh hệ thống (không cần quyền thư viện) hoặc "Take photo" (camera). Ảnh thu về cạnh dài ≤ 2.048 px.
- Cắt: khung tự do, có nút "Square" / "3:4" / "Free", xoay 90°.
- Chuyển nét (chạy trên máy, GPU): xám → làm mờ → tách cạnh → ngưỡng theo **Detail** (1–10, mặc định 5) → nét đen trên nền trong.
  Tuỳ chọn: **Invert** (ảnh nét trắng trên nền đen, ví dụ ảnh chụp henna tối màu), **Keep photo** (không chuyển nét, dùng ảnh gốc
  làm mẫu đè). Xem trước cập nhật ≤ 300 ms sau khi thả thanh trượt.
- Lưu: tên mặc định "My design 1, 2, …" (sửa được, 1–40 ký tự, không trùng — trùng thì thêm " (2)"). Mẫu nhập có 1 bước,
  placement / độ khó trống; dùng được ở Trace và Lightbox như mẫu kho.
- Xoá mẫu nhập đang được kết quả trỏ tới → kết quả giữ nguyên ảnh, nhãn mẫu thành "Deleted design".

### 3.10 Kết quả (My henna)
- Một kết quả = 1 ảnh **hoặc** 1 video timelapse; trường: mẫu (kho / nhập / không), "For" (người, ≤ 40 ký tự, gợi ý từ tên đã
  dùng), "Occasion" (Wedding / Eid / Diwali / Karva Chauth / Everyday / Other), "Date" (mặc định hôm nay, không quá hôm nay),
  "Note" (≤ 500 ký tự), "Drawn on" (Hand / Paper / Other).
- Danh sách nhóm theo tháng, mới nhất trên. Lọc chip theo Occasion và theo "For".
- Xoá kết quả: hỏi lại; xoá file trong app; **không** xoá bản đã lưu vào Ảnh của máy (ghi rõ trong hộp hỏi).

### 3.11 Sao lưu / khôi phục
- File `HennaTrace-YYYY-MM-DD.hennabackup` (zip, khối sao lưu A010): DB + mẫu nhập + ảnh kết quả; **"Include videos"** (mặc định
  bật; tắt để file nhỏ). Mật khẩu **tuỳ chọn** (có → mã hoá AES-256-GCM như A010; quên mật khẩu = không mở được, ghi rõ).
- Lưu ra: chọn thư mục (Android SAF / iOS Files) hoặc chia sẻ.
- Khôi phục: chọn file → (hỏi mật khẩu nếu có) → hộp xác nhận **"Replace everything on this phone?"** → thay toàn bộ dữ liệu.
  File hỏng / sai mật khẩu / phiên bản mới hơn app → báo lỗi, **không đụng dữ liệu hiện có**.
- Không có sao lưu tự động hằng tuần ở 1.0 (dữ liệu chủ yếu là ảnh; người dùng tự bấm). Hiện "Last backup: 3 Dec 2026" hoặc "Never".

### 3.12 An toàn henna (thông tin, không tư vấn)
- Nội dung cố định (S-16): dùng henna tự nhiên (màu nâu-cam); **tránh "black henna"** (có thể chứa PPD gây dị ứng nặng); thử một
  chấm nhỏ trên da và chờ 24–48 giờ; không dùng trên da trầy xước; trẻ em hỏi người lớn; có phản ứng → rửa sạch và hỏi bác sĩ.
- Hiện ở Onboarding trang 3 và mỗi lần mở chế độ **On hand lần đầu** (thẻ nhỏ "Natural henna only · Patch test first", đóng được, không chặn).

## 4. Điều hướng
- **4 tab dưới:** Library · Favorites · My henna · Settings.
- Stack: Library → Pattern detail (S-04) → Trace (S-05, toàn màn, ẩn tab) / Lightbox (S-06) · Library → Import (S-07) → Trace ·
  Trace → Save result sheet (S-08) / Timelapse preview (S-09) · My henna → Result detail (S-12) · Settings → S-14…S-19.
- Lần đầu mở app → S-01 Onboarding → Library. Deep link không có ở 1.0.
- Back trên Trace: hỏi lại chỉ khi đang quay ("Stop recording and leave?"); còn lại thoát ngay (biến đổi đã tự lưu).

## 5. Màn hình (từng nút, trạng thái)
### 5.0 Quy ước chung
- Chỉ chân dung. Chạm ≥ 48 dp. Chữ phóng tới 200 % không vỡ (thẻ lưới về 1 cột ở ≥ 160 %). Màn 320 dp rộng vẫn đủ nút.
- Theme theo máy (sáng / tối) **trừ** S-05 Trace (luôn nền camera, nút trên nền mờ tối) và S-06 Lightbox (luôn nền trắng).
- Thông báo ngắn = toast dưới (2 s). Xác nhận phá huỷ = hộp thoại 2 nút, nút phá huỷ màu đỏ bên phải.
- Ảnh mẫu trong lưới = render SVG bước cuối, nét màu chữ chính trên nền thẻ kem / xám tối.
- Không có màn chờ mạng, không có trạng thái "offline" (app không dùng mạng).

### S-01 Onboarding (3 trang, vuốt ngang, chấm trang, "Skip" góc phải trang 1–2)
1. **"Trace henna like a pro"** — minh hoạ điện thoại trên cốc phía trên bàn tay; phụ đề "Pick a design. Prop your phone. Follow the lines."
2. **"Set up in 10 seconds"** — 3 dòng icon: "Stand your phone on a glass or stand, about 25–35 cm above your hand" · "Good light,
   no glare" · "Lock the screen so nothing moves". Ghi "We'll ask for the camera when you start tracing."
3. **"Natural henna only"** — tóm tắt §3.12 (3 gạch) + link "More safety tips" (S-16). Nút chính **"Start browsing designs"**.
- Xem xong 1 lần thì không hiện lại (xem lại ở Settings → How to trace).

### S-02 Library (tab 1)
- Thanh trên: tiêu đề "Henna Trace", ô tìm "Search designs (lotus, paisley…)" với nút xoá ×.
- Hàng chip lọc nhanh vị trí (cuộn ngang): "All" · "Palm" · "Back of hand" · "Finger" · "Wrist" · "Foot"; nút **"Filters"** có
  huy hiệu số bộ lọc đang bật → S-03.
- Thẻ dịp to (§3.3): ảnh mẫu + "Coming up: Diwali · in 12 days" + "See 10 designs" → S-02a.
- Thẻ **"Trace your own image"** (icon ảnh +) → S-07.
- Hàng "Collections": 4 thẻ nhỏ Wedding / Eid / Diwali / Karva Chauth → S-02a.
- Tiêu đề lưới "All designs · 48" + nút sắp xếp ("Featured ▾" → menu 3 lựa chọn).
- **Lưới 2 cột** thẻ mẫu: ảnh 3:4, tên, dòng phụ "Palm · Easy · ~10 min", tim ♡/♥ góc ảnh (chạm = yêu thích / bỏ, rung nhẹ, toast
  "Added to Favorites"). Chạm thẻ → S-04.
- **Rỗng (lọc/tìm không ra):** minh hoạ nhỏ + "No designs match" + "Try fewer filters" + nút "Clear all".

### S-02a Collection (stack)
- Tiêu đề dịp + dòng mô tả 1 câu (vd "Bold, full-hand bridal designs for the big day"), lưới như S-02 (chỉ mẫu có dịp đó),
  sắp xếp riêng. Rỗng không xảy ra (mỗi dịp ≥ 8 mẫu).

### S-03 Filters (sheet từ dưới)
- Nhóm "Placement" (5 chip), "Difficulty" (Easy / Medium / Hard), "Style" (Arabic / Indian / Pakistani / Moroccan / Minimal),
  "Occasion" (Wedding / Eid / Diwali / Karva Chauth / Everyday) — chip chọn nhiều.
- Dưới: "Clear all" (trái, chữ) · **"Show N designs"** (phải, nút chính, N cập nhật tức thì). Vuốt xuống / chạm nền = áp dụng như bấm Show.

### S-04 Pattern detail
- Ảnh mẫu lớn (bước cuối) trên nền kem; nút ♡ và nút "Steps" (xem lần lượt các bước bằng chấm / vuốt).
- Tên; chip "Palm" · "Easy" · "~10 min" · "4 steps"; dòng phong cách + dịp ("Arabic · Wedding, Eid").
- 3 nút hành động (lớn, xếp dọc):
  - **"Trace on hand"** (chính) → S-05 chế độ On hand.
  - **"Practice on paper"** → S-05 chế độ On paper.
  - **"Lightbox (no camera)"** → S-06.
- Dòng "Drawing on: Right hand ▾" (Right / Left; nhớ lựa chọn) — chỉ ảnh hưởng chế độ On hand (lật).
- Khối "Tips for this design" (2–3 gạch theo độ khó, vd "Start with the outline, then fill petals").
- Chân: "Design: Henna Trace original · Free for personal henna" (link S-17).
- Đã có kết quả với mẫu này → hàng "Your results (2)" ảnh nhỏ cuộn ngang, chạm ảnh → S-12 (không có "See all").
- Thanh trên chỉ có "←" (không có nút "⋯").

### S-04b My design detail (mẫu nhập — Phương chốt 8/12)
- Bản rút gọn của S-04: ảnh nét, tên, ngày nhập, 3 nút "Trace on hand" / "Practice on paper" / "Lightbox (no camera)", dòng "Drawing on"; thanh trên "←" + "⋯" (Rename, Delete). Không chip, không mẹo, không ghi nguồn. Có hàng "Your results" nếu đã có kết quả.

### S-05 Trace (toàn màn, camera) — màn quan trọng nhất
- **Nền:** camera xem trước; **mẫu đè** theo §3.4. Không có thanh tab, không thanh trạng thái che (status bar mờ).
- **Thanh trên** (nền gradient tối, cao ≤ 56 dp): "←" thoát · tên mẫu (1 dòng, cắt) · công tắc đoạn **"Hand | Paper"** · nút "⋯"
  (menu: "Reset position", "Drawing on: Right/Left hand", "Tips", "Design info").
- **Cột công cụ phải** (dọc, nút tròn 48 dp, nền mờ): Đèn ⚡ · Zoom camera "1×" · Lật ↔ · Lưới # · Màu nét (chấm màu → bảng 4 màu) ·
  Ghim vị trí 📌 (bật = vàng) · Khoá màn 🔒.
- **Thanh dưới:**
  - Hàng 1: thanh trượt **Opacity** (icon mắt, % hiện khi kéo).
  - Hàng 2 (khi mẫu > 1 bước): "‹" · "Step 2 of 4 · Big flowers" · "›" · nút "All" (bật = hiện hết, tắt bước).
  - Hàng 3: nút **Timelapse** (tròn đỏ viền) · **nút chụp** (tròn trắng lớn giữa) · ảnh nhỏ kết quả cuối (→ My henna).
- **Nút "Hide controls"** (icon mắt gạch, góc trên phải dưới thanh trên): ẩn hết thanh, chỉ còn mẫu + 1 nút "Show" mờ → đáp lời
  chê "nút che nét". Ẩn ≠ khoá màn (vẫn chạm được).
- **Trạng thái:**
  - *Chưa có quyền camera (lần đầu):* màn giải thích "Henna Trace needs your camera to show the design over your hand. Photos stay on
    your phone." + **"Allow camera"** → hộp quyền hệ thống. Từ chối → màn "Camera is off" + "Open settings" + "Use Lightbox instead".
  - *Camera bận / lỗi:* "Camera unavailable. Close other camera apps and try again." + "Try again".
  - *Khoá màn:* chỉ còn mẫu + ổ khoá mờ (góc dưới phải, 56 dp); giữ 2 s → vòng tiến độ → mở (§3.5).
  - *Đang quay:* chấm đỏ + "● 03:24" trên giữa; nút Timelapse đổi thành ‖ (tạm dừng) và ■ (dừng); ghim tự bật; nút "Hand|Paper",
    "Lật", "Zoom camera" bị khoá trong lúc quay (mờ, chạm → toast "Stop recording to change this").
  - *Tạm dừng do ra nền:* banner vàng "Recording paused" + "Resume".
  - *Lần đầu chế độ On hand:* thẻ an toàn nhỏ (§3.12), "Got it".
  - *Gợi ý lần đầu (coach marks, 1 lần):* "Pinch to resize · Twist to rotate · Double-tap to reset", "Pin the design so it can't move",
    "Lock the screen while you draw".

### S-06 Lightbox
- Nền trắng, độ sáng màn hình lên **tối đa** (trả lại mức cũ khi thoát), mẫu nét đen 100 % ở giữa; cử chỉ như S-05.
- Thanh trên: "←", tên mẫu, "⋯". Thanh dưới: bước (như S-05), Lật, Lưới, độ dày nét "Thin / Normal / Bold" (vì nhìn qua giấy),
  Khoá màn. Không có chụp / timelapse / đèn / màu nét.
- Lần đầu: hướng dẫn "Place thin paper over the screen and trace. Lock the screen first so touches don't move the design."
- Khoá màn như §3.5 (giấy đè lên màn sẽ gây chạm → khuyên khoá trước).

### S-07 Import your image (stack, 3 bước trong 1 màn có chỉ báo 1-2-3)
1. **Choose:** 2 nút lớn "Choose from photos" · "Take a photo". Ghi "No photo-library permission needed."
2. **Crop:** ảnh với khung cắt, nút tỉ lệ "Free / Square / 3:4", "Rotate", "Next".
3. **Make lines:** xem trước nét; thanh **Detail** (Less ↔ More), công tắc "Invert", "Keep photo (no lines)"; ô tên "My design 1";
   nút **"Save & trace"** (lưu rồi vào S-05 On paper) và "Save" (lưu, về My designs).
- Trạng thái: đang xử lý → vòng quay trên ảnh; ảnh quá nhỏ (< 300 px) → "This image is too small to trace clearly"; ảnh không đọc
  được → "Couldn't open this image". Huỷ giữa chừng (← ở bước 2–3) → hỏi "Discard this image?".

### S-08 Save result (sheet sau khi chụp)
- Ảnh vừa chụp (bấm phóng to). Trường: "For" (gợi ý chip tên đã dùng + "Me"), "Occasion" (chip), "Drawn on" (Hand / Paper /
  Other — mặc định theo chế độ), "Date" (hôm nay), "Note".
- Nút: **"Save"** (chính) · "Save & add to Photos" · "Retake" (bỏ ảnh, quay lại camera). Vuốt đóng khi đã gõ → hỏi "Discard photo?".
- Lưu xong → toast "Saved to My henna" (+ "and Photos") và quay lại S-05 (mẫu nguyên chỗ).

### S-09 Timelapse preview
- Video tự chạy lặp, nút phát / dừng, thời lượng "0:21". Trường giống S-08 (For, Occasion, Drawn on, Note).
- Nút: **"Save"** · "Save & add to Photos" · "Share" · "Discard" (hỏi lại).
- Đang ghép: vòng tiến độ % + "Making your timelapse…" + "Cancel".

### S-10 Favorites (tab 2)
- Đoạn chọn trên cùng: **"Favorites" | "My designs"**.
- Favorites: lưới như S-02. Rỗng: "No favorites yet" + "Tap ♡ on any design to keep it here." + "Browse designs".
- My designs: lưới mẫu đã nhập (ảnh nét, tên, ngày); chạm thẻ → S-04b; nhấn giữ / "⋯" → "Rename", "Delete" (hỏi lại, §3.9). Thẻ đầu "+ Import image" → S-07.
  Rỗng: "Trace any picture" + "Import a photo or drawing and turn it into lines." + "Import image".

### S-11 My henna (tab 3)
- Tiêu đề "My henna" + số "12 results". Chip lọc Occasion (All / Wedding / Eid / Diwali / Karva Chauth / Everyday / Other) +
  nút "For: Anyone ▾".
- Lưới 3 cột ảnh vuông nhóm theo tháng ("December 2026"); video có icon ▶ + thời lượng.
- Rỗng: minh hoạ tay henna + "Your henna gallery" + "Snap a photo when you finish tracing — it'll appear here." + "Start tracing".

### S-12 Result detail
- Ảnh / video toàn rộng (vuốt trái phải sang kết quả kề, chụm để phóng ảnh). Dưới: mẫu (thẻ nhỏ → S-04, hoặc "Deleted design"),
  For, Occasion, Drawn on, Date, Note.
- Nút: "Edit" (form như S-08) · "Share" · "Save to Photos" (đã lưu → "Saved ✓" mờ) · "Trace again" (→ S-05 cùng mẫu) · "Delete" (đỏ, hỏi lại §3.10).

### S-13 Settings (tab 4)
- **Tracing:** "Default mode" (Hand / Paper) · "Drawing hand" (Right / Left) · "Default line colour" (Auto by mode / Black /
  White / Henna / Red) · "Keep screen on while tracing" (bật) · "Show tips again" (nút, xoá coach marks đã xem).
- **Photos & timelapse:** "Include design in photos" (tắt) · "Include design in timelapse" (tắt) · "Timelapse speed"
  (Every 0.5 s / 1 s / 2 s) · "Auto-save to Photos" (tắt) · "Shutter sound" (bật).
- **Your data:** "Backup & restore" → S-14 · "Delete all data" → S-19. Dòng phụ dung lượng "Using 184 MB".
- **Help:** "How to trace" → S-15 · "Henna safety tips" → S-16 · "Design credits & licences" → S-17 · "Privacy & about" → S-18.
- Chân: "Henna Trace 1.0.0 (1)".

### S-14 Backup & restore
- "Last backup: 3 Dec 2026" / "Never". Công tắc "Include videos" + dòng ước tính "About 152 MB". Ô "Password (optional)" + gợi ý
  "If you forget it, the backup can't be opened."
- Nút **"Back up now"** → chọn nơi lưu / chia sẻ → tiến độ → "Backup saved". Nút **"Restore from file"** → §3.11.
- Lỗi: "Not enough storage to create the backup" · "Wrong password" · "This file isn't a Henna Trace backup" · "This backup is from a
  newer version — update the app first". Đang chạy: không cho rời màn (Back → "Backup in progress").

### S-15 How to trace
- 5 thẻ minh hoạ: đặt máy (cốc / chồng sách / giá đỡ, 25–35 cm, máy song song mặt vẽ) · ánh sáng · căn mẫu (pinch, twist, ghim) ·
  khoá màn · tay kia (lật) · giấy trước da sau. Nút "Replay onboarding".

### S-16 Henna safety tips — nội dung §3.12, kèm "This is general information, not medical advice."

### S-17 Design credits & licences
- "All 48 designs are original artwork made for Henna Trace. You may use them for personal henna and practice." Danh sách thư viện mã
  nguồn mở + giấy phép (sinh tự động).

### S-18 Privacy & about
- "No account. No ads. No internet. Your photos, videos and designs stay on this phone unless you share or back them up."
  Camera chỉ dùng khi đang ở màn vẽ. Phiên bản. Không có dòng liên hệ / email (Phương 9/12).

### S-19 Delete all data
- Liệt kê sẽ xoá: kết quả (ảnh / video trong app), mẫu đã nhập, yêu thích, cài đặt. "Copies already saved to Photos are not deleted."
- Gõ "DELETE" để bật nút đỏ **"Delete everything"** → xoá → về Onboarding.

## 6. Quyền & thông báo
| Quyền | Khi nào xin | Từ chối thì |
|---|---|---|
| Camera | Lần đầu vào S-05 hoặc "Take a photo" (S-07), sau màn giải thích | S-05 "Camera is off" + Lightbox; S-07 chỉ còn "Choose from photos" |
| Ghi vào Ảnh (iOS add-only; Android ≤ 9 ghi bộ nhớ) | Lần đầu bấm "Save to Photos" | Toast "Can't save to Photos — allow it in Settings" + nút mở cài đặt; kết quả vẫn lưu trong app |
| Thư viện ảnh | **Không xin** (bộ chọn hệ thống) | — |
| Micro, vị trí, mạng, thông báo | **Không dùng** | — |
- Android manifest: không `INTERNET`, không `RECORD_AUDIO`. iOS: `NSCameraUsageDescription`, `NSPhotoLibraryAddUsageDescription`.
- Không có thông báo đẩy / local ở 1.0.

## 7. Dữ liệu (SQLite trên máy) — khung
- `user_designs` (id, name, file_path, width, height, mode `lines|photo`, detail, inverted, created_at)
- `favorites` (design_id TEXT — id kho, created_at) — id kho không còn trong catalog (bản sau bỏ mẫu) → ẩn, không lỗi.
- `results` (id, kind `photo|video`, file_path, thumb_path, duration_ms, design_ref `catalog:<id>|user:<id>|null`, person, occasion,
  drawn_on, date (YYYY-MM-DD), note, saved_to_photos, created_at, updated_at)
- `trace_state` (design_ref, mode `hand|paper|lightbox`, x, y, scale, rotation, flip_h, opacity, line_color, step_index, show_all,
  show_grid, stroke_width, updated_at) — khoá chính (design_ref, mode).
- `settings` (key, value) — các mục S-13, bộ lọc Library, onboarding/coach marks đã xem, last_backup_at, drawing_hand.
- File: `documents/designs/`, `documents/results/` (ảnh + thumb 512 px), `documents/timelapse-tmp/` (khung tạm, dọn khi mở app).
- Catalog mẫu **không** nằm trong DB: `assets/patterns/catalog.json` + SVG (đọc một lần, giữ trong bộ nhớ).

## 8. Dữ liệu mẫu / kiểm số (cho test và mockup)
- **Kiểm catalog (unit test):** tổng 48; palm 11 · back 11 · finger 9 · wrist 8 · foot 9; easy 20 · medium 16 · hard 12; lọc
  {placement: palm, wrist; difficulty: easy} = số mẫu palm-easy + wrist-easy (giá trị cụ thể ghi sau khi 2B chốt catalog);
  tìm "lot" ⊇ mọi mẫu có tag lotus; mỗi dịp ≥ 8.
- **Dịp (đồng hồ cố định):** 2027-10-17 → Karva Chauth (18/10) và Diwali (29/10) cùng trong 30 ngày → chọn dịp **gần nhất**:
  "Coming up: Karva Chauth · in 1 day"; 2027-10-20 → "Coming up: Diwali · in 9 days"; 2027-07-01 → "Wedding" (không dịp nào trong 30 ngày); 2026-12-08 → không dịp có ngày trong 30 ngày, đang mùa cưới → "Wedding season is here".
- **Biến đổi:** xoay 92° thả tay → hít 90°; xoay 95° → giữ 95°; scale kéo tới 7 → kẹp 5.0.
- **Mẫu cho mockup (tên gợi ý):** "Lotus Palm Bloom" (palm, easy, 3 bước), "Royal Bridal Mandala" (palm, hard, 6), "Paisley Vine Trail"
  (back of hand, medium, 4), "Arabic Leaf Cascade" (back of hand, easy, 3), "Fingertip Caps" (finger, easy, 2), "Jaal Lattice Ring"
  (finger, medium, 3), "Peacock Wrist Band" (wrist, medium, 4), "Minimal Dot Bracelet" (wrist, easy, 2), "Moroccan Ankle Grid"
  (foot, hard, 5), "Rose Toe Garden" (foot, medium, 4), "Diwali Diya Palm" (palm, medium, 4), "Eid Crescent Vine" (back of hand, easy, 3).
- **My henna mẫu (chỉ `__DEV__` / ảnh store):** 6 kết quả (For: Me, Aisha, Priya; Occasion: Wedding ×2, Eid, Diwali, Everyday ×2;
  1 video 0:21) — ảnh minh hoạ dùng ảnh render mẫu trên giấy, **không** ảnh tay người thật lấy từ mạng.

## 9. Định hướng thiết kế (cho Claude Design)
- **Cảm giác:** ấm, thủ công, lễ hội nhưng gọn — như sổ mẫu của thợ henna. Không lòe loẹt, không giống app game.
- **Màu:** nền kem giấy `#FBF6EE` (sáng) / nâu đen `#17110D` (tối); màu chính **henna nâu-cam** `#9A4A1C`; phụ: nghệ `#D99A2B`
  (điểm nhấn, chip chọn), xanh lá henna tươi `#5E6B3A` (ít dùng); đỏ lỗi `#C62828`. Chữ chính `#2A1A10` / `#F3E9DD`.
- **Chữ:** tiêu đề serif mềm có nét trang trí nhẹ (cảm giác thủ công); thân chữ sans dễ đọc. Không font chữ Ấn / Ả Rập giả.
- **Hoạ tiết:** viền / góc trang trí bằng nét henna mảnh (paisley, chấm) ở Onboarding, thẻ dịp, trạng thái rỗng — dùng tiết chế.
- **Màn vẽ (S-05/S-06):** tối giản tuyệt đối; nút tròn mờ (nền đen 40 %, icon trắng), gom vào cột phải + thanh dưới; vùng giữa
  ≥ 70 % màn để trống cho mẫu; chế độ "Hide controls" và "Locked" phải vẽ riêng.
- **Thẻ mẫu:** ảnh mẫu nét nâu trên nền kem có vân giấy nhẹ, góc bo 16, bóng rất nhẹ.
- **Cần vẽ đủ:** mọi màn S-01…S-19 + S-02a, trạng thái rỗng, lỗi quyền camera, khoá màn, đang quay, đang ghép video, sheet lọc,
  hộp thoại xoá, toast; sáng + tối (trừ S-05/S-06); chữ 200 % cho S-02, S-04, S-08; icon app + splash; khung 360×800 và 320×640.
- **Icon app:** bàn tay mở với hoạ tiết henna tối giản (hoặc giọt hoa sen) trên nền henna nâu-cam; đọc rõ ở 48 px.

## 10. Store (ghi sẵn, xưởng chưa đăng store)
- Tên: "Henna Trace: AR Mehndi Drawing" · Mô tả ngắn: "Trace beautiful henna & mehndi designs on your hand with your camera."
- Từ khoá: henna design, mehndi design, mehndi drawing, henna tattoo, AR drawing, trace drawing.
- Chú ý: không hứa "henna an toàn cho da"; ảnh store chỉ dùng kết quả vẽ thật; ghi "No ads" chỉ khi bản phát hành thật không có QC.
