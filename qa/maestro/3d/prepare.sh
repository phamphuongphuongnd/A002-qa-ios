# QA-3D: the product.md §8 sample pictures (qa/ios-sample) + a recorded MP4 into the app's Caches/qa (dev/sample?auto=1 loads them).
set -e
mkdir -p "$DATA/Library/Caches/qa"
cp qa/ios-sample/* "$DATA/Library/Caches/qa/"
xcrun simctl io "$UDID" recordVideo --codec h264 --force "$DATA/Library/Caches/qa/r2.mp4" & REC=$!
sleep 4; kill -INT $REC; wait $REC || true
ls -la "$DATA/Library/Caches/qa"
# S-12 "Save to Photos" (add-only): grant it up front so no permission alert blocks the flow.
xcrun simctl privacy "$UDID" grant photos-add "$BUNDLE" || echo "privacy grant photos-add failed"
