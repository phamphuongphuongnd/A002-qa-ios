# Two HEIC photos of 12 MP from our own drawing: into Photos (the newest = the rotated one) and into the evidence.
set -e
O="out/4a/heic"; mkdir -p "$O"
xcrun swift qa/make-heic.swift qa/ios-sample/design.png "$O"
for f in "$O"/*.heic; do sips -g pixelWidth -g pixelHeight -g format -g orientation "$f" || true; done
ls -la "$O"
xcrun simctl addmedia "$UDID" "$O/heic-plain.heic"; sleep 3
xcrun simctl addmedia "$UDID" "$O/heic-rotated.heic"; sleep 3
