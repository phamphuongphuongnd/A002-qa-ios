# A002-henna — Checklist

> Làm từ trên xuống, xong mục nào (đã kiểm) tick `[x]` + commit rồi mới sang mục sau. Mỗi việc **1 dòng**.
> Việc mới phát sinh → thêm dòng vào đúng bước, không làm ngay. Quy trình: `playbook/PLAYBOOK.md`. Phiên con / làn: `PLAN.md`.

## Bước 1 — Grill & product.md
- [x] Cấp mã, thư mục, APP.md, CHECKLIST.md, git `main` + `dev`
- [x] Link repo (Phương: MA-Global-VN/P_hennatrace) → tạo Private + push, ghi REGISTRY
- [x] Đối thủ: Artrace (760 đánh giá), AR Mehndi Design: Sketch Art, Henna Step-by-Step, app Mehndi Design + tra trùng tên 2 store (không trùng)
- [x] Grill: toàn bộ tính năng, kiếm tiền, tên, bundle ID → APP.md
- [x] Grill công nghệ: RN + Expo 58 / không BE / SQLite máy / không đăng nhập → APP.md
- [x] Viết product.md (từng màn, từng nút, trạng thái)
- [x] Điền danh sách bước 3 từ product.md + PLAN.md
- [x] Phương duyệt product.md (2026-12-08)

## Bước 2 — Mockup Hi-Fi (Phương vẽ ở Claude Design) ∥ Claude làm phần không giao diện
- [x] Báo Phương product.md xong → mở làn 2A khung, rồi 2B / 2C / 2D (PLAN.md)
- [x] 2B: Phương duyệt trang xem trước 48 mẫu SVG (8/12)
- [x] Nhận mockup: chép `design/<tên>/` (offline + tokens + logo), đối chiếu đủ màn product.md, ghi chỗ lệch (3ca3b31; Q1–Q4 Phương chốt 8/12)

