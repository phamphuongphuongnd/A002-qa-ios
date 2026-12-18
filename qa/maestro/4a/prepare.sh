# QA-4A (A003 lessons): add-only Photos access, and the photos the flows pick from, all added here once (a flow's own
# `simctl addmedia` hung more than 120 s the first time after Photos started — A003, GitHub iPhone simulator). One try
# each, 5 s apart, a failure only warns. Tiles of the picker, newest first: 1 heic-rotated, 2 heic-plain, 3 r1.jpg.
#   30-import-keyboard picks tile 3 (a light JPEG), 40-import-heic tiles 1 and 2.
# The sample files of 10-setup come from 10-setup.pre.sh.
set -u
xcrun simctl privacy "$UDID" grant photos-add "$BUNDLE" || echo "privacy grant photos-add failed"
O="out/4a/heic"; mkdir -p "$O"
xcrun swift qa/make-heic.swift qa/ios-sample/design.png "$O" || echo "::warning::HEIC photos not made"
for f in "$O"/*.heic; do sips -g pixelWidth -g pixelHeight -g format -g orientation "$f" || true; done
ls -la "$O"
for f in qa/ios-sample/r1.jpg "$O/heic-plain.heic" "$O/heic-rotated.heic"; do
  [ -f "$f" ] && { xcrun simctl addmedia "$UDID" "$f" || echo "::warning::addmedia failed: $f"; sleep 5; }
done
