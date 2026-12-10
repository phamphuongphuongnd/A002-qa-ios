# QA-3C: a sample photo + a recorded MP4 per results flow into the app's Caches/qa (a save moves the file into the app),
# then the flows' __QA__ marker becomes the URL-encoded file:// folder (the data container path is only known here).
set -e
Q="$DATA/Library/Caches/qa"; mkdir -p "$Q"
xcrun simctl io "$UDID" recordVideo --codec h264 --force /tmp/qa3c.mp4 & REC=$!
sleep 4; kill -INT $REC; wait $REC || true
for L in light dark xxxl save; do cp qa/ios-sample/r1.jpg "$Q/photo-$L.jpg"; cp /tmp/qa3c.mp4 "$Q/video-$L.mp4"; done
ENC=$(python3 -c "import urllib.parse,sys; print(urllib.parse.quote('file://' + sys.argv[1], safe=''))" "$Q")
sed -i '' "s|__QA__|$ENC|g" qa/maestro/3c/*.yaml
ls -la "$Q"
