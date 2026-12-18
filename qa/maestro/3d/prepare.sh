# QA-3D: the product.md §8 sample pictures (qa/ios-sample) + a recorded MP4 into the app's Caches/qa (dev/sample?auto=1 loads them).
set -e
mkdir -p "$DATA/Library/Caches/qa"
cp qa/ios-sample/* "$DATA/Library/Caches/qa/"
# Evidence only: a missing clip is a ::warning:: (record-clip.sh), not a failed lane.
bash qa/record-clip.sh "$UDID" "$DATA/Library/Caches/qa/r2.mp4" || true
ls -la "$DATA/Library/Caches/qa"
# S-12 "Save to Photos" (add-only): grant it up front so no permission alert blocks the flow.
xcrun simctl privacy "$UDID" grant photos-add "$BUNDLE" || echo "privacy grant photos-add failed"