## Bước 3 — Làm app theo mockup
- [x] Khung theo stack (Expo 58, đủ thư viện, l10n, jest, lint, metro cacheStores, iOS CI, route) — làn 2A (b0bef7f…88e29cf: check xanh 46 test, 21 route trên máy ảo, iOS CI xanh)
- [x] Kho mẫu: bộ sinh SVG + 48 mẫu + catalog.json + test catalog §8 — làn 2B (a965305)
- [x] Dữ liệu & logic: DB, repos, lọc/tìm/dịp, biến đổi overlay, trace_state, sao lưu + unit test — làn 2C (c259b1f, a859527; jest, chưa thử máy — thử cùng màn)
- [x] Lõi camera: vision-camera + Skia overlay, snapshot, shader ảnh → nét, module henna-timelapse (Kotlin + Swift) — làn 2D, gộp dev 8315b66 (491 test); máy ảo release a2799cb ✅: chụp 510 ms + in mẫu; lineart 12/48 MP xem trước 50–81 ms, PSS 158 MB; timelapse 3.600/3.600 khung, ghép 113,6 s, PSS phẳng 128–144 MB, giết giữa ghép → dọn; quyền camera đủ nhánh; 20 vòng vào/ra PSS 162–180 MB, 0 crash/ANR; iOS ⏳ run 48216619632
- [ ] A13: mẫu đè ≥ 55 fps ổn định (máy ảo GPU phần mềm 35–60), pinch/xoay 2 ngón, khoá AE/AF — 2D
- [x] Theme từ token mockup + icon / splash + UI kit — 3A (gộp dev); Android máy ảo ✅ font Fraunces/Figtree, sáng/tối, splash (dev client); iOS ✅ run 48031968523 + iOS run 48226533592
- [x] F-01 S-01 Onboarding — 3B 7e755d2, a05f403 (gộp dev 581080b); máy ảo ✅ 3 trang, Skip/Next/Start, cài mới → S-01, Back thoát đúng, 200 %/320 dp; iOS ✅ iOS run 48226533592
- [x] F-02/03 S-02 Library + S-03 Filters (tìm, chip, sắp xếp, rỗng) — 3B (gộp dev); máy ảo ✅ tìm "lot" = 4, palm+wrist+easy = 8, sort, rỗng, Clear all, tối, 200 %; lọc/tìm < 2 ms/phím (jest); iOS ✅ iOS run 48226533592 (lỗi ♡ iOS đã sửa 9f94f21) · còn: gfxinfo cuộn lưới (đo ở lượt A13)
- [x] F-04 Thẻ dịp + S-02a Collection — 3B (gộp dev); máy ảo ✅; iOS ✅ iOS run 48226533592 · còn: giữ tab bar trên S-02a như mockup (3B)
- [x] F-05 S-04 Pattern detail (+ S-04b My design) — 3B (gộp dev); máy ảo ✅ Steps, ♡, Drawing on, 3 nút vẽ, Your results → S-12, S-04b Rename/Delete; iOS ✅ S-04 sáng/tối/chữ lớn iOS run 48226533592; S-04b iOS ⏭
- [ ] F-06/07 S-05 Trace: camera + mẫu đè, cử chỉ, độ mờ, màu, Hand/Paper, nhớ trạng thái
- [ ] F-08/09 Bước mẫu + lưới đối xứng + lật (S-05, S-06)
- [ ] F-10 Khoá vị trí + khoá màn (giữ 2 s, Back Android)
- [ ] F-11 Đèn, zoom camera, chạm lấy nét, khoá AE/AF, quyền camera (giải thích / từ chối / bận)
- [ ] F-12 Chụp + S-08 Save result
- [ ] F-13 Timelapse: quay / tạm dừng / ra nền / ghép + S-09
- [ ] F-14 S-06 Lightbox (độ sáng tối đa, độ dày nét)
- [ ] F-15 S-07 Import → nét (chọn / chụp, cắt, Detail, Invert, Keep photo) · ✅ phần xong (3D … 746a53c, 2d3a535; máy ảo): chọn ảnh, cắt, xoay, line art THẬT (nét đen / Invert / Keep photo), lưu PNG 2048 → Favorites; xem trước 89–231 ms, lưu 509 ms, 48 MP +69 MB · còn: "Take a photo" (cần máy có camera: emulator-5570 hoặc A13), iOS run 48223094980
- [x] F-16 S-10 Favorites + My designs — 3B (gộp dev); máy ảo ✅ cả hai đoạn, rỗng, ⋯ Rename/Delete; iOS ✅ iOS run 48226533592 · còn: đo 100 mẫu nhập
- [x] F-17 S-11 My henna + S-12 Result detail (sửa, chia sẻ, lưu Ảnh, xoá) — 3D d8484f7, 51186a4, 1989e57, 313e3ec (gộp dev); thumb video từ khung cuối MP4; máy ảo ✅ đủ luồng; 500 kết quả lọc < 1 ms, cuộn p90 46 ms; iOS ⏳ run 48213410882; theo dõi PSS 600→674 MB (bản dev) khi đo A13 release
- [x] F-18 S-13 Settings — 3D bdbf55e, 33e30c7 (gộp dev ac12628); máy ảo ✅ đủ dòng, tối, chữ 200 %; iOS ⏳
- [ ] F-19 S-14 Backup & restore (mật khẩu tuỳ chọn, kèm video, lỗi) · ✅ phần xong (3D 71bbeb1, 110c5c3 trên sao lưu luồng 2C 7a4296a; máy ảo, 500 kết quả / 1.000 file): sao lưu có/không mật khẩu ~26–27 s có % thật; xoá hết → khôi phục: sai mật khẩu báo lỗi, đúng → đủ 1.000 file (md5 trùng); No → dữ liệu cũ nguyên · còn: giết app giữa "Replace" tự phục hồi (2C đang làm), "Save to a folder" (A13), đo thời gian khôi phục có mật khẩu trên A13 (máy ảo ~50 s), iOS run 48223094980
- [x] F-20 S-15 How to trace, S-16 Safety, S-17 Credits, S-18 Privacy & about — 3B (S-15/S-16) + 3D (S-17/S-18, bỏ Contact), gộp dev; máy ảo ✅ cả 4 màn + Replay onboarding; iOS ✅ S-16 (iOS run 48226533592), S-17/S-18 (run 48229703866) · còn: iOS S-15 chạy lại (flow Maestro chạm trước khi hộp "Open" hiện)
- [x] F-21 S-19 Delete all data — 3D 6d38196, 51186a4 (gộp dev ac12628); máy ảo ✅ gõ DELETE → xoá file + DB → Onboarding, bàn phím không che; iOS ⏳
- [x] Lỗi: ghi/chuyển file không await (expo-file-system 58 async) → 2C await mọi write/move + test move chậm 30 ms + lint no-floating-promises; 2D sửa phần lõi; máy ảo khôi phục đủ 1.000 file
- [x] Lỗi: khôi phục 130 MB hết bộ nhớ → 2C sao lưu định dạng 2 theo luồng (khối ≤ 1 MiB): 515 MB giữ ≤ 7 MB (jest), máy ảo 43 MB ổn
- [x] Nghi rò bộ nhớ S-12 → KHÔNG rò ở bản release (3D 2d3a535, máy ảo): S-11→S-12→Back ×60, PSS 127→181–188 rồi chững, nghỉ → 170 MB; Views về 260; mức tăng ở bản dev là do chế độ dev. Mượt p90: Settings 34 ms, S-11 cuộn 38 ms, S-12 vuốt 24 ms; 0 FATAL/ANR/OOM
- [x] Hiệu năng S-13: "Using N MB" với 500 kết quả 2,1 s → 0,1 s (3D 33e30c7, máy ảo; gộp dev ac12628)
- [ ] Trước đóng: cài mới bản release A13 (khoá dịch thô, màn trắng), biên thời gian, test "backup cũ", chữ 100–200 %
- [ ] Phương thử vẽ thật trên tay + trên giấy (A13)
- [ ] Toàn bộ test xanh + cài chạy trên máy thật → gộp `dev` → `main`; nhắc Phương tạo khoá upload Android

