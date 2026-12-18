# QA-4A (A003 lessons): the sample pictures of 3D (qa/ios-sample, loaded by dev/sample?auto=1) + add-only Photos access.
set -e
mkdir -p "$DATA/Library/Caches/qa"
cp qa/ios-sample/* "$DATA/Library/Caches/qa/"
xcrun simctl privacy "$UDID" grant photos-add "$BUNDLE" || echo "privacy grant photos-add failed"
ls -la "$DATA/Library/Caches/qa"
