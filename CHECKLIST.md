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
- [x] Lỗi: bấm đèn khi máy tiết kiệm pin → "Camera unavailable" — 2D 5ff2105 + 3C 0c87334 (gộp dev); A13 ✅ (release 6e1359e, low_power=1): nút về Torch off + "Flash isn't available right now", camera vẫn chạy
- [x] Lượt máy ảo cuối Bước 3 (3D, release x86_64 38d38c3, cài mới, API 30): hết luồng onboarding → Library → S-02a → S-04 → Trace (ghim, khoá, chụp, timelapse 0,5 s có mẫu → S-09) → Lightbox → Import (chọn + chụp) → My henna → sao lưu mật khẩu → Delete all → khôi phục đủ ✅; 0 FATAL/ANR; PSS 25 phút 208–255 MB; chữ 200 % + 320 dp ổn
- [ ] **LỖI CHẶN:** cài mới bản df41b5a → màn trắng, header "dev/qa3c" nháy mãi, không tới Onboarding (A13, Phương cũng thấy). Chưa onboard → mọi route trong `Stack.Protected` ẩn → expo-router mở route ngoài guard `dev/qa3c` (2C f583b02 đưa route QA vào dev) → Redirect "/" → +not-found Redirect Library → bị guard → vòng lặp — 3B (route dev/* chỉ có khi __DEV__/QA, +not-found & redirect biết onboarded → /onboarding; test cài mới) · ✅ phần xong: 3B 2ead82f — guard redirectTo /onboarding, route dev/* chỉ khi __DEV__/DEV_BENCH, +not-found biết onboarded; 16 test router thật (bỏ sửa → 6 đỏ) · còn: cài mới trên A13
- [ ] Hiệu năng: splash nâu giữ tới ~3,1–3,4 s (am start 2,5 s) trên A13, lâu hơn trước (~1,8 s) — xem `firstContentShown` / FIRST_CONTENT_FALLBACK — 3B
- [ ] Lỗi: S-07 tiến trình bị Android tắt khi ở bộ chọn ảnh / camera ("Only this time", máy ít RAM) → mở lại vào Library, ảnh mất → khởi động gọi `ImagePicker.getPendingResultAsync`, có thì mở /import nhận ảnh — 3D
- [ ] Lỗi: mở nguội (máy ảo API 30) khung trắng rồi nền giấy trống 1,7–5,6 s, không thấy splash nâu + icon → như treo; xem cả A13 (Android 12+ splash) — 3B · ✅ phần xong: gốc lỗi là `android/` prebuild cũ (trước plugin splash) → prebuild lại 9/12 + 3B 8ec194b ẩn splash khi Library có thẻ; máy ảo release a48212a ✅ splash nâu + icon từ khung đầu tới khi Library hiện, hết khung trắng/trống · còn: A13 (Android 14)
- [ ] Nhỏ: deep link route không tồn tại (vd hennatrace://library) mở trang trống, Back thoát app → +not-found chuyển về Library — 3B
- [ ] Nhỏ: camera "unavailable" → CameraX thử lại ~2 lần/giây mãi · ✅ phần xong: 2D f335820 + 48cfcdb lùi 1→30 s, chỉ OPEN mới là running (gộp dev); A13 ✅ Camera Samsung chiếm rồi trả → app tự lấy lại khi về tiền cảnh, không thử lặp · còn: đo lại nhịp lùi của 48cfcdb trên máy ảo (tắt HAL camera)
- [ ] A13 lượt đóng Bước 3 · ✅ phần xong (2D, release armeabi-v7a 38d38c3, cài mới): mở nguội 0,69–0,77 s (lần đầu 1,03 s); onboarding, tìm/lọc, S-04, quyền camera, chụp → S-08 → Save, timelapse 2:44 nhịp 0,5 s có mẫu → S-09 → Save, Lightbox; cuộn Library giật 5,6 % p90 48 ms; PSS 25 phút 260 MB; App info dữ liệu 9,1 MB / cache 1,5 MB; chữ 200 % ổn; 0 crash/ANR · còn: Phương thử tay (pinch/xoay, kéo, ghim/khoá màn, che cảnh kiểm khoá AE, vẽ thật); Import + sao lưu trên A13 không làm qua adb (ảnh/tài khoản riêng của Phương) — máy ảo đã ✅
- [ ] A13 (2D, release armeabi-v7a b375ba7): ✅ mẫu đè 54–60 fps; ✅ đèn; ✅ chụp 1920×2560 1,23 s + in mẫu; ✅ lineart xem trước 92–227 ms; ✅ timelapse 153 khung → MP4, ghép 22 s, PSS 191 MB, tự tạm dừng khi ra nền; ✅ giết app giữa quay → dọn; ✅ chạm lấy nét giữ > 15 s; 0 crash · còn: pinch/xoay 2 ngón + kéo tay (Phương thử), 2 lỗi dưới
- [x] Lỗi: khoá AE/AF luôn "unsupported" trên Android → 2D dff7cbc gate theo supportsFocusMetering/ExposureMetering + `adaptiveness:"locked"`; A13 ✅ lock3A aeLock=true + khoá AF (log), "AE/AF LOCK" hiện · còn: Phương che cảnh kiểm bằng mắt khi thử tay
- [x] Lỗi: chụp khung timelapse ~0,5 s/khung trên A13 · ✅ phần xong: 2D 16555d7 khung native PixelCopy avg 88 ms / p90 119 ms (cũ 477 ms), nhịp 0,5 s giữ được (30 s → 59 khung), giao diện 61 fps khi quay (cũ 23), có mẫu đè đúng trên video, máy chậm tự hạ "every 0.6s on this phone", ETA sát thực tế; sửa R8 đổi tên PreviewView · gộp dev (2D 16555d7 qua 3C 11eb25b: S-05/S-09 dùng thẳng intervalMs/etaMs, ETA chỉ hiện khi ≥ 10 %) ; máy ảo ✅ sau gộp: quay 70 s → ghép, ETA ẩn ở 0 % rồi hiện từ 15 %, S-09 phát, Discard dọn sạch · còn: thử chung native + UI ở lượt A13 đóng Bước 3
- [x] Theme từ token mockup + icon / splash + UI kit — 3A (gộp dev); Android máy ảo ✅ font Fraunces/Figtree, sáng/tối, splash (dev client); iOS ✅ run 48031968523 + iOS run 48226533592
- [x] F-01 S-01 Onboarding — 3B 7e755d2, a05f403 (gộp dev 581080b); máy ảo ✅ 3 trang, Skip/Next/Start, cài mới → S-01, Back thoát đúng, 200 %/320 dp; iOS ✅ iOS run 48226533592 · iOS ✅ run 48265933040 (lane 3b, 0 crash)
- [x] F-02/03 S-02 Library + S-03 Filters (tìm, chip, sắp xếp, rỗng) — 3B (gộp dev); máy ảo ✅ tìm "lot" = 4, palm+wrist+easy = 8, sort, rỗng, Clear all, tối, 200 %; lọc/tìm < 2 ms/phím (jest); iOS ✅ iOS run 48226533592 (lỗi ♡ iOS đã sửa 9f94f21) · còn: gfxinfo cuộn lưới (đo ở lượt A13) · iOS ✅ run 48265933040 (lane 3b, 0 crash)
- [x] F-04 Thẻ dịp + S-02a Collection — 3B (gộp dev); máy ảo ✅; iOS ✅ iOS run 48226533592 · S-02a có tab bar (3B c47e4f9, 2101618) — máy ảo ✅ thử lại: thẻ dịp + deep link đều có tab bar, Back đúng; mở 393–451 ms · iOS ✅ run 48265933040 (lane 3b, 0 crash)
- [x] F-05 S-04 Pattern detail (+ S-04b My design) — 3B (gộp dev); máy ảo ✅ Steps, ♡, Drawing on, 3 nút vẽ, Your results → S-12, S-04b Rename/Delete; iOS ✅ S-04 sáng/tối/chữ lớn iOS run 48226533592; S-04b iOS ⏭ · iOS ✅ run 48265933040 (lane 3b, 0 crash)
- [x] F-06/07 S-05 Trace: camera + mẫu đè, cử chỉ, độ mờ, màu, Hand/Paper, nhớ trạng thái — 3C (gộp dev) 81b0a3a, 517fbb1, 7f54190; máy ảo ✅ kéo, ghim, độ mờ, 4 màu, Hand⇄Paper, nhớ trạng thái qua thoát–mở, link đổi mode; mở S-05 0,6–0,7 s (lạnh 1,05 s), kéo p90 34 ms; A13 ✅ mẫu đè 54–60 fps · còn: pinch/xoay 2 ngón (Phương) · iOS ✅ run 48271643799 (9/9 flow, 0 crash) (không camera → Lightbox; cử chỉ trên camera ⏳ simulator không camera)
- [x] F-08/09 Bước mẫu + lưới đối xứng + lật (S-05, S-06) — 3C (gộp dev); máy ảo ✅ ‹ › All, lưới, lật ở cả hai màn; đổi bước/màu 58–102 ms · iOS ✅ run 48271643799 (9/9 flow, 0 crash)
- [x] F-10 Khoá vị trí + khoá màn (giữ 2 s, Back Android) — 3C (gộp dev); máy ảo ✅ chạm/Back → nhắc, giữ 1 s không mở, 2 s mở khi nhấc tay, ghim chặn kéo · iOS ✅ run 48271643799 (9/9 flow, 0 crash)
- [x] F-11 Đèn, zoom, chạm lấy nét, khoá AE/AF, quyền camera — 3C (gộp dev) + 2D dff7cbc; máy ảo ✅ quyền hỏi → Don't allow → "Camera is off" → Lightbox, zoom/đèn ẩn theo khả năng máy; A13 ✅ đèn, chạm lấy nét giữ > 15 s, khoá AE/AF (lock3A aeLock=true) · iOS ✅ run 48271643799 (9/9 flow, 0 crash) (quyền; đèn/zoom/AE-AF ⏳ không camera)
- [x] F-12 Chụp + S-08 Save result — 3C (gộp dev) 237be38 (ResultForm 3D); máy ảo ✅ sheet, lịch, chip, Discard, tối, 200 %/320 dp, giết app lúc lưu → dọn ảnh dở, dữ liệu cũ đủ; chụp 0,4–0,6 s, lưu + Photos 0,6–0,7 s; A13 ✅ chụp 1,23 s + in mẫu · iOS ✅ run 48271643799 (9/9 flow, 0 crash)
- [x] Lỗi hiệu năng: bấm chụp → S-08 lúc lạnh 1,3–1,9 s → 3C a0914ba mở S-08 ngay, ảnh vào khi ghi xong; máy ảo ✅ lạnh 0,7 s, ấm 0,2–0,3 s; Retake trước khi ảnh về → dọn sạch · còn: đo lạnh trên A13 (lượt đóng Bước 3; mở S-05 lần đầu sau khởi động máy ảo 7,4 s)
- [x] Lỗi: vị trí mẫu nhớ theo dp tuyệt đối → 3C 2b4e9f9 lưu tâm theo tỉ lệ khung 0–1, dữ liệu cũ (dp) vẫn đọc được, không đổi schema; máy ảo ✅ đổi `wm size` → mẫu giữ đúng 22 %/39 %, trả cỡ cũ về đúng chỗ
- [x] F-13 Timelapse: quay / tạm dừng / ra nền / ghép + S-09 — 3C (gộp dev) 8821351; máy ảo ✅ quay 10 phút, Home → "Paused" + Resume, ghép 24 s → S-09 phát, lưu, Discard, "less than a minute left", giết app lúc ghép → dọn sạch; PSS 462→667 MB lúc quay rồi đi ngang; A13 ✅ ghép 236 khung 32 s, nhịp 0,5 s tự hạ "every 0.6s on this phone", ETA sát thực tế · còn: khung native nhanh (2D 16555d7, đang đo A13) · iOS ✅ run 48271643799 (9/9 flow, 0 crash) (S-09 phát + lưu; quay/ghép ⏳ không camera)
- [x] F-14 S-06 Lightbox (độ sáng tối đa, độ dày nét) — 3C (gộp dev); máy ảo ✅ hướng dẫn lần đầu, bước, lưới, Bold, khoá, sáng 1.0 khi vào và trả lại khi ra, 320 dp; 20 vòng vào/ra S-05 + nền PSS phẳng 477→498→477 MB, 0 crash/ANR · iOS ✅ run 48271643799 (9/9 flow, 0 crash)
- [x] F-15 S-07 Import → nét (chọn / chụp, cắt, Detail, Invert, Keep photo) — 3D (gộp dev), Take a photo db8577c (expo-image-picker camera hệ thống + hộp giải thích §6); máy ảo ✅ chọn ảnh, chụp camera ảo → cắt → Detail / Invert → Save → My designs; quyền: Not now, từ chối 1 lần → toast + Settings, từ chối 2 lần → ẩn nút, bật lại → hiện; lưu nét dùng lõi saveLineArtPng (2048×1536); iOS ✅ màn Choose sáng/tối/chữ lớn · còn: bộ chọn ảnh iOS (run 48256790553), camera iOS chỉ thử được máy thật
- [x] Nhỏ: file thiết kế tạo trong cache rồi move sang files/ → 2C 1f92b12 chép qua `.part`; máy ảo release ✅ App info: Clear cache → cache 0 B, thiết kế + kết quả còn đủ
- [x] F-16 S-10 Favorites + My designs — 3B (gộp dev); máy ảo ✅ cả hai đoạn, rỗng, ⋯ Rename/Delete; iOS ✅ iOS run 48226533592 · máy ảo: 100 mẫu nhập hiện đủ, mở S-10 432 ms; 20 vòng S-02→S-04→Favorites PSS 434→451 MB đi ngang (không rò), 0 crash/ANR · iOS ✅ run 48265933040 (lane 3b, 0 crash)
- [x] F-17 S-11 My henna + S-12 Result detail (sửa, chia sẻ, lưu Ảnh, xoá) — 3D d8484f7, 51186a4, 1989e57, 313e3ec (gộp dev); thumb video từ khung cuối MP4; máy ảo ✅ đủ luồng; 500 kết quả lọc < 1 ms, cuộn p90 46 ms; iOS ⏳ run 48213410882; theo dõi PSS 600→674 MB (bản dev) khi đo A13 release
- [x] F-18 S-13 Settings — 3D bdbf55e, 33e30c7 (gộp dev ac12628); máy ảo ✅ đủ dòng, tối, chữ 200 %; iOS ⏳
- [x] F-19 S-14 Backup & restore — 3D 1d7e62d, 51186a4, 71bbeb1, 110c5c3 + 2C sao lưu luồng (gộp dev); máy ảo release ✅ đủ luồng: Share / Save to a folder (Documents) / có-không mật khẩu / sai mật khẩu / No giữ dữ liệu / Replace → 500 kết quả, ghi đè cùng ngày 1 file; 43 MB ~15 s mỗi chiều (2,7–2,8 MB/s, codec native); 0 FATAL/ANR; iOS ⏳ run 48246068128
- [x] Giết app giữa "Replace" → lần mở sau tự phục hồi — 2C acc4efc + 3B c47e4f9 (gộp dev 61a620e); máy ảo ✅ 8 mốc giết (0–3 s sau Replace): trước khi xong → nguyên bản cũ (7 kết quả, md5 trùng), sau → đủ bản mới (500); không sót restore-*, DB luôn khớp file, 0 FATAL. Ghi chú: định dạng 2 không mở file định dạng 1 (chưa phát hành nên không cần)
- [x] F-20 S-15 How to trace, S-16 Safety, S-17 Credits, S-18 Privacy & about — 3B (S-15/S-16) + 3D (S-17/S-18, bỏ Contact), gộp dev; máy ảo ✅ cả 4 màn + Replay onboarding; iOS ✅ S-16 (iOS run 48226533592), S-17/S-18 (run 48229703866) · iOS ✅ run 48265933040 (lane 3b, 0 crash)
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