## Bước 4 — Test toàn bộ (chỉ ghi lỗi)
- [ ] Viết TESTCASES.md (chọn case theo rủi ro)
- [ ] Chạy hết case (4A jest + máy ảo · 4B A13 · iOS CI) → BUGS.md

## Bước 5 — Sửa lỗi
- [ ] Sửa hết BUGS.md (tick trong BUGS.md) — Android trước, iOS sau
- [ ] Chạy lại toàn bộ test + case từng lỗi → gộp `dev` → `main`

## Bước 6 — Kiểm cuối & dựng file cài: Android `.aab` và iPhone `.ipa` làm TÁCH RIÊNG
**Chung**
- [ ] Giả lập người dùng thật trên máy (chữ 100 %), xem giao diện từng màn

**Android — file `.aab`**
- [ ] Dọn cờ trace/profiler/log chẩn đoán (`__DEV__`), versionCode/versionName, targetSdk, quyền (CAMERA; không INTERNET / RECORD_AUDIO)
- [ ] Dừng — báo Phương → Phương tạo khoá upload → `scripts/build-aab.ps1` → `.aab` ký → Claude kiểm `.aab` (chứng chỉ, bundle, ABI, quyền, 16 KB)
- [ ] checklists `release-android` (phần dựng `.aab`)

**iPhone — file `.ipa`**
- [ ] Dọn cấu hình iOS (`PrivacyInfo.xcprivacy`, `ITSAppUsesNonExemptEncryption`, build number, chuỗi xin quyền camera / Ảnh)
- [ ] Dừng — báo Phương → người khác cấp chứng chỉ + provisioning → dựng `.ipa` ký (cloud macOS/EAS) → Claude kiểm `.ipa`
- [ ] checklists `release-ios` (phần dựng `.ipa`)

**Chung**
- [ ] Retro 3 dòng APP.md + 1 dòng METRICS.md
