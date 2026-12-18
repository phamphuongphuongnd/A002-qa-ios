# One drawing-like photo into Photos: the first tile of the picker (the newest).
set -e
xcrun simctl addmedia "$UDID" qa/ios-sample/r1.jpg; sleep 3
